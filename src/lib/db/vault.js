import { createHlc, lwwSet, lwwMerge } from './crdt.js';

export const DB_NAME = 'podwave_vault_v1';
export const DB_VERSION = 1;
export const STORES = ['subscriptions', 'episodes', 'audioCache', 'studio', 'settings'];

export const hlc = createHlc('podwave-client');

let dbPromise = null;
const memoryFallback = new Map(STORES.map((s) => [s, new Map()]));

function hasIdb() {
  return typeof indexedDB !== 'undefined';
}

export function openVault() {
  if (!hasIdb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('subscriptions')) db.createObjectStore('subscriptions', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('episodes')) db.createObjectStore('episodes', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('audioCache')) db.createObjectStore('audioCache', { keyPath: 'episodeId' });
      if (!db.objectStoreNames.contains('studio')) db.createObjectStore('studio', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export async function vaultGet(store, key) {
  const db = await openVault();
  if (!db) return memoryFallback.get(store)?.get(key) ?? null;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function vaultGetAll(store) {
  const db = await openVault();
  if (!db) return Array.from(memoryFallback.get(store)?.values() ?? []);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function toPlain(store, value) {
  if (store === 'audioCache') {
    return {
      episodeId: value.episodeId,
      blob: value.blob,
      size: value.size,
      cachedAt: value.cachedAt,
    };
  }
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

export async function vaultPut(store, value) {
  const plain = toPlain(store, value);
  const db = await openVault();
  if (!db) {
    const keyField = store === 'audioCache' ? 'episodeId' : store === 'settings' ? 'key' : 'id';
    memoryFallback.get(store)?.set(plain[keyField], plain);
    return plain;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(plain);
    tx.oncomplete = () => resolve(plain);
    tx.onerror = () => reject(tx.error || new Error('Storage transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('Storage transaction was aborted'));
  });
}

export async function vaultDelete(store, key) {
  const db = await openVault();
  if (!db) {
    memoryFallback.get(store)?.delete(key);
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    const req = tx.objectStore(store).delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function updateEpisodeProgress(episodeId, positionSec, played = null) {
  const ep = await vaultGet('episodes', episodeId);
  if (!ep) return null;
  const next = { ...ep };
  next.positionReg = lwwMerge(ep.positionReg, lwwSet(positionSec, hlc.now()));
  if (played !== null) {
    next.playedReg = lwwMerge(ep.playedReg, lwwSet(Boolean(played), hlc.now()));
  }
  await vaultPut('episodes', next);
  return next;
}
