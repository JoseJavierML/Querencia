// Arranca el servidor real con las sesiones en una MongoDB real. Solo se simulan los usuarios,
// para no compartir colección con userModel.test.js, que se ejecuta a la vez.
const os = require('os');
require('dotenv').config({ quiet: true });

// Sin credenciales, el servidor no monta el acceso con Google.
process.env.GOOGLE_CLIENT_ID = 'id-de-prueba';
process.env.GOOGLE_CLIENT_SECRET = 'secreto-de-prueba';

const mockUsers = new Map();
jest.mock('./userModel', () => ({
    findByEmail: async (email) => mockUsers.get(email) || null,
    login: async (email) => {
        const user = mockUsers.get(email);
        if (!user) {
            throw Object.assign(new Error('Credenciales incorrectas'), { code: 'INVALID_CREDENTIALS' });
        }
        return user;
    },
    delete: async (email) => {
        if (!mockUsers.delete(email)) {
            throw Object.assign(new Error('Usuario no encontrado'), { code: 'USER_NOT_FOUND' });
        }
        return true;
    }
}));

const TEST_URI = (process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/querencia_test')
    .replace('/querencia?', '/querencia_test?');

let mongoose;
let Session;
let server;

// Cada arranque carga los módulos de nuevo, como un proceso recién iniciado.
const startServer = async () => {
    jest.resetModules();
    mongoose = require('mongoose');
    // dbName asegura la base de pruebas; runtimeAdapters, la conexión del driver dentro de Jest.
    await mongoose.connect(TEST_URI, { dbName: 'querencia_test', runtimeAdapters: { os } });
    ({ Session } = require('./sessionModel'));
    await Session.init();
    const { app } = require('./server');
    // Sustituye a Google: da por identificada a la cuenta de Ana.
    require('passport').use({
        name: 'google',
        authenticate() { this.success(mockUsers.get('ana@uclm.es')); }
    });
    await new Promise((resolve) => { server = app.listen(0, resolve); });
};

const stopServer = async () => {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
};

const request = async (path, { method = 'GET', token, body } = {}) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
        method,
        headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: body && JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() };
};

const login = async (email) => {
    const { status, body } = await request('/login', { method: 'POST', body: { email, password: 'clave' } });
    expect(status).toBe(200);
    return body.token;
};

const sessionStatus = async (token) => (await request('/session', { token })).status;

beforeAll(startServer);
afterAll(async () => {
    await Session.deleteMany({});
    await stopServer();
});

beforeEach(async () => {
    await Session.deleteMany({});
    mockUsers.clear();
    mockUsers.set('ana@uclm.es', { email: 'ana@uclm.es', role: 'usuario' });
    mockUsers.set('admin@uclm.es', { email: 'admin@uclm.es', role: 'admin' });
});

describe('GET /api/health con una base de datos real', () => {
    test('responde 200 con la conexión abierta y 503 al perderla', async () => {
        expect(await request('/health')).toEqual({
            status: 200,
            body: { status: 'ok', commit: 'local', db: 'ok' }
        });

        await mongoose.disconnect();

        expect(await request('/health')).toEqual({
            status: 503,
            body: { status: 'error', commit: 'local', db: 'error' }
        });
        await stopServer();
        await startServer();
    });
});

describe('Sesiones en MongoDB', () => {
    test('el inicio de sesión guarda el hash del token y su caducidad a 7 días', async () => {
        const token = await login('ana@uclm.es');
        const [stored, ...others] = await Session.find({}).lean();

        expect(others).toHaveLength(0);
        expect(JSON.stringify(stored)).not.toContain(token);
        expect(stored.expiresAt - stored.createdAt).toBe(7 * 24 * 60 * 60 * 1000);

        const { status, body } = await request('/session', { token });
        expect(status).toBe(200);
        expect(body.user).toEqual({ email: 'ana@uclm.es', role: 'usuario' });
    });

    test('el acceso con Google también abre una sesión en MongoDB', async () => {
        const response = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/google/callback`);
        const [, token] = (await response.text()).match(/setItem\('token', "([^"]+)"\)/);

        expect(response.status).toBe(200);
        expect(await sessionStatus(token)).toBe(200);
        expect(await Session.countDocuments({})).toBe(1);
    });

    test('la colección tiene el índice TTL sobre la fecha de caducidad', async () => {
        const indexes = await Session.collection.indexes();

        expect(indexes).toContainEqual(expect.objectContaining({
            key: { expiresAt: 1 },
            expireAfterSeconds: 0
        }));
    });

    test('una sesión caducada responde 401 aunque MongoDB todavía no la haya borrado', async () => {
        const token = await login('ana@uclm.es');
        await Session.updateOne({}, { expiresAt: new Date(Date.now() - 1) });

        expect(await sessionStatus(token)).toBe(401);
    });

    test('un token alterado o del formato anterior responde 401', async () => {
        const token = await login('ana@uclm.es');
        const altered = (token[0] === 'A' ? 'B' : 'A') + token.slice(1);

        const { status, body } = await request('/session', { token: altered });
        expect(status).toBe(401);
        expect(body).toEqual({ authenticated: false, message: 'Sesión inválida o expirada' });
        expect(await sessionStatus('token_1766400000000_k3j9x2m1q')).toBe(401);
        expect(await sessionStatus(token)).toBe(200);
    });

    test('cerrar sesión revoca solo ese token', async () => {
        const phone = await login('ana@uclm.es');
        const laptop = await login('ana@uclm.es');

        expect((await request('/logout', { method: 'POST', token: phone })).status).toBe(200);
        expect(await sessionStatus(phone)).toBe(401);
        expect(await sessionStatus(laptop)).toBe(200);
    });

    test('eliminar una cuenta borra también sus avisos de El Velo y conserva los de las demás', async () => {
        const { PushSubscription, PushSubscriptionRepository } = require('./pushSubscriptionModel');
        const [ana, admin] = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
        mockUsers.set('ana@uclm.es', { ...mockUsers.get('ana@uclm.es'), _id: ana });
        const keys = { p256dh: 'p', auth: 'a' };
        try {
            await PushSubscriptionRepository.save({ userId: ana, endpoint: `https://fcm.googleapis.com/${ana}`, keys });
            await PushSubscriptionRepository.save({ userId: admin, endpoint: `https://fcm.googleapis.com/${admin}`, keys });

            const token = await login('admin@uclm.es');
            expect((await request('/users/ana%40uclm.es', { method: 'DELETE', token })).status).toBe(200);
            expect(await PushSubscriptionRepository.findForUser(ana)).toEqual([]);
            expect(await PushSubscriptionRepository.findForUser(admin)).toHaveLength(1);
        } finally {
            await PushSubscription.deleteMany({ userId: { $in: [ana, admin] } });
        }
    });

    test('eliminar una cuenta revoca todas sus sesiones y conserva las demás', async () => {
        const phone = await login('ana@uclm.es');
        const laptop = await login('ana@uclm.es');
        const admin = await login('admin@uclm.es');

        const { status } = await request('/users/ana%40uclm.es', { method: 'DELETE', token: admin });
        expect(status).toBe(200);
        expect(await sessionStatus(phone)).toBe(401);
        expect(await sessionStatus(laptop)).toBe(401);
        expect(await sessionStatus(admin)).toBe(200);
    });

    test('el panel de salud cuenta las sesiones por rol y no enseña correos, tokens ni hashes', async () => {
        await login('ana@uclm.es');
        await login('ana@uclm.es');
        const admin = await login('admin@uclm.es');
        const listener = await login('ana@uclm.es');

        expect((await request('/admin/salud', { token: listener })).status).toBe(403);
        const { status, body } = await request('/admin/salud', { token: admin });
        expect(status).toBe(200);
        expect(body.sessions).toEqual({
            active: 4,
            byRole: [{ role: 'admin', sessions: 1, accounts: 1 }, { role: 'usuario', sessions: 3, accounts: 1 }],
            expired: 0
        });
        const hashes = (await Session.find().lean()).map(({ tokenHash }) => tokenHash);
        [admin, listener, '@', ...hashes].forEach((secret) => expect(JSON.stringify(body)).not.toContain(secret));
    });

    test('desde el panel se cierran las demás sesiones propias y las de otra cuenta', async () => {
        const close = (token, body) => request('/admin/salud/sesiones/cerrar', { method: 'POST', token, body });
        const phone = await login('ana@uclm.es');
        const laptop = await login('admin@uclm.es');
        const admin = await login('admin@uclm.es');

        expect(await close(phone, { alcance: 'cuenta', email: 'admin@uclm.es' })).toMatchObject({ status: 403 });
        expect((await close(admin, { alcance: 'propias' })).body).toEqual({ cerradas: 1 });
        expect([await sessionStatus(laptop), await sessionStatus(admin), await sessionStatus(phone)]).toEqual([401, 200, 200]);
        expect((await close(admin, { alcance: 'cuenta', email: ' Ana@uclm.es ' })).body).toEqual({ cerradas: 1 });
        expect(await sessionStatus(phone)).toBe(401);
    });

    test('borra las sesiones caducadas que MongoDB aún no ha retirado', async () => {
        const expired = await login('ana@uclm.es');
        const admin = await login('admin@uclm.es');
        await Session.updateOne({ email: 'ana@uclm.es' }, { $set: { expiresAt: new Date(Date.now() - 1000) } });

        expect(await sessionStatus(expired)).toBe(401);
        const { status, body } = await request('/admin/salud/sesiones/cerrar', { method: 'POST', token: admin, body: { alcance: 'caducadas' } });
        expect(status).toBe(200);
        // El índice TTL puede adelantarse: lo que importa es que no quede ninguna.
        expect(body.cerradas).toBeLessThanOrEqual(1);
        expect(await Session.countDocuments()).toBe(1);
        expect(await sessionStatus(admin)).toBe(200);
    });

    test('la sesión sigue abierta tras reiniciar el servidor', async () => {
        const token = await login('ana@uclm.es');

        await stopServer();
        await startServer();

        expect(await sessionStatus(token)).toBe(200);
    });
});
