require('fake-indexeddb/auto');

const ANA = 'ana@uclm.es';
const BRUNO = 'bruno@uclm.es';
const eco = (id, owner = ANA, writtenAt = '2026-12-23T10:00:00.000Z') => ({
    clientRequestId: id, owner, text: `Texto ${id}`, title: '', vinylId: null, vinyl: null, writtenAt
});

let diaryOutbox;

beforeEach(() => {
    // Cada prueba estrena base de datos y módulo, como una pestaña recién abierta.
    globalThis.indexedDB = new (require('fake-indexeddb').IDBFactory)();
    jest.resetModules();
    ({ diaryOutbox } = require('./frontend/js/diaryOutbox.js'));
});

test('conserva lo pendiente por orden de escritura', async () => {
    await diaryOutbox.addPending(eco('b', ANA, '2026-12-23T12:00:00.000Z'));
    await diaryOutbox.addPending(eco('a', ANA, '2026-12-23T11:00:00.000Z'));
    await diaryOutbox.addPending({ ...eco('b', ANA, '2026-12-23T12:00:00.000Z'), error: 'No vale' });

    expect((await diaryOutbox.listPending(ANA)).map(({ clientRequestId, error }) => [clientRequestId, error])).toEqual([['a', undefined], ['b', 'No vale']]);
    await diaryOutbox.removePending('a');
    expect(await diaryOutbox.listPending(ANA)).toHaveLength(1);
});

test('en un equipo compartido cada cuenta solo ve lo suyo', async () => {
    await diaryOutbox.addPending(eco('a', ' Ana@uclm.es '));
    await diaryOutbox.addPending(eco('b', BRUNO));
    await diaryOutbox.saveDraft(ANA, { text: 'A medias', title: '', vinyl: null });

    expect((await diaryOutbox.listPending(ANA)).map(({ text }) => text)).toEqual(['Texto a']);
    expect(await diaryOutbox.loadDraft('ANA@uclm.es')).toMatchObject({ text: 'A medias' });
    expect(await diaryOutbox.loadDraft(BRUNO)).toBeNull();
});

test('el recuento incluye todas las cuentas y vaciar no deja nada', async () => {
    await diaryOutbox.addPending(eco('a'));
    await diaryOutbox.addPending(eco('b', BRUNO));
    await diaryOutbox.saveDraft(ANA, { text: 'A medias', title: '', vinyl: null });
    expect(await diaryOutbox.count()).toEqual({ pending: 2, drafts: 1 });

    await diaryOutbox.clear();
    expect(await diaryOutbox.count()).toEqual({ pending: 0, drafts: 0 });
});

test('después de vaciar, la página que se está cerrando no puede volver a guardar', async () => {
    await diaryOutbox.clear();

    await expect(diaryOutbox.saveDraft(ANA, { text: 'Tarde' })).rejects.toThrow();
    await expect(diaryOutbox.addPending(eco('a'))).rejects.toThrow();
    expect(await diaryOutbox.count()).toEqual({ pending: 0, drafts: 0 });
});

test('sin sesión no se guarda nada', async () => {
    await expect(diaryOutbox.saveDraft('', { text: 'De nadie' })).rejects.toThrow();
    await expect(diaryOutbox.addPending(eco('a', null))).rejects.toThrow();
});

test('si IndexedDB falla una vez, el siguiente intento vuelve a abrirla', async () => {
    const real = globalThis.indexedDB;
    globalThis.indexedDB = { open: () => { throw new Error('Bloqueada'); } };
    await expect(diaryOutbox.count()).rejects.toThrow('Bloqueada');

    globalThis.indexedDB = real;
    expect(await diaryOutbox.count()).toEqual({ pending: 0, drafts: 0 });
});
