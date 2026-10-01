export interface DraftRecord {
  key: string;
  to: string;
  subject: string;
  content: string;
  updatedAt: number;
}

export function draftScope(mode: string, backendOrigin: string, userId: string | number, context = 'new'): string {
  return `${mode}:${backendOrigin || 'same-origin'}:${String(userId)}:${context}`;
}

function openDraftDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('cloud-mail-drafts', 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('drafts')) database.createObjectStore('drafts', { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Draft storage is unavailable.'));
  });
}

async function withStore<T>(mode: IDBTransactionMode, task: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDraftDatabase();
  return new Promise<T>((resolve, reject) => {
    const transaction = database.transaction('drafts', mode);
    const request = task(transaction.objectStore('drafts'));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Draft storage failed.'));
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error('Draft storage failed.'));
    };
  });
}

export const loadDraft = (key: string) => withStore<DraftRecord | undefined>('readonly', (store) => store.get(key));
export const saveDraft = (draft: DraftRecord) => withStore<IDBValidKey>('readwrite', (store) => store.put(draft));
export const removeDraft = (key: string) => withStore<undefined>('readwrite', (store) => store.delete(key));
