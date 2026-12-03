// Wrapper mínimo à volta do IndexedDB.
//
// A API nativa do IndexedDB funciona com eventos (onsuccess / onerror).
// Aqui embrulhamos esses pedidos em Promises para o resto da app poder
// usar async/await.
//
// Stores:
//   workouts — um registo por treino, chave = id (data ISO de início)
//   meta     — pequenos valores de estado da app, chave = key
//              (inclui a biblioteca de exercícios, chave 'library': ver library.js)

const DB_NAME = 'gym-tracker';
// Subir este número quando for preciso mudar a estrutura (novas stores,
// índices, etc.). O browser corre então o onupgradeneeded outra vez.
const DB_VERSION = 1;

let dbPromise = null;

/** Abre a base de dados (só uma vez; as chamadas seguintes reutilizam-na). */
export function openDB() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      // Corre quando a base de dados é criada ou quando DB_VERSION sobe.
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('workouts')) {
          db.createObjectStore('workouts', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return dbPromise;
}

/** Leitura: devolve o resultado do pedido quando ele termina. */
async function read(storeName, makeRequest) {
  const db = await openDB();
  const store = db.transaction(storeName, 'readonly').objectStore(storeName);
  const request = makeRequest(store);
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Escrita: só resolve quando a transação termina (oncomplete), ou seja,
 * quando os dados estão de facto gravados.
 */
async function write(storeName, doWrites) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  doWrites(tx.objectStore(storeName));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export function get(storeName, key) {
  return read(storeName, (store) => store.get(key));
}

/** Todos os registos, ordenados pela chave. */
export function getAll(storeName) {
  return read(storeName, (store) => store.getAll());
}

export function put(storeName, value) {
  return write(storeName, (store) => store.put(value));
}

export function remove(storeName, key) {
  return write(storeName, (store) => store.delete(key));
}

/** Grava vários registos numa só transação: ou entram todos, ou nenhum. */
export function putMany(storeName, values) {
  return write(storeName, (store) => {
    for (const value of values) store.put(value);
  });
}
