const express = require('express');
const { createCmsRouter } = require('./cmsRouter');
const isAdminMiddleware = require('./adminMiddleware');
const { VinylDuplicateError, VinylInUseError } = require('./catalogAdminService');
const { VeloDateOccupiedError } = require('./veloCalendarService');
const { VeloTrackHeardError, VeloTrackNotFoundError, VeloValidationError } = require('./veloService');
const { DebateNotFoundError, DebateValidationError } = require('./debateService');
const { ArchivoTimeoutError, ArchivoUpstreamError, ArchivoValidationError } = require('./archivoErrors');

const SESSIONS = {
    'Bearer admin': { email: 'direccion@querencia.es', role: 'admin' },
    'Bearer oyente': { email: 'ana@uclm.es', role: 'usuario' }
};
const NOW = new Date('2026-12-23T10:00:00.000Z');

// Todas las rutas del panel de contenidos. Si se añade una, tiene que entrar en esta lista.
const ROUTES = [
    ['GET', '/discos', 'catalogAdminService', 'listVinyls'],
    ['GET', '/discos/1', 'catalogAdminService', 'getVinyl'],
    ['POST', '/discos', 'catalogAdminService', 'createVinyl'],
    ['PUT', '/discos/1', 'catalogAdminService', 'updateVinyl'],
    ['DELETE', '/discos/1', 'catalogAdminService', 'deleteVinyl'],
    ['GET', '/itunes?termino=camaron', 'catalogAdminService', 'searchStore'],
    ['GET', '/velo/calendario', 'veloCalendarService', 'getMonth'],
    ['PUT', '/velo/calendario/2027-01-16', 'veloCalendarService', 'assignVinyl'],
    ['POST', '/velo/calendario/2027-01-16/mover', 'veloCalendarService', 'moveTrack'],
    ['DELETE', '/velo/calendario/2027-01-16', 'veloCalendarService', 'removeTrack'],
    ['GET', '/debates', 'debateService', 'listAllDebates'],
    ['POST', '/debates', 'debateService', 'createDebate'],
    ['PUT', '/debates/1', 'debateService', 'updateDebate'],
    ['DELETE', '/debates/1', 'debateService', 'deleteDebate']
];

let services;
let logger;
let router;
let server;

beforeEach(async () => {
    services = { catalogAdminService: {}, veloCalendarService: {}, debateService: {} };
    ROUTES.forEach(([, , service, method]) => { services[service][method] = jest.fn(); });
    logger = { error: jest.fn() };
    router = createCmsRouter({
        ...services,
        authMiddleware: (req, res, next) => {
            req.user = SESSIONS[req.headers.authorization];
            return req.user ? next() : res.status(401).json({ message: 'Acceso denegado: No hay token' });
        },
        adminMiddleware: isAdminMiddleware,
        now: () => NOW,
        logger
    });
    const app = express();
    app.use(express.json());
    app.use('/api/admin', router);
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
});

afterEach(() => new Promise((resolve) => { server.close(resolve); }));

const request = async (method, path, { session = 'Bearer admin', body } = {}) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/admin${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: session } : {}) },
        body: body && JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() };
};
const calls = () => ROUTES.map(([, , service, method]) => services[service][method].mock.calls.length);

describe('Autorización del panel de contenidos', () => {
    test('la lista de rutas de esta prueba está completa', () => {
        const registered = router.stack.filter(({ route }) => route)
            .flatMap(({ route }) => Object.keys(route.methods).map((method) => `${method.toUpperCase()} ${route.path}`));
        const tested = ROUTES.map(([method, path]) => `${method} ${path.replace(/\?.*/, '')
            .replace(/\/(1|2027-01-16)(?=\/|$)/, (_match, id) => (id === '1' ? '/:id' : '/:date'))}`);

        expect(tested.sort()).toEqual(registered.sort());
    });

    test.each(ROUTES)('%s %s responde 401 sin sesión y 403 a un oyente', async (method, path) => {
        const body = method === 'GET' ? undefined : {};

        expect((await request(method, path, { session: null, body })).status).toBe(401);
        expect((await request(method, path, { session: 'Bearer oyente', body })).status).toBe(403);
        expect(calls().every((count) => count === 0)).toBe(true);
    });
});

describe('Errores', () => {
    const occupied = new VeloDateOccupiedError({ title: 'Aire', artist: 'José Mercé', reflections: [{ text: 'privada' }] });

    test.each([
        ['GET', '/discos/1', 'catalogAdminService', 'getVinyl', new ArchivoValidationError('Mal'), 400, { code: 'INVALID_DATA' }],
        ['POST', '/discos', 'catalogAdminService', 'createVinyl', new VinylDuplicateError({ _id: 'd1', title: 'Aire', artist: 'José Mercé' }), 409, { code: 'VINYL_DUPLICATED', disco: { _id: 'd1' } }],
        ['DELETE', '/discos/1', 'catalogAdminService', 'deleteVinyl', new VinylInUseError({ velo: 2, diario: 0, muro: 1 }), 409, { code: 'VINYL_IN_USE', referencias: { velo: 2, diario: 0, muro: 1 } }],
        ['GET', '/itunes?termino=aire', 'catalogAdminService', 'searchStore', new ArchivoTimeoutError(), 504, { code: 'STORE_TIMEOUT' }],
        ['GET', '/itunes?termino=aire', 'catalogAdminService', 'searchStore', new ArchivoUpstreamError('iTunes respondió con estado 403'), 502, { code: 'STORE_ERROR' }],
        ['PUT', '/velo/calendario/2027-01-16', 'veloCalendarService', 'assignVinyl', occupied, 409, { code: 'DATE_OCCUPIED', pista: { title: 'Aire', artist: 'José Mercé' } }],
        ['DELETE', '/velo/calendario/2027-01-16', 'veloCalendarService', 'removeTrack', new VeloTrackHeardError(), 409, { code: 'TRACK_HEARD' }],
        ['DELETE', '/velo/calendario/2027-01-16', 'veloCalendarService', 'removeTrack', new VeloTrackNotFoundError(), 404, { code: 'NOT_FOUND' }],
        ['GET', '/velo/calendario', 'veloCalendarService', 'getMonth', new VeloValidationError('Mes'), 400, { code: 'INVALID_DATA' }],
        ['PUT', '/debates/1', 'debateService', 'updateDebate', new DebateNotFoundError(), 404, { code: 'NOT_FOUND' }],
        ['POST', '/debates', 'debateService', 'createDebate', new DebateValidationError('Fecha'), 400, { code: 'INVALID_DATA' }]
    ])('%s %s traduce el error de %s.%s', async (method, path, service, action, error, status, expected) => {
        services[service][action].mockRejectedValue(error);

        const response = await request(method, path, { body: method === 'GET' ? undefined : {} });

        expect(response.status).toBe(status);
        expect(response.body).toMatchObject({ ...expected, message: error.message });
        expect(JSON.stringify(response.body)).not.toContain('privada');
    });

    test('un fallo inesperado se registra y no se detalla al cliente', async () => {
        services.catalogAdminService.listVinyls.mockRejectedValue(new Error('mongodb://usuario:clave@host'));

        expect(await request('GET', '/discos')).toEqual({ status: 500, body: { message: 'No se pudo obtener el catálogo' } });
        expect(logger.error).toHaveBeenCalledTimes(1);
    });
});

describe('Parámetros y respuestas', () => {
    test('el catálogo pasa la búsqueda y el filtro de fichas por completar', async () => {
        services.catalogAdminService.listVinyls.mockResolvedValue({ total: 151, incomplete: 2, genres: ['Flamenco'], vinyls: [{ _id: 'd1' }] });

        expect((await request('GET', '/discos?buscar=marca&revision=1')).body)
            .toEqual({ total: 151, porCompletar: 2, generos: ['Flamenco'], discos: [{ _id: 'd1' }] });
        expect(services.catalogAdminService.listVinyls).toHaveBeenCalledWith({ search: 'marca', onlyIncomplete: true });
    });

    test('borrar un disco en uso solo se confirma con confirmar=1', async () => {
        services.catalogAdminService.deleteVinyl.mockResolvedValue({ vinyl: {}, references: {} });

        await request('DELETE', '/discos/1?confirmar=0');
        await request('DELETE', '/discos/1?confirmar=1');

        expect(services.catalogAdminService.deleteVinyl.mock.calls)
            .toEqual([['1', { acceptReferences: false }], ['1', { acceptReferences: true }]]);
    });

    test('el calendario da el número de reflexiones, pero no su texto ni quién las escribió', async () => {
        const track = { _id: 't1', releaseDate: new Date('2026-12-23'), title: 'Aire', artist: 'José Mercé', audioUrl: 'https://youtu.be/x', reflections: [{ userId: 'u1', text: 'privada' }] };
        services.veloCalendarService.getMonth.mockResolvedValue({
            month: '2026-12', today: '2026-12-23', coverage: { isLow: true },
            days: [{ date: '2026-12-23', status: 'today', track }, { date: '2026-12-24', status: 'future', track: null }]
        });

        const { body } = await request('GET', '/velo/calendario?mes=2026-12');

        expect(services.veloCalendarService.getMonth).toHaveBeenCalledWith({ month: '2026-12' });
        expect(body).toMatchObject({ today: '2026-12-23', coverage: { isLow: true }, days: [{ track: { title: 'Aire', reflectionCount: 1 } }, { track: null }] });
        expect(JSON.stringify(body)).not.toMatch(/privada|u1/);
    });

    test('un debate se crea con la cuenta de la sesión y la respuesta lleva el alias, no el correo', async () => {
        services.debateService.createDebate.mockImplementation(async (data) => ({
            _id: 'x1', ...data, authorId: 'id-1', createdAt: NOW, publishedAt: new Date('2026-12-24T18:00:00Z')
        }));

        const { status, body } = await request('POST', '/debates', {
            body: { title: 'Título', content: 'Texto', status: 'publicado', publishedAt: '2026-12-24T18:00:00Z', email: 'otra@querencia.es' }
        });

        expect(services.debateService.createDebate).toHaveBeenCalledWith(expect.objectContaining({ email: 'direccion@querencia.es' }));
        expect([status, body.state, body.authorName, body.publishedAt]).toEqual([201, 'programado', 'direccion', '2026-12-24T18:00:00.000Z']);
        expect(JSON.stringify(body)).not.toContain('@');
    });

    test('borrar un debate devuelve su identificador, y uno que no existe da 404', async () => {
        services.debateService.deleteDebate.mockResolvedValueOnce({ _id: '1' }).mockRejectedValueOnce(new DebateNotFoundError());

        expect(await request('DELETE', '/debates/1')).toEqual({ status: 200, body: { deleted: true, _id: '1' } });
        expect((await request('DELETE', '/debates/1')).status).toBe(404);
        expect(services.debateService.deleteDebate).toHaveBeenCalledWith({ id: '1' });
    });

    test('sin estado, el panel no publica por descuido', async () => {
        services.debateService.createDebate.mockResolvedValue({ createdAt: NOW });

        await request('POST', '/debates', { body: { title: 'Título', content: 'Texto' } });
        // `null` llega al servicio, que lo rechaza; `undefined` lo publicaría, como hace la carga por script.
        expect(services.debateService.createDebate.mock.calls[0][0].status).toBeNull();
    });

    test('la lista de debates tampoco lleva correos', async () => {
        services.debateService.listAllDebates.mockResolvedValue([
            { _id: '1', title: 'A', content: 'a', state: 'borrador', createdAt: NOW, authorId: { email: 'direccion@querencia.es' } },
            { _id: '2', title: 'B', content: 'b', state: 'publicado', createdAt: NOW, isAnonymous: true, authorId: { email: 'direccion@querencia.es' } }
        ]);

        const { body } = await request('GET', '/debates');

        expect(body.map(({ state, authorName, publishedAt }) => [state, authorName, publishedAt]))
            .toEqual([['borrador', 'direccion', null], ['publicado', null, null]]);
        expect(JSON.stringify(body)).not.toContain('@');
    });
});
