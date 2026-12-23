const express = require('express');
const { createAdminRouter, toPublicUser } = require('./adminRouter');
const isAdminMiddleware = require('./adminMiddleware');

jest.mock('./logger', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));

const ADMIN_TOKEN = 'Bearer admin-token';
const USER_TOKEN = 'Bearer user-token';

const authMiddleware = (req, res, next) => {
    if (req.headers.authorization === ADMIN_TOKEN) {
        req.user = { email: 'Admin@Querencia.es', role: 'admin' };
        return next();
    }
    if (req.headers.authorization === USER_TOKEN) {
        req.user = { email: 'ana@uclm.es', role: 'usuario' };
        return next();
    }
    return res.status(401).json({ authenticated: false, message: 'Acceso denegado: No hay token' });
};

let revokeSessions;
let removeSubscriptions;

const createUserRepository = () => ({
    getAll: jest.fn(),
    delete: jest.fn()
});

const startServer = (userRepository) => new Promise((resolve) => {
    const app = express();
    app.use(express.json());
    app.use('/api', createAdminRouter({
        userRepository,
        authMiddleware,
        adminMiddleware: isAdminMiddleware,
        revokeSessions,
        removeSubscriptions
    }));
    const server = app.listen(0, () => resolve(server));
});

const stopServer = (server) => new Promise((resolve) => server.close(resolve));

let server;
let userRepository;

const request = async (path, { token, method = 'GET' } = {}) => {
    const { port } = server.address();
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
        method,
        headers: token ? { Authorization: token } : {}
    });
    return { status: response.status, body: await response.json() };
};

beforeEach(async () => {
    userRepository = createUserRepository();
    revokeSessions = jest.fn();
    removeSubscriptions = jest.fn();
    server = await startServer(userRepository);
});

afterEach(async () => {
    await stopServer(server);
});

describe('createAdminRouter', () => {
    test('exige sus dependencias', () => {
        expect(() => createAdminRouter({ authMiddleware, adminMiddleware: isAdminMiddleware }))
            .toThrow(/userRepository/);
    });
});

describe('GET /api/admin/dashboard', () => {
    test('responde 401 sin sesión, 403 a un oyente y 200 a un administrador', async () => {
        expect((await request('/api/admin/dashboard')).status).toBe(401);
        expect((await request('/api/admin/dashboard', { token: USER_TOKEN })).status).toBe(403);

        const { status, body } = await request('/api/admin/dashboard', { token: ADMIN_TOKEN });
        expect(status).toBe(200);
        expect(body.user).toEqual({ email: 'Admin@Querencia.es', role: 'admin' });
    });
});

describe('GET /api/users', () => {
    test('devuelve solo correo, rol y estado, con valores por defecto', async () => {
        userRepository.getAll.mockResolvedValue([
            { _id: '1', email: 'admin@querencia.es', role: 'admin', status: 'activo', password: 'hash' },
            { _id: '2', email: 'nuevo@uclm.es' }
        ]);

        const { status, body } = await request('/api/users', { token: ADMIN_TOKEN });

        expect(status).toBe(200);
        expect(body).toEqual([
            { email: 'admin@querencia.es', role: 'admin', status: 'activo' },
            { email: 'nuevo@uclm.es', role: 'usuario', status: 'pendiente' }
        ]);
    });

    test('un oyente recibe 403 y no se consulta el repositorio', async () => {
        const { status } = await request('/api/users', { token: USER_TOKEN });

        expect(status).toBe(403);
        expect(userRepository.getAll).not.toHaveBeenCalled();
    });

    test('responde 500 con un mensaje genérico si falla la consulta', async () => {
        userRepository.getAll.mockRejectedValue(new Error('Mongo caído'));

        const { status, body } = await request('/api/users', { token: ADMIN_TOKEN });

        expect(status).toBe(500);
        expect(body.message).toBe('No se pudo obtener la lista de usuarios.');
    });
});

describe('DELETE /api/users/:email', () => {
    test('elimina la cuenta indicada', async () => {
        userRepository.delete.mockResolvedValue(true);

        const { status, body } = await request(`/api/users/${encodeURIComponent('ana@uclm.es')}`, {
            token: ADMIN_TOKEN,
            method: 'DELETE'
        });

        expect(status).toBe(200);
        expect(userRepository.delete).toHaveBeenCalledWith('ana@uclm.es');
        expect(body.message).toMatch(/ana@uclm\.es/);
    });

    test('cierra las sesiones abiertas de la cuenta eliminada', async () => {
        userRepository.delete.mockResolvedValue(true);

        await request('/api/users/ana%40uclm.es', { token: ADMIN_TOKEN, method: 'DELETE' });

        expect(revokeSessions).toHaveBeenCalledWith('ana@uclm.es');
    });

    test('borra sus avisos antes que la cuenta, que hace falta para encontrarlos', async () => {
        removeSubscriptions.mockImplementation(async () => { expect(userRepository.delete).not.toHaveBeenCalled(); });
        userRepository.delete.mockResolvedValue(true);

        expect((await request('/api/users/ana%40uclm.es', { token: ADMIN_TOKEN, method: 'DELETE' })).status).toBe(200);
        expect(removeSubscriptions).toHaveBeenCalledWith('ana@uclm.es');
        expect(userRepository.delete).toHaveBeenCalled();
    });

    test('cierra las sesiones antes de borrar la cuenta', async () => {
        const order = [];
        revokeSessions.mockImplementation(async () => { order.push('sesiones'); });
        userRepository.delete.mockImplementation(async () => { order.push('cuenta'); });

        await request('/api/users/ana%40uclm.es', { token: ADMIN_TOKEN, method: 'DELETE' });

        expect(order).toEqual(['sesiones', 'cuenta']);
    });

    test('no borra la cuenta si no se pueden cerrar sus sesiones', async () => {
        revokeSessions.mockRejectedValue(new Error('sin conexión'));

        const { status } = await request('/api/users/ana%40uclm.es', { token: ADMIN_TOKEN, method: 'DELETE' });

        expect(status).toBe(500);
        expect(userRepository.delete).not.toHaveBeenCalled();
    });

    test('responde 400 si el correo llega vacío', async () => {
        const { status, body } = await request('/api/users/%20', { token: ADMIN_TOKEN, method: 'DELETE' });

        expect(status).toBe(400);
        expect(body.message).toMatch(/correo/);
        expect(userRepository.delete).not.toHaveBeenCalled();
    });

    test('rechaza con 409 que el administrador borre su propia cuenta, sin distinguir mayúsculas', async () => {
        const { status, body } = await request(`/api/users/${encodeURIComponent('admin@querencia.es')}`, {
            token: ADMIN_TOKEN,
            method: 'DELETE'
        });

        expect(status).toBe(409);
        expect(body.message).toMatch(/propia cuenta/);
        expect(userRepository.delete).not.toHaveBeenCalled();
    });

    test('responde 404 si la cuenta no existe', async () => {
        userRepository.delete.mockRejectedValue(Object.assign(new Error('Usuario no encontrado'), { code: 'USER_NOT_FOUND' }));

        const { status, body } = await request('/api/users/nadie%40uclm.es', { token: ADMIN_TOKEN, method: 'DELETE' });

        expect(status).toBe(404);
        expect(body.message).toBe('Usuario no encontrado');
    });

    test('responde 500 sin exponer el error interno', async () => {
        userRepository.delete.mockRejectedValue(new Error('detalle interno'));

        const { status, body } = await request('/api/users/ana%40uclm.es', { token: ADMIN_TOKEN, method: 'DELETE' });

        expect(status).toBe(500);
        expect(body.message).toBe('No se pudo eliminar el usuario.');
    });

    test('un oyente no puede borrar cuentas', async () => {
        const { status } = await request('/api/users/admin%40querencia.es', { token: USER_TOKEN, method: 'DELETE' });

        expect(status).toBe(403);
        expect(userRepository.delete).not.toHaveBeenCalled();
    });
});

describe('toPublicUser', () => {
    test('no copia campos internos', () => {
        expect(toPublicUser({ email: 'a@b.es', role: 'admin', status: 'activo', password: 'x', verificationToken: 'y' }))
            .toEqual({ email: 'a@b.es', role: 'admin', status: 'activo' });
    });
});
