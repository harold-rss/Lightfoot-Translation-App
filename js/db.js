// Tiny promise wrapper around IndexedDB, the browser's on-device database.
// Stores: files (the synced text files, by name), extra (Strong's and Afrikaans files, by folder/name),
// meta (settings and place).

const DB_NAME = 'lightfoot';
const DB_VERSION = 2; // 2: the extra store (2026-12-29)
let dbPromise;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        for (const [name, opt] of [['files', { keyPath: 'name' }], ['meta', undefined], ['extra', { keyPath: 'name' }]]) {
          if (!d.objectStoreNames.contains(name)) d.createObjectStore(name, opt);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function done(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function store(name, mode = 'readonly') {
  return (await open()).transaction(name, mode).objectStore(name);
}

export const db = {
  async all(name) { return done((await store(name)).getAll()); },
  async get(name, key) { return done((await store(name)).get(key)); },
  async put(name, value, key) { return done((await store(name, 'readwrite')).put(value, key)); },
  async del(name, key) { return done((await store(name, 'readwrite')).delete(key)); },
  meta: {
    get: (key) => db.get('meta', key),
    set: (key, value) => db.put('meta', value, key),
  },
};
