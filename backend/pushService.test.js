const crypto = require('crypto');
const { createPushService, normalizeSubscription, MAX_DEVICES_PER_USER } = require('./pushService');

const createBrowserKeys = () => {
    const ecdh = crypto.createECDH('prime256v1');
    return { p256dh: ecdh.generateKeys('base64url'), auth: crypto.randomBytes(16).toString('base64url') };
};
const KEYS = createBrowserKeys();
const FCM = 'https://fcm.googleapis.com/fcm/send/navegador-1';
const CONFIG = { enabled: true, publicKey: 'publica', vapidDetails: { subject: 'mailto:a@example.com', publicKey: 'publica', privateKey: 'privada' } };
const DISABLED = { enabled: false, publicKey: null, vapidDetails: null };
// Las 23:30 UTC del 22 ya son el 23 en Madrid.
const NOW = new Date('2026-12-22T23:30:00.000Z');
const pushError = (statusCode) => Object.assign(new Error('Received unexpected response code'), { statusCode, endpoint: FCM });

let repository;
let sendNotification;
let logger;
let track;
let wait;

const createService = (overrides = {}) => createPushService({
    config: CONFIG,
    subscriptionRepository: repository,
    userRepository: { findByEmail: async (email) => (email === 'nadie@uclm.es' ? null : { _id: `id-${email}` }) },
    veloRepository: { findByReleaseDate: jest.fn(async (date) => (track && track.getTime() === date.getTime() ? { _id: 'pista' } : null)) },
    loadWebPush: async () => ({ sendNotification }),
    logger,
    now: () => NOW,
    wait,
    ...overrides
});

const device = (id, overrides = {}) => ({ _id: id, endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, keys: KEYS, lastSentAt: null, ...overrides });

beforeEach(() => {
    track = new Date('2026-12-23T00:00:00.000Z');
    logger = { warn: jest.fn(), info: jest.fn(), error: jest.fn() };
    wait = jest.fn(async () => {});
    sendNotification = jest.fn(async () => ({ statusCode: 201 }));
    repository = {
        save: jest.fn(async () => ({ created: true })),
        trimForUser: jest.fn(async () => 0),
        findForUser: jest.fn(async () => [device('a')]),
        findAll: jest.fn(async () => [device('a'), device('b')]),
        deleteForUser: jest.fn(async () => 1),
        deleteById: jest.fn(async () => 1),
        moveLastSentAt: jest.fn(async () => true)
    };
});

describe('Direcciones admitidas (SSRF)', () => {
    test.each([
        FCM,
        'https://updates.push.services.mozilla.com/wpush/v2/abc',
        'https://web.push.apple.com/QABC',
        'https://wns2-par02p.notify.windows.com/w/?token=abc'
    ])('acepta un proveedor conocido: %s', (endpoint) => {
        expect(normalizeSubscription({ endpoint, keys: KEYS })).toEqual({ endpoint, keys: KEYS });
    });

    test.each([
        ['sin cifrar', 'http://fcm.googleapis.com/fcm/send/a'],
        ['la propia máquina', 'https://localhost/a'],
        ['una IP local', 'https://127.0.0.1/a'],
        ['una IP local en decimal', 'https://2130706433/a'],
        ['IPv6 local', 'https://[::1]/a'],
        ['los metadatos de Google Cloud', 'http://metadata.google.internal/computeMetadata/v1/'],
        ['la IP de los metadatos', 'https://169.254.169.254/latest'],
        ['una red privada', 'https://10.0.0.5/a'],
        ['un dominio cualquiera', 'https://example.com/a'],
        ['un dominio que empieza como uno conocido', 'https://fcm.googleapis.com.example.com/a'],
        ['un dominio que acaba como uno conocido', 'https://malonotify.windows.com/a'],
        ['otro servicio de Google', 'https://storage.googleapis.com/a'],
        ['el dominio conocido como usuario', 'https://fcm.googleapis.com@example.com/a'],
        ['credenciales', 'https://user:clave@fcm.googleapis.com/a'],
        ['otro puerto', 'https://fcm.googleapis.com:8443/a'],
        ['sin ruta', 'https://fcm.googleapis.com/'],
        ['otro protocolo', 'file:///etc/passwd'],
        ['demasiado larga', `${FCM}${'a'.repeat(2048)}`],
        ['un objeto', { $ne: null }],
        ['nada', undefined]
    ])('rechaza %s', async (_name, endpoint) => {
        await expect(createService().subscribe({ email: 'ana@uclm.es', subscription: { endpoint, keys: KEYS } }))
            .rejects.toMatchObject({ status: 400, code: 'INVALID_SUBSCRIPTION' });
        expect(repository.save).not.toHaveBeenCalled();
    });

    test.each([
        ['sin claves', undefined],
        ['con un secreto corto', { ...KEYS, auth: 'AAAA' }],
        ['con una clave que no es base64url', { ...KEYS, p256dh: 'no es una clave' }],
        ['con un punto fuera de la curva', { ...KEYS, p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString('base64url') }],
        ['con claves que no son texto', { p256dh: { $gt: '' }, auth: 5 }]
    ])('rechaza una suscripción %s', (_name, keys) => {
        expect(() => normalizeSubscription({ endpoint: FCM, keys })).toThrow('La suscripción del navegador no es válida');
    });

    test('guarda solo los campos conocidos', () => {
        expect(normalizeSubscription({ endpoint: FCM, keys: { ...KEYS, otra: 1 }, userId: 'otro', lastSentAt: 'hoy' })).toEqual({ endpoint: FCM, keys: KEYS });
    });
});

describe('Suscripciones', () => {
    test('se guardan a nombre de quien tiene la sesión y con un máximo de dispositivos', async () => {
        expect(await createService().subscribe({ email: 'ana@uclm.es', subscription: { endpoint: FCM, keys: KEYS } })).toEqual({ created: true });
        expect(repository.save).toHaveBeenCalledWith({ userId: 'id-ana@uclm.es', endpoint: FCM, keys: KEYS });
        expect(repository.trimForUser).toHaveBeenCalledWith('id-ana@uclm.es', MAX_DEVICES_PER_USER);
    });

    test('sin claves VAPID no se admiten altas, pero sí bajas', async () => {
        const service = createService({ config: DISABLED });

        expect(service.getConfig()).toEqual({ pushEnabled: false, publicKey: null });
        await expect(service.subscribe({ email: 'ana@uclm.es', subscription: { endpoint: FCM, keys: KEYS } })).rejects.toMatchObject({ status: 503, code: 'PUSH_DISABLED' });
        await expect(service.sendTest({ email: 'ana@uclm.es' })).rejects.toMatchObject({ status: 503 });
        expect(await service.unsubscribe({ email: 'ana@uclm.es', endpoint: FCM })).toBe(1);
    });

    test('la configuración pública no lleva la clave privada', () => {
        expect(createService().getConfig()).toEqual({ pushEnabled: true, publicKey: 'publica' });
    });

    test('la baja borra un dispositivo o, sin dirección, todos los de la cuenta', async () => {
        const service = createService();
        await service.unsubscribe({ email: 'ana@uclm.es', endpoint: FCM });
        await service.unsubscribe({ email: 'ana@uclm.es' });

        expect(repository.deleteForUser.mock.calls).toEqual([['id-ana@uclm.es', FCM], ['id-ana@uclm.es', undefined]]);
        await expect(service.unsubscribe({ email: 'ana@uclm.es', endpoint: { $ne: '' } })).rejects.toMatchObject({ status: 400 });
    });

    test('al borrar una cuenta desaparecen todas sus suscripciones', async () => {
        const service = createService();
        expect(await service.removeAllFor('ana@uclm.es')).toBe(1);
        expect(await service.removeAllFor('nadie@uclm.es')).toBe(0);
    });

    test('una sesión de una cuenta borrada no puede suscribirse', async () => {
        await expect(createService().subscribe({ email: 'nadie@uclm.es', subscription: { endpoint: FCM, keys: KEYS } })).rejects.toMatchObject({ status: 401 });
    });
});

describe('Aviso de prueba', () => {
    test('llega solo a los dispositivos propios y no cuenta como aviso del día', async () => {
        expect(await createService().sendTest({ email: 'admin@uclm.es', endpoint: FCM })).toEqual({ sent: 1, removed: 0, failed: 0 });
        expect(repository.findForUser).toHaveBeenCalledWith('id-admin@uclm.es', FCM);
        expect(repository.moveLastSentAt).not.toHaveBeenCalled();
    });

    test('sin suscripción lo explica', async () => {
        repository.findForUser.mockResolvedValue([]);
        await expect(createService().sendTest({ email: 'admin@uclm.es' })).rejects.toMatchObject({ status: 404, code: 'NO_SUBSCRIPTION' });
    });
});

describe('Aviso diario', () => {
    const notify = (overrides, options) => createService(overrides).notifyToday(options);

    test('avisa de la pista de hoy en Madrid, sin revelar nada de ella', async () => {
        expect(await notify()).toEqual({ date: '2026-12-23', pushEnabled: true, hasTrack: true, subscriptions: 2, pending: 2, sent: 2, removed: 0, failed: 0 });

        const [subscription, payload, options] = sendNotification.mock.calls[0];
        expect(subscription).toEqual({ endpoint: device('a').endpoint, keys: KEYS });
        expect(Object.keys(JSON.parse(payload))).toEqual(['title', 'body']);
        expect(payload).not.toContain('privada');
        expect(options).toMatchObject({ vapidDetails: CONFIG.vapidDetails, timeout: 10000, topic: 'velo' });
        expect(repository.moveLastSentAt).toHaveBeenCalledWith('a', null, NOW);
    });

    test('si hoy no hay pista no envía nada ni consulta las suscripciones', async () => {
        track = new Date('2026-12-22T00:00:00.000Z');
        expect(await notify()).toMatchObject({ hasTrack: false, sent: 0 });
        expect(repository.findAll).not.toHaveBeenCalled();
    });

    test('sin claves VAPID no envía nada y no falla', async () => {
        expect(await notify({ config: DISABLED })).toMatchObject({ pushEnabled: false, hasTrack: true, sent: 0, failed: 0 });
        expect(sendNotification).not.toHaveBeenCalled();
    });

    test('quien ya lo recibió hoy no lo recibe otra vez, según el día de Madrid', async () => {
        repository.findAll.mockResolvedValue([
            device('ayer', { lastSentAt: new Date('2026-12-22T22:59:00.000Z') }),
            device('hoy', { lastSentAt: new Date('2026-12-22T23:01:00.000Z') })
        ]);
        expect(await notify()).toMatchObject({ subscriptions: 2, pending: 1, sent: 1 });
        expect(sendNotification.mock.calls[0][0].endpoint).toContain('ayer');
    });

    test('si otra ejecución se adelanta, no se avisa dos veces', async () => {
        repository.moveLastSentAt.mockImplementation(async (id) => id !== 'a');
        expect(await notify()).toMatchObject({ pending: 2, sent: 1 });
        expect(sendNotification).toHaveBeenCalledTimes(1);
    });

    test('la simulación cuenta sin enviar ni anotar nada', async () => {
        expect(await notify({}, { simulate: true })).toMatchObject({ subscriptions: 2, pending: 2, sent: 0 });
        expect(await notify({ config: DISABLED }, { simulate: true })).toMatchObject({ pushEnabled: false, pending: 2 });
        expect(sendNotification).not.toHaveBeenCalled();
        expect(repository.moveLastSentAt).not.toHaveBeenCalled();
    });

    test.each([404, 410])('un %s borra la suscripción', async (status) => {
        sendNotification.mockRejectedValueOnce(pushError(status));
        expect(await notify()).toMatchObject({ sent: 1, removed: 1, failed: 0 });
        expect(repository.deleteById.mock.calls).toEqual([['a']]);
    });

    test.each([[429], [503], [undefined]])('un fallo temporal (%s) se reintenta una vez', async (status) => {
        repository.findAll.mockResolvedValue([device('a')]);
        sendNotification.mockRejectedValueOnce(pushError(status));
        expect(await notify()).toMatchObject({ sent: 1, failed: 0 });
        expect(wait).toHaveBeenCalledTimes(1);
    });

    test.each([[503, 2], [403, 1]])('si el envío falla con %s, la suscripción sigue y queda pendiente', async (status, attempts) => {
        repository.findAll.mockResolvedValue([device('a')]);
        sendNotification.mockRejectedValue(pushError(status));

        expect(await notify()).toMatchObject({ sent: 0, removed: 0, failed: 1 });
        expect(sendNotification).toHaveBeenCalledTimes(attempts);
        expect(repository.deleteById).not.toHaveBeenCalled();
        expect(repository.moveLastSentAt).toHaveBeenLastCalledWith('a', NOW, null);
    });

    test('el registro dice el proveedor y el motivo, nunca la dirección ni las claves', async () => {
        sendNotification.mockRejectedValue(pushError(403));
        await notify();

        const logged = JSON.stringify([logger.warn.mock.calls, logger.info.mock.calls, logger.error.mock.calls]);
        expect(logged).toContain('fcm.googleapis.com: 403');
        ['fcm/send', 'privada', KEYS.auth].forEach((secret) => expect(logged).not.toContain(secret));
    });

    test('con muchas suscripciones no abre todas las conexiones a la vez', async () => {
        let open = 0;
        let most = 0;
        repository.findAll.mockResolvedValue(Array.from({ length: 35 }, (_, index) => device(`d${index}`)));
        sendNotification.mockImplementation(async () => { open += 1; most = Math.max(most, open); await new Promise(setImmediate); open -= 1; });
        expect(await notify()).toMatchObject({ sent: 35 });
        expect(most).toBeLessThanOrEqual(10);
    });
});
