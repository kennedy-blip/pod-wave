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
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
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

/*
 * Svelte 5 $state values are reactive proxies. structuredClone(proxy) throws
 * DataCloneError even when the underlying data is ordinary JSON. Walk the
 * value into fresh plain objects first, while preserving IndexedDB-supported
 * binary values such as Blob, ArrayBuffer and CryptoKey.
 */
function cloneForStorage(value, seen = new WeakMap()) {
  if (value === null || typeof value !== 'object') return value;
  if (typeof Blob !== 'undefined' && value instanceof Blob) return value;
  if (typeof CryptoKey !== 'undefined' && value instanceof CryptoKey) return value;
  if (value instanceof Date) return new Date(value.getTime());
  if (value instanceof ArrayBuffer) return value.slice(0);
  if (ArrayBuffer.isView(value)) return value.slice ? value.slice() : value;
  if (seen.has(value)) return seen.get(value);

  if (Array.isArray(value)) {
    const output = [];
    seen.set(value, output);
    for (const item of value) output.push(cloneForStorage(item, seen));
    return output;
  }

  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    if (typeof structuredClone === 'function') return structuredClone(value);
    throw new TypeError('This value cannot be stored in the POD-WAVE library.');
  }

  const output = {};
  seen.set(value, output);
  for (const key of Object.keys(value)) {
    output[key] = cloneForStorage(value[key], seen);
  }
  return output;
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
  return cloneForStorage(value);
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
    tx.objectStore(store).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Storage deletion failed'));
    tx.onabort = () => reject(tx.error || new Error('Storage deletion was aborted'));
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
