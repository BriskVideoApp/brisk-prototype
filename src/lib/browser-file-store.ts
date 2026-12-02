async function fileTransaction<T>(databaseName: string, storeName: string, mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(databaseName, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(storeName);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      const request = action(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export function browserFileStore(databaseName: string, storeName: string) {
  return {
    save: (id: string, file: Blob) => fileTransaction(databaseName, storeName, "readwrite", store => store.put(file, id)),
    load: (id: string) => fileTransaction<Blob | undefined>(databaseName, storeName, "readonly", store => store.get(id)),
    remove: (id: string) => fileTransaction(databaseName, storeName, "readwrite", store => store.delete(id)),
  };
}
