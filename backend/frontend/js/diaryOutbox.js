// Ecos sin enviar y borradores de El Diario, guardados en este dispositivo con IndexedDB.
// Cada uno lleva la cuenta que lo escribió: en un equipo compartido nadie ve ni envía los de otra.
const DB_NAME = 'querencia-diario';
const DB_VERSION = 1;
const PENDING = 'pendientes';
const DRAFTS = 'borradores';

let opening = null;
let cleared = false;

const toOwner = (email) => String(email || '').trim().toLowerCase();

const openDatabase = () => {
    if (!opening) {
        opening = new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME, DB_VERSION);
            request.onupgradeneeded = () => {
                request.result.createObjectStore(PENDING, { keyPath: 'clientRequestId' });
                request.result.createObjectStore(DRAFTS, { keyPath: 'owner' });
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        opening.catch(() => { opening = null; });
    }
    return opening;
};

const run = async (mode, storeNames, action) => {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
        const transaction = database.transaction(storeNames, mode);
        const requests = storeNames.map((name) => action(transaction.objectStore(name)));
        transaction.oncomplete = () => resolve(requests.map(({ result }) => result));
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
    });
};

const write = async (storeName, value) => {
    // Tras cerrar sesión, la página sigue viva un instante: no debe volver a guardar nada.
    if (cleared || !value.owner) {
        throw new Error('No hay una sesión a la que asociar el texto');
    }
    await run('readwrite', [storeName], (store) => store.put(value));
};

export const diaryOutbox = {
    addPending: async (entry) => write(PENDING, { ...entry, owner: toOwner(entry.owner) }),

    removePending: async (clientRequestId) => {
        await run('readwrite', [PENDING], (store) => store.delete(clientRequestId));
    },

    /** Ecos sin enviar de una cuenta, del más antiguo al más reciente. */
    listPending: async (email) => {
        const [entries] = await run('readonly', [PENDING], (store) => store.getAll());
        return entries
            .filter(({ owner }) => owner === toOwner(email))
            .sort((left, right) => left.writtenAt.localeCompare(right.writtenAt));
    },

    saveDraft: async (email, draft) => write(DRAFTS, { ...draft, owner: toOwner(email) }),

    loadDraft: async (email) => {
        const [draft] = await run('readonly', [DRAFTS], (store) => store.get(toOwner(email)));
        return draft || null;
    },

    removeDraft: async (email) => {
        await run('readwrite', [DRAFTS], (store) => store.delete(toOwner(email)));
    },

    /** Todo lo que se perdería al vaciar, sea de la cuenta que sea. */
    count: async () => {
        const [pending, drafts] = await run('readonly', [PENDING, DRAFTS], (store) => store.count());
        return { pending, drafts };
    },

    clear: async () => {
        cleared = true;
        await run('readwrite', [PENDING, DRAFTS], (store) => store.clear());
    }
};
