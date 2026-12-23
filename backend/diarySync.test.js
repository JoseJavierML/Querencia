const { createDiarySync } = require('./frontend/js/diarySync.js');

const eco = (id, overrides = {}) => ({ clientRequestId: id, owner: 'ana', text: `Texto ${id}`, writtenAt: `2026-12-23T10:00:0${id}.000Z`, ...overrides });
const httpError = (status, message = `Estado ${status}`) => Object.assign(new Error(message), { status });

let pending;
let online;
let send;
let states;
let outbox;
let sync;

beforeEach(() => {
    pending = new Map();
    online = true;
    states = [];
    outbox = {
        addPending: jest.fn(async (entry) => { pending.set(entry.clientRequestId, entry); }),
        removePending: jest.fn(async (id) => { pending.delete(id); }),
        listPending: jest.fn(async () => [...pending.values()]),
        removeDraft: jest.fn(async () => {})
    };
    send = jest.fn(async (entry) => ({ _id: `guardado-${entry.clientRequestId}` }));
    sync = createDiarySync({ outbox, send: (...args) => send(...args), getOwner: () => 'ana', isOnline: () => online, onChange: (state) => states.push(state) });
});

const last = () => states.at(-1);

describe('Guardar un eco', () => {
    test('se guarda antes en el dispositivo y se quita cuando el servidor lo confirma', async () => {
        send.mockImplementation(async (entry) => { expect(pending.has(entry.clientRequestId)).toBe(true); return { _id: 'x' }; });

        expect(await sync.save(eco(1))).toEqual({ status: 'enviado', saved: { _id: 'x' }, stored: true });
        expect(pending.size).toBe(0);
        expect(outbox.removeDraft).toHaveBeenCalledWith('ana');
        expect(send).toHaveBeenCalledWith(eco(1), { late: false });
    });

    test('sin conexión queda pendiente y no se intenta enviar', async () => {
        online = false;

        expect(await sync.save(eco(1))).toEqual({ status: 'pendiente', reason: 'red', stored: true });
        expect(send).not.toHaveBeenCalled();
        expect(last()).toMatchObject({ offline: true, pending: [eco(1)] });
    });

    test.each([
        ['la red falla aunque el navegador crea que hay', () => { throw new TypeError('Failed to fetch'); }, 'red', { offline: true, sessionExpired: false }],
        ['el servidor responde 503', () => { throw httpError(503); }, 'servidor', { offline: false, sessionExpired: false }],
        ['la sesión ha caducado', () => { throw httpError(401); }, 'sesion', { offline: false, sessionExpired: true }],
        ['responde otra página, como la de acceso a una wifi', () => ({ message: '<html>' }), 'red', { offline: true, sessionExpired: false }]
    ])('queda pendiente si %s', async (_name, answer, reason, state) => {
        send.mockImplementation(async () => answer());

        expect(await sync.save(eco(1))).toMatchObject({ status: 'pendiente', reason, stored: true });
        expect(pending.size).toBe(1);
        expect(last()).toMatchObject(state);
    });

    test('un eco que el servidor rechaza no se queda en la cola: vuelve al editor', async () => {
        send.mockRejectedValue(httpError(400, 'El texto no puede estar vacío'));

        expect(await sync.save(eco(1))).toEqual({ status: 'rechazado', message: 'El texto no puede estar vacío', stored: true });
        expect(pending.size).toBe(0);
    });

    test('sin IndexedDB se envía igual, y si falla avisa de que no está guardado', async () => {
        outbox.addPending.mockRejectedValue(new Error('No disponible'));
        expect(await sync.save(eco(1))).toMatchObject({ status: 'enviado', stored: false });

        send.mockRejectedValue(new TypeError('Failed to fetch'));
        expect(await sync.save(eco(2))).toMatchObject({ status: 'pendiente', stored: false });
    });
});

describe('Sincronizar', () => {
    beforeEach(() => { [1, 2, 3].forEach((id) => pending.set(id, eco(id))); });

    test('envía por orden, con la fecha en que se escribieron, y vacía la cola', async () => {
        const sent = await sync.syncAll();

        expect(send.mock.calls.map(([{ clientRequestId }, options]) => [clientRequestId, options.late])).toEqual([[1, true], [2, true], [3, true]]);
        expect(sent[0]).toEqual({ clientRequestId: 1, saved: { _id: 'guardado-1' } });
        expect(states[0].syncing).toBe(true);
        expect(last()).toMatchObject({ syncing: false, pending: [] });
    });

    test('dos avisos de conexión a la vez no envían nada dos veces', async () => {
        await Promise.all([sync.syncAll(), sync.syncAll(), sync.save(eco(4))]);
        expect(send).toHaveBeenCalledTimes(4);
    });

    test.each([[401], [429], [503], [undefined]])('se detiene en el primer fallo temporal (%s) y conserva el resto', async (status) => {
        send.mockImplementationOnce(async () => ({ _id: 'a' })).mockRejectedValue(status ? httpError(status) : new TypeError('Failed to fetch'));

        expect(await sync.syncAll()).toHaveLength(1);
        expect(send).toHaveBeenCalledTimes(2);
        expect([...pending.keys()]).toEqual([2, 3]);
        expect(last().syncing).toBe(false);
    });

    test('uno rechazado no bloquea a los demás y solo se repite si se pide', async () => {
        send.mockImplementationOnce(async () => { throw httpError(400, 'El vinilo no existe'); });

        expect(await sync.syncAll()).toHaveLength(2);
        expect(last().pending).toEqual([{ ...eco(1), error: 'El vinilo no existe' }]);
        send.mockClear();
        expect(await sync.syncAll()).toEqual([]);
        expect(send).not.toHaveBeenCalled();
        expect(await sync.syncAll({ retryRejected: true })).toHaveLength(1);
    });

    test('sin conexión no intenta nada', async () => {
        online = false;
        expect(await sync.syncAll()).toEqual([]);
        expect(send).not.toHaveBeenCalled();
    });

    test('descartar un eco lo quita de la cola', async () => {
        await sync.discard(2);
        expect(last().pending.map(({ clientRequestId }) => clientRequestId)).toEqual([1, 3]);
    });
});

test('la página puede informar de lo que pasó en sus peticiones', () => {
    sync.report(new TypeError('Failed to fetch'));
    expect(last()).toMatchObject({ offline: true, sessionExpired: false });
    sync.report(httpError(401));
    expect(last()).toMatchObject({ offline: false, sessionExpired: true });
    sync.report(httpError(500));
    expect(last()).toMatchObject({ offline: false, sessionExpired: true });
    sync.report(null);
    expect(last()).toMatchObject({ offline: false, sessionExpired: false });
});
