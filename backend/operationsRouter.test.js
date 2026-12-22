const express = require('express');
const { createOperationsRouter } = require('./operationsRouter');
const isAdminMiddleware = require('./adminMiddleware');
const { LinkAuditRunningError } = require('./linkAuditService');
const { OperationsValidationError } = require('./operationsService');

const SESSIONS = {
    'Bearer admin': { email: 'direccion@querencia.es', role: 'admin' },
    'Bearer oyente': { email: 'ana@uclm.es', role: 'usuario' }
};
// Todas las rutas de salud. Si se añade una, tiene que entrar en esta lista.
const ROUTES = [['GET', '/'], ['POST', '/sesiones/cerrar'], ['GET', '/enlaces'], ['POST', '/enlaces/revisar']];
const AUDIT = {
    running: false,
    report: { failures: 1, issues: [{ vinylId: 'd1', title: 'La Marca', reason: 'video_no_existe', detail: null }, { vinylId: 'd2', reason: 'otro' }] }
};

let operationsService;
let linkAuditService;
let logger;
let router;
let server;

beforeEach(async () => {
    operationsService = { getHealth: jest.fn(async () => ({ sessions: null })), closeSessions: jest.fn(async () => 2) };
    linkAuditService = { getLast: jest.fn(async () => AUDIT), run: jest.fn(async () => AUDIT) };
    logger = { error: jest.fn() };
    router = createOperationsRouter({
        operationsService,
        linkAuditService,
        authMiddleware: (req, res, next) => {
            req.user = SESSIONS[req.headers.authorization];
            return req.user ? next() : res.status(401).json({ message: 'Acceso denegado: No hay token' });
        },
        adminMiddleware: isAdminMiddleware,
        logger
    });
    const app = express();
    app.use(express.json());
    app.use('/api/admin/salud', router);
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
});

afterEach(() => new Promise((resolve) => { server.close(resolve); }));

const request = async (method, path, { session = 'Bearer admin', body } = {}) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/admin/salud${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: session } : {}) },
        body: body && JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() };
};

describe('Autorización', () => {
    test('la lista de rutas de esta prueba está completa', () => {
        const registered = router.stack.filter(({ route }) => route)
            .flatMap(({ route }) => Object.keys(route.methods).map((method) => `${method.toUpperCase()} ${route.path}`));
        expect(registered.sort()).toEqual(ROUTES.map((route) => route.join(' ')).sort());
    });

    test.each(ROUTES)('%s %s responde 401 sin sesión y 403 a un oyente', async (method, path) => {
        expect((await request(method, path, { session: null })).status).toBe(401);
        expect((await request(method, path, { session: 'Bearer oyente' })).status).toBe(403);
        [...Object.values(operationsService), ...Object.values(linkAuditService)].forEach((call) => expect(call).not.toHaveBeenCalled());
    });

    test('no se crea sin los middlewares', () => {
        expect(() => createOperationsRouter({ operationsService, linkAuditService })).toThrow(/authMiddleware/);
        expect(() => createOperationsRouter({})).toThrow(/operationsService/);
    });
});

test('cierra sesiones con la cuenta y el token de quien lo pide', async () => {
    expect(await request('POST', '/sesiones/cerrar', { body: { alcance: 'cuenta', email: 'ana@uclm.es' } })).toEqual({ status: 200, body: { cerradas: 2 } });
    expect(operationsService.closeSessions).toHaveBeenCalledWith({
        scope: 'cuenta', email: 'ana@uclm.es', currentToken: 'admin', currentEmail: 'direccion@querencia.es'
    });
});

test('explica cada incidencia, también si el motivo no se conoce', async () => {
    const { body } = await request('GET', '/enlaces');
    expect(body.report.issues.map(({ message }) => message)).toEqual(['El vídeo no existe o se ha borrado', 'Conviene revisarlo']);
});

test('sin ninguna revisión, el informe es null', async () => {
    linkAuditService.getLast.mockResolvedValue({ running: false, report: null });
    expect((await request('GET', '/enlaces')).body).toEqual({ running: false, report: null });
});

describe('Errores', () => {
    test.each([
        [new OperationsValidationError('Indica qué sesiones quieres cerrar'), 400, 'INVALID_DATA'],
        [new LinkAuditRunningError(), 409, 'AUDIT_RUNNING']
    ])('%s', async (error, status, code) => {
        linkAuditService.run.mockRejectedValue(error);
        const response = await request('POST', '/enlaces/revisar');
        expect([response.status, response.body.code, response.body.message]).toEqual([status, code, error.message]);
    });

    test('un error inesperado responde 500 sin detalles', async () => {
        operationsService.getHealth.mockRejectedValue(new Error('mongodb://usuario:clave@servidor'));
        expect(await request('GET', '/')).toEqual({ status: 500, body: { message: 'No se pudo obtener el estado de la aplicación' } });
        expect(logger.error).toHaveBeenCalled();
    });
});
