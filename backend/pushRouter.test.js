const crypto = require('crypto');
const express = require('express');
const { createPushRouter, CRON_SECRET_HEADER } = require('./pushRouter');
const { createPushService } = require('./pushService');
const adminMiddleware = require('./adminMiddleware');

jest.mock('./logger', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
const logger = require('./logger');

const SECRET = 'x'.repeat(20) + crypto.randomUUID();
const PRIVATE_KEY = 'clave-privada-de-prueba';
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/navegador-1';
const KEYS = { p256dh: crypto.createECDH('prime256v1').generateKeys('base64url'), auth: crypto.randomBytes(16).toString('base64url') };
const ROUTES = [['GET', '/config'], ['POST', '/subscribe'], ['DELETE', '/unsubscribe'], ['POST', '/test']];

let server;
let stored;

const start = async ({ enabled = true, cronSecret = SECRET, service } = {}) => {
    stored = new Map();
    const pushService = service || createPushService({
        config: enabled
            ? { enabled, publicKey: 'publica', vapidDetails: { subject: 'mailto:a@example.com', publicKey: 'publica', privateKey: PRIVATE_KEY } }
            : { enabled, publicKey: null, vapidDetails: null },
        subscriptionRepository: {
            save: async ({ userId, endpoint, keys }) => { const created = !stored.has(endpoint); stored.set(endpoint, { _id: endpoint, userId, endpoint, keys }); return { created }; },
            trimForUser: async () => 0,
            findForUser: async (userId) => [...stored.values()].filter((item) => item.userId === userId),
            findAll: async () => [...stored.values()],
            deleteForUser: async (_userId, endpoint) => Number(stored.delete(endpoint)),
            deleteById: async (id) => Number(stored.delete(id)),
            moveLastSentAt: async () => true
        },
        userRepository: { findByEmail: async (email) => ({ _id: email }) },
        veloRepository: { findByReleaseDate: async () => ({ _id: 'pista' }) },
        loadWebPush: async () => ({ sendNotification: async () => {} }),
        logger
    });
    const app = express();
    app.use(express.json());
    app.use('/api/push', createPushRouter({
        pushService,
        adminMiddleware,
        cronSecret,
        authMiddleware: (req, res, next) => {
            const role = (req.headers.authorization || '').replace('Bearer ', '');
            if (!role) return res.status(401).json({ message: 'Acceso denegado: No hay token' });
            req.user = { email: `${role}@uclm.es`, role };
            return next();
        }
    }));
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
};

const request = async (method, path, { role, body, headers = {} } = {}) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/push${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(role ? { Authorization: `Bearer ${role}` } : {}), ...headers },
        body: body && JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() };
};

afterEach(async () => { await new Promise((resolve) => server.close(resolve)); });

describe('Permisos', () => {
    test.each(ROUTES)('%s %s exige sesión', async (method, path) => {
        await start();
        expect((await request(method, path, method === 'GET' ? {} : { body: { endpoint: ENDPOINT } })).status).toBe(401);
    });

    test('solo un administrador puede enviar un aviso de prueba', async () => {
        await start();
        expect((await request('POST', '/test', { role: 'usuario', body: {} })).status).toBe(403);
        await request('POST', '/subscribe', { role: 'admin', body: { endpoint: ENDPOINT, keys: KEYS } });
        expect(await request('POST', '/test', { role: 'admin', body: { endpoint: ENDPOINT } })).toEqual({ status: 200, body: { sent: 1, removed: 0, failed: 0 } });
    });
});

describe('Suscripción', () => {
    test('la primera vez responde 201, repetirla 200 y no se duplica', async () => {
        await start();
        const subscribe = () => request('POST', '/subscribe', { role: 'usuario', body: { endpoint: ENDPOINT, expirationTime: null, keys: KEYS } });

        expect([(await subscribe()).status, (await subscribe()).status, stored.size]).toEqual([201, 200, 1]);
        expect((await request('DELETE', '/unsubscribe', { role: 'usuario', body: { endpoint: ENDPOINT } })).status).toBe(200);
        expect((await request('DELETE', '/unsubscribe', { role: 'usuario', body: { endpoint: ENDPOINT } })).status).toBe(200);
        expect(stored.size).toBe(0);
    });

    test('una dirección que no es de un proveedor responde 400', async () => {
        await start();
        expect(await request('POST', '/subscribe', { role: 'usuario', body: { endpoint: 'https://169.254.169.254/latest', keys: KEYS } }))
            .toEqual({ status: 400, body: { message: 'La suscripción del navegador no es válida', code: 'INVALID_SUBSCRIPTION' } });
    });

    test('un fallo interno responde 500 sin detalles', async () => {
        await start({ service: { subscribe: async () => { throw new Error('mongodb://interno'); } } });
        const { status, body } = await request('POST', '/subscribe', { role: 'usuario', body: {} });
        expect([status, JSON.stringify(body)]).toEqual([500, expect.not.stringContaining('mongodb')]);
    });
});

describe('Sin claves VAPID', () => {
    beforeEach(() => start({ enabled: false }));

    test('la configuración responde 200 y dice que están apagados', async () => {
        expect(await request('GET', '/config', { role: 'usuario' })).toEqual({ status: 200, body: { pushEnabled: false, publicKey: null } });
    });

    test('suscribirse responde 503 y el envío diario no hace nada', async () => {
        expect((await request('POST', '/subscribe', { role: 'usuario', body: { endpoint: ENDPOINT, keys: KEYS } })).body.code).toBe('PUSH_DISABLED');
        expect(await request('POST', '/cron/velo', { headers: { [CRON_SECRET_HEADER]: SECRET } }))
            .toMatchObject({ status: 200, body: { pushEnabled: false, sent: 0, failed: 0 } });
    });
});

describe('Envío diario', () => {
    const cron = (headers, role) => request('POST', '/cron/velo', { headers, role });

    test('con el secreto avisa a todos y responde solo con recuentos', async () => {
        await start();
        await request('POST', '/subscribe', { role: 'usuario', body: { endpoint: ENDPOINT, keys: KEYS } });
        const { status, body } = await cron({ [CRON_SECRET_HEADER]: SECRET });

        expect([status, body.sent]).toEqual([200, 1]);
        expect(Object.keys(body)).toEqual(['date', 'pushEnabled', 'hasTrack', 'subscriptions', 'pending', 'sent', 'removed', 'failed']);
    });

    test.each([
        ['sin secreto', {}],
        ['con otro', { [CRON_SECRET_HEADER]: 'otro' }],
        ['con uno igual de largo', { [CRON_SECRET_HEADER]: 'y'.repeat(SECRET.length) }],
        ['con el principio', { [CRON_SECRET_HEADER]: SECRET.slice(0, -1) }],
        ['con la cabecera de App Engine', { 'X-Appengine-Cron': 'true' }]
    ])('%s responde 401, aunque la sesión sea de administrador', async (_name, headers) => {
        await start();
        expect((await cron(headers, 'admin')).status).toBe(401);
    });

    test('compara en tiempo constante, también si la longitud no coincide', async () => {
        await start();
        const compare = jest.spyOn(crypto, 'timingSafeEqual');
        await cron({ [CRON_SECRET_HEADER]: 'corto' });
        await cron({ [CRON_SECRET_HEADER]: SECRET });

        expect(compare).toHaveBeenCalledTimes(2);
        compare.mock.calls.forEach(([received, expected]) => expect([received.length, expected.length]).toEqual([32, 32]));
        compare.mockRestore();
    });

    test.each(['', null, 'demasiado-corto'])('con un secreto %j no se puede usar', async (cronSecret) => {
        await start({ cronSecret });
        expect(await cron({ [CRON_SECRET_HEADER]: cronSecret || '' })).toMatchObject({ status: 503, body: { code: 'PUSH_CRON_DISABLED' } });
    });
});

test('ninguna respuesta ni el registro llevan la clave privada o el secreto', async () => {
    await start();
    const body = { endpoint: ENDPOINT, keys: KEYS };
    const responses = [
        ...await Promise.all(ROUTES.map(([method, path]) => request(method, path, { role: 'admin', ...(method === 'GET' ? {} : { body }) }))),
        await request('POST', '/cron/velo', { headers: { [CRON_SECRET_HEADER]: SECRET } })
    ];
    const visible = JSON.stringify([responses, logger.info.mock.calls, logger.warn.mock.calls, logger.error.mock.calls]);
    expect(visible).not.toContain(PRIVATE_KEY);
    expect(visible).not.toContain(SECRET);
});
