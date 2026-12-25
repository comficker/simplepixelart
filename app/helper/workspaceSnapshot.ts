
const DB_NAME = 'simplepixelart'
const STORE = 'kv'
const KEY = 'workspace_full'

let dbPromise: Promise<IDBDatabase> | null = null

function hasIdb(): boolean {
  return typeof indexedDB !== 'undefined'
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

function idbGet(): Promise<any | null> {
  return openDb().then(db => new Promise((resolve) => {
    const r = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY)
    r.onsuccess = () => resolve(r.result ?? null)
    r.onerror = () => resolve(null)
  }))
}

// The last write, for a caller that must know it has landed.
let lastWrite: Promise<unknown> = Promise.resolve()
export const workspaceWritten = () => lastWrite.catch(() => {})

function idbPut(val: any): Promise<void> {
  return openDb().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(val, KEY)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  }))
}

function idbDelete(): Promise<void> {
  return openDb().then(db => new Promise((resolve) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).delete(KEY)
    tx.oncomplete = () => resolve()
    tx.onerror = () => resolve()
  }))
}

function lsRead(): any | null {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null') } catch { return null }
}

export async function loadWorkspaceFull(): Promise<any | null> {
  if (typeof localStorage === 'undefined') return null
  if (!hasIdb()) return lsRead()
  try {
    let v = await idbGet()
    if (v == null) {
      const legacy = lsRead()
      if (legacy != null) {
        try { await idbPut(legacy) } catch {  }
        try { localStorage.removeItem(KEY) } catch {  }
        v = legacy
      }
    }
    return v
  } catch {
    return lsRead()
  }
}

export function saveWorkspaceFull(payload: any): Promise<void> {
  const write = writeWorkspaceFull(payload)
  lastWrite = write
  return write
}

async function writeWorkspaceFull(payload: any): Promise<void> {
  if (!hasIdb()) {
    try { localStorage.setItem(KEY, JSON.stringify(payload)) } catch {  }
    return
  }
  try { await idbPut(payload) } catch {  }
  try { localStorage.removeItem(KEY) } catch {  }
}

export function clearWorkspaceFull(): Promise<void> {
  const write = removeWorkspaceFull()
  lastWrite = write
  return write
}

async function removeWorkspaceFull(): Promise<void> {
  try { localStorage.removeItem(KEY) } catch {  }
  if (hasIdb()) { try { await idbDelete() } catch {  } }
}
