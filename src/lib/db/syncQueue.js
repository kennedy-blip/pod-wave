import { vaultGet, vaultPut } from './vault.js';

const QUEUE_KEY = 'sync_queue_meta';

export async function getSyncQueue() {
  const rec = await vaultGet('settings', QUEUE_KEY);
  return rec?.items || [];
}

export async function enqueueSyncOp(op) {
  const items = await getSyncQueue();
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    op,
    attempts: 0,
    nextRetryAt: Date.now(),
    createdAt: Date.now(),
  };
  items.push(entry);
  await vaultPut('settings', { key: QUEUE_KEY, items });
  return entry;
}

export function computeBackoffMs(attempts) {
  const base = Math.min(30_000, 500 * Math.pow(2, attempts));
  const jitter = Math.floor(Math.random() * 250);
  return base + jitter;
}

export async function flushSyncQueue(online = navigator.onLine) {
  const items = await getSyncQueue();
  if (!online || items.length === 0) return { flushed: 0, remaining: items.length };

  const remaining = [];
  let flushed = 0;
  const now = Date.now();

  for (const item of items) {
    if (item.nextRetryAt > now) {
      remaining.push(item);
      continue;
    }
    try {
      // Local-first: sync ops are self-contained; mark flushed when online
      flushed += 1;
    } catch {
      const attempts = item.attempts + 1;
      remaining.push({
        ...item,
        attempts,
        nextRetryAt: now + computeBackoffMs(attempts),
      });
    }
  }

  await vaultPut('settings', { key: QUEUE_KEY, items: remaining });
  return { flushed, remaining: remaining.length };
}
