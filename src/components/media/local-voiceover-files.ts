async function voiceoverFile<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("brisk-voiceovers", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("audio");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction("audio", mode);
      const request = action(transaction.objectStore("audio"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export const saveLocalVoiceover = (id: string, file: Blob) =>
  voiceoverFile("readwrite", store => store.put(file, id));

export const loadLocalVoiceover = (id: string) =>
  voiceoverFile<Blob | undefined>("readonly", store => store.get(id));

export const deleteLocalVoiceover = (id: string) =>
  voiceoverFile("readwrite", store => store.delete(id));
