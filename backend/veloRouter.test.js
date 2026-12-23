const express = require('express');
const { createVeloRouter } = require('./veloRouter');
const isAdminMiddleware = require('./adminMiddleware');
const {
    createVeloService,
    VeloValidationError,
    VeloTrackNotFoundError,
    VeloAlreadyReflectedError,
    VeloTrackChangedError,
    VeloTrackHeardError,
    VeloDuplicateDateError
} = require('./veloService');

const ADMIN_TOKEN = 'Bearer admin-token';
const USER_TOKEN = 'Bearer user-token';

const authMiddleware = (req, res, next) => {
    if (req.headers.authorization === ADMIN_TOKEN) {
        req.user = { email: 'admin@querencia.es', role: 'admin' };
        return next();
    }
    if (req.headers.authorization === USER_TOKEN) {
        req.user = { email: 'ana@uclm.es', role: 'usuario' };
        return next();
    }
    return res.status(401).json({ authenticated: false, message: 'Acceso denegado: No hay token' });
};

const startServer = (veloService) => new Promise((resolve) => {
    const app = express();
    app.use(express.json());
    app.use('/api/velo', createVeloRouter({
        veloService,
        authMiddleware,
        adminMiddleware: isAdminMiddleware
    }));
    const server = app.listen(0, () => resolve(server));
});

const stopServer = (server) => new Promise((resolve) => server.close(resolve));

let server;

afterEach(async () => {
    if (server) {
        await stopServer(server);
        server = null;
    }
});

const request = async (path, options = {}) => {
    const { port } = server.address();
    const response = await fetch(`http://127.0.0.1:${port}${path}`, options);
    const body = await response.json();
    return { status: response.status, body };
};

const jsonHeaders = (token) => ({
    'Content-Type': 'application/json',
    ...(token ? { Authorization: token } : {})
});

const createService = (overrides = {}) => ({
    getToday: jest.fn(),
    getLastListening: jest.fn(),
    reflect: jest.fn(),
    createTrack: jest.fn(),
    listTracks: jest.fn(),
    updateTrack: jest.fn(),
    reorderTracks: jest.fn(),
    ...overrides
});

const createTrack = (overrides = {}) => ({
    _id: 'pista-1',
    releaseDate: new Date('2026-11-05T00:00:00.000Z'),
    audioUrl: 'https://example.com/pista.mp3',
    title: 'Una soleá sin nombre',
    artist: 'La Niña de los Peines',
    coverUrl: 'https://example.com/portada.jpg',
    reflections: [
        { _id: 'reflexion-1', userId: 'usuario-1', text: 'Lo que despertó el cante' },
        { _id: 'reflexion-2', userId: 'usuario-2', text: 'Una voz sin nombre' }
    ],
    ...overrides
});

describe('Rutas del Velo', () => {
    test('GET /today exige autenticación', async () => {
        const getToday = jest.fn();
        server = await startServer(createService({ getToday }));

        const { status } = await request('/api/velo/today');

        expect(status).toBe(401);
        expect(getToday).not.toHaveBeenCalled();
    });

    test('GET /today devuelve solo el id y el audio cuando el velo sigue cerrado', async () => {
        const getToday = jest.fn().mockResolvedValue({
            track: createTrack(),
            hasReflected: false,
            viewerId: 'usuario-1'
        });
        server = await startServer(createService({ getToday }));

        const { status, body } = await request('/api/velo/today', {
            headers: jsonHeaders(USER_TOKEN)
        });

        expect(status).toBe(200);
        expect(body).toEqual({ _id: 'pista-1', audioUrl: 'https://example.com/pista.mp3' });
        expect(getToday).toHaveBeenCalledWith({ email: 'ana@uclm.es' });
    });

    test('GET /today revela metadatos y reflexiones cuando el usuario ya participó', async () => {
        const getToday = jest.fn().mockResolvedValue({
            track: createTrack(),
            hasReflected: true,
            viewerId: 'usuario-1'
        });
        server = await startServer(createService({ getToday }));

        const { status, body } = await request('/api/velo/today', {
            headers: jsonHeaders(USER_TOKEN)
        });

        expect(status).toBe(200);
        expect(body).toMatchObject({
            _id: 'pista-1',
            title: 'Una soleá sin nombre',
            artist: 'La Niña de los Peines',
            coverUrl: 'https://example.com/portada.jpg',
            participated: true,
            reflectionCount: 2
        });
        expect(body.reflections[0]).toEqual({
            _id: 'reflexion-1',
            userId: 'usuario-1',
            text: 'Lo que despertó el cante',
            isMine: true
        });
        expect(body.reflections[1].isMine).toBe(false);
    });

    test('GET /today responde en reposo y revela la última pieza a quien la escuchó', async () => {
        const getToday = jest.fn().mockRejectedValue(new VeloTrackNotFoundError());
        const getLastListening = jest.fn().mockResolvedValue({
            track: createTrack({
                vinylId: {
                    _id: 'vinilo-1',
                    title: 'Cantes antiguos',
                    artist: 'La Niña de los Peines',
                    youtubeVideoId: 'abc123DEF45'
                }
            }),
            participated: true,
            viewerId: 'usuario-1'
        });
        server = await startServer(createService({ getToday, getLastListening }));

        const { status, body } = await request('/api/velo/today', {
            headers: jsonHeaders(USER_TOKEN)
        });

        expect(status).toBe(200);
        expect(getLastListening).toHaveBeenCalledWith({ email: 'ana@uclm.es' });
        expect(body.resting).toBe(true);
        expect(body.lastListening).toMatchObject({
            releaseDate: '2026-11-05T00:00:00.000Z',
            participated: true,
            title: 'Una soleá sin nombre',
            artist: 'La Niña de los Peines',
            coverUrl: 'https://example.com/portada.jpg',
            vinylId: 'vinilo-1'
        });
        expect(body.lastListening.vinyl.playable).toBe(true);
        expect(body.lastListening).not.toHaveProperty('audioUrl');
        expect(body.lastListening).not.toHaveProperty('reflections');
    });

    test('GET /today en reposo mantiene velada la última pieza si no se escuchó', async () => {
        const getToday = jest.fn().mockRejectedValue(new VeloTrackNotFoundError());
        const getLastListening = jest.fn().mockResolvedValue({
            track: createTrack(),
            participated: false,
            viewerId: 'usuario-3'
        });
        server = await startServer(createService({ getToday, getLastListening }));

        const { status, body } = await request('/api/velo/today', {
            headers: jsonHeaders(USER_TOKEN)
        });

        expect(status).toBe(200);
        expect(body).toEqual({
            resting: true,
            lastListening: { releaseDate: '2026-11-05T00:00:00.000Z', participated: false }
        });
    });

    test('GET /today en reposo no falla si no hay historial o no se puede consultar', async () => {
        const getToday = jest.fn().mockRejectedValue(new VeloTrackNotFoundError());
        const getLastListening = jest.fn()
            .mockResolvedValueOnce({ track: null, participated: false, viewerId: 'usuario-1' })
            .mockRejectedValueOnce(new Error('sin conexión'));
        server = await startServer(createService({ getToday, getLastListening }));

        const empty = await request('/api/velo/today', { headers: jsonHeaders(USER_TOKEN) });
        const failed = await request('/api/velo/today', { headers: jsonHeaders(USER_TOKEN) });

        expect(empty.status).toBe(200);
        expect(empty.body).toEqual({ resting: true, lastListening: null });
        expect(failed.status).toBe(200);
        expect(failed.body).toEqual({ resting: true, lastListening: null });
    });

    test('POST /today/reflect guarda el texto y devuelve la revelación completa', async () => {
        const reflect = jest.fn().mockResolvedValue({
            track: createTrack(),
            viewerId: 'usuario-1'
        });
        server = await startServer(createService({ reflect }));

        const { status, body } = await request('/api/velo/today/reflect', {
            method: 'POST',
            headers: jsonHeaders(USER_TOKEN),
            body: JSON.stringify({ text: 'Lo que despertó el cante' })
        });

        expect(status).toBe(200);
        expect(reflect).toHaveBeenCalledWith({
            email: 'ana@uclm.es',
            text: 'Lo que despertó el cante'
        });
        expect(body.participated).toBe(true);
        expect(body.title).toBe('Una soleá sin nombre');
        expect(body.reflections).toHaveLength(2);
    });

    test('POST /today/reflect devuelve 400 si la reflexión no es válida', async () => {
        const reflect = jest.fn().mockRejectedValue(new VeloValidationError('La reflexión no puede estar vacía'));
        server = await startServer(createService({ reflect }));

        const { status, body } = await request('/api/velo/today/reflect', {
            method: 'POST',
            headers: jsonHeaders(USER_TOKEN),
            body: JSON.stringify({ text: '   ' })
        });

        expect(status).toBe(400);
        expect(body).toEqual({ message: 'La reflexión no puede estar vacía' });
    });

    test('POST /today/reflect pasa la pista escuchada y responde 409 TRACK_CHANGED si ya no es la de hoy', async () => {
        const reflect = jest.fn().mockRejectedValue(new VeloTrackChangedError());
        server = await startServer(createService({ reflect }));

        const { status, body } = await request('/api/velo/today/reflect', {
            method: 'POST',
            headers: jsonHeaders(USER_TOKEN),
            body: JSON.stringify({ text: 'Escrita antes de medianoche', trackId: 'pista-1' })
        });

        expect(reflect).toHaveBeenCalledWith({
            email: 'ana@uclm.es',
            text: 'Escrita antes de medianoche',
            trackId: 'pista-1'
        });
        expect(status).toBe(409);
        expect(body.code).toBe('TRACK_CHANGED');
        expect(body.message).toMatch(/nuevo día/);
    });

    test('una reflexión abierta antes de medianoche no se guarda en la pista del día siguiente (#60)', async () => {
        const tracks = {
            '2026-11-05': createTrack({ _id: 'pista-1', reflections: [] }),
            '2026-11-06': createTrack({ _id: 'pista-2', reflections: [] })
        };
        const addReflection = jest.fn();
        let now = new Date('2026-11-05T22:59:00.000Z'); // 23:59 en Madrid
        server = await startServer(createVeloService({
            veloRepository: {
                findByReleaseDate: async (date) => tracks[date.toISOString().slice(0, 10)],
                addReflection
            },
            userRepository: { findByEmail: async () => ({ _id: 'usuario-1' }) },
            now: () => now
        }));

        const today = await request('/api/velo/today', { headers: jsonHeaders(USER_TOKEN) });
        now = new Date('2026-11-05T23:01:00.000Z'); // 00:01 en Madrid
        const { status, body } = await request('/api/velo/today/reflect', {
            method: 'POST',
            headers: jsonHeaders(USER_TOKEN),
            body: JSON.stringify({ text: 'Escrita antes de medianoche', trackId: today.body._id })
        });

        expect(status).toBe(409);
        expect(body.code).toBe('TRACK_CHANGED');
        expect(addReflection).not.toHaveBeenCalled();
    });

    test('POST /today/reflect devuelve 409 si el usuario ya había participado', async () => {
        const reflect = jest.fn().mockRejectedValue(new VeloAlreadyReflectedError());
        server = await startServer(createService({ reflect }));

        const { status } = await request('/api/velo/today/reflect', {
            method: 'POST',
            headers: jsonHeaders(USER_TOKEN),
            body: JSON.stringify({ text: 'Otra reflexión' })
        });

        expect(status).toBe(409);
    });

    test('POST /tracks exige administrador y crea la pista', async () => {
        const createdTrack = createTrack({ status: undefined });
        const createTrackMock = jest.fn().mockResolvedValue({ track: createdTrack, status: 'future' });
        server = await startServer(createService({ createTrack: createTrackMock }));

        const denied = await request('/api/velo/tracks', {
            method: 'POST',
            headers: jsonHeaders(USER_TOKEN),
            body: JSON.stringify({})
        });
        expect(denied.status).toBe(403);
        expect(createTrackMock).not.toHaveBeenCalled();

        const { status, body } = await request('/api/velo/tracks', {
            method: 'POST',
            headers: jsonHeaders(ADMIN_TOKEN),
            body: JSON.stringify({
                releaseDate: '2026-11-06',
                audioUrl: 'https://example.com/pista.mp3',
                title: 'Una soleá sin nombre',
                artist: 'La Niña de los Peines',
                coverUrl: 'https://example.com/portada.jpg'
            })
        });

        expect(status).toBe(201);
        expect(createTrackMock).toHaveBeenCalledWith({
            releaseDate: '2026-11-06',
            audioUrl: 'https://example.com/pista.mp3',
            title: 'Una soleá sin nombre',
            artist: 'La Niña de los Peines',
            coverUrl: 'https://example.com/portada.jpg'
        });
        expect(body).toMatchObject({
            _id: 'pista-1',
            status: 'future',
            reflectionCount: 2
        });
    });

    test('POST /tracks devuelve 409 si la fecha ya está ocupada', async () => {
        const createTrack = jest.fn().mockRejectedValue(new VeloDuplicateDateError());
        server = await startServer(createService({ createTrack }));

        const { status } = await request('/api/velo/tracks', {
            method: 'POST',
            headers: jsonHeaders(ADMIN_TOKEN),
            body: JSON.stringify({})
        });

        expect(status).toBe(409);
    });

    test('GET /tracks lista la cola solo para administradores', async () => {
        const listTracks = jest.fn().mockResolvedValue([
            createTrack({ status: 'today' }),
            createTrack({ _id: 'pista-2', status: 'future' })
        ]);
        server = await startServer(createService({ listTracks }));

        const denied = await request('/api/velo/tracks', {
            headers: jsonHeaders(USER_TOKEN)
        });
        expect(denied.status).toBe(403);

        const { status, body } = await request('/api/velo/tracks', {
            headers: jsonHeaders(ADMIN_TOKEN)
        });

        expect(status).toBe(200);
        expect(body).toHaveLength(2);
        expect(body[0]).toMatchObject({ _id: 'pista-1', status: 'today', reflectionCount: 2 });
        expect(body[1]).toMatchObject({ _id: 'pista-2', status: 'future' });
    });

    test('PATCH /tracks/order reordena la cola solo para administradores', async () => {
        const reorderTracks = jest.fn().mockResolvedValue([
            createTrack({
                _id: 'pista-2',
                releaseDate: new Date('2026-11-06T00:00:00.000Z'),
                status: 'future'
            }),
            createTrack({
                _id: 'pista-3',
                releaseDate: new Date('2026-11-07T00:00:00.000Z'),
                status: 'future'
            })
        ]);
        server = await startServer(createService({ reorderTracks }));

        const denied = await request('/api/velo/tracks/order', {
            method: 'PATCH',
            headers: jsonHeaders(USER_TOKEN),
            body: JSON.stringify({ trackIds: ['pista-3', 'pista-2'] })
        });
        expect(denied.status).toBe(403);
        expect(reorderTracks).not.toHaveBeenCalled();

        const { status, body } = await request('/api/velo/tracks/order', {
            method: 'PATCH',
            headers: jsonHeaders(ADMIN_TOKEN),
            body: JSON.stringify({ trackIds: ['pista-3', 'pista-2'] })
        });

        expect(status).toBe(200);
        expect(reorderTracks).toHaveBeenCalledWith({ trackIds: ['pista-3', 'pista-2'] });
        expect(body).toHaveLength(2);
        expect(body[0]).toMatchObject({ _id: 'pista-2', status: 'future' });
        expect(body[1]).toMatchObject({ _id: 'pista-3', status: 'future' });
    });

    test('PATCH /tracks/order devuelve 400 si el orden no es válido', async () => {
        const reorderTracks = jest.fn().mockRejectedValue(
            new VeloValidationError('El orden de las pistas es obligatorio')
        );
        server = await startServer(createService({ reorderTracks }));

        const { status, body } = await request('/api/velo/tracks/order', {
            method: 'PATCH',
            headers: jsonHeaders(ADMIN_TOKEN),
            body: JSON.stringify({})
        });

        expect(status).toBe(400);
        expect(body).toEqual({ message: 'El orden de las pistas es obligatorio' });
    });

    test('PUT /tracks/:id actualiza una pista existente', async () => {
        const updatedTrack = createTrack({ title: 'Título corregido', reflections: [] });
        const updateTrack = jest.fn().mockResolvedValue({ track: updatedTrack, status: 'today' });
        server = await startServer(createService({ updateTrack }));

        const { status, body } = await request('/api/velo/tracks/pista-1', {
            method: 'PUT',
            headers: jsonHeaders(ADMIN_TOKEN),
            body: JSON.stringify({ title: 'Título corregido' })
        });

        expect(status).toBe(200);
        expect(updateTrack).toHaveBeenCalledWith({
            id: 'pista-1',
            releaseDate: undefined,
            audioUrl: undefined,
            title: 'Título corregido',
            artist: undefined,
            coverUrl: undefined
        });
        expect(body).toMatchObject({ _id: 'pista-1', title: 'Título corregido', status: 'today' });
    });

    test('PUT /tracks/:id devuelve 404 si la pista no existe', async () => {
        const updateTrack = jest.fn().mockRejectedValue(new VeloTrackNotFoundError('La pista no existe'));
        server = await startServer(createService({ updateTrack }));

        const { status, body } = await request('/api/velo/tracks/pista-1', {
            method: 'PUT',
            headers: jsonHeaders(ADMIN_TOKEN),
            body: JSON.stringify({ title: 'Nuevo' })
        });

        expect(status).toBe(404);
        expect(body).toEqual({ message: 'La pista no existe' });
    });

    test.each([
        ['PUT', '/api/velo/tracks/pista-1', 'updateTrack', { title: 'Otra' }],
        ['PATCH', '/api/velo/tracks/order', 'reorderTracks', { trackIds: ['pista-1'] }]
    ])('%s %s responde 409 TRACK_HEARD si la pista ya tiene reflexiones, como el calendario', async (method, path, action, data) => {
        server = await startServer(createService({ [action]: jest.fn().mockRejectedValue(new VeloTrackHeardError()) }));

        const { status, body } = await request(path, { method, headers: jsonHeaders(ADMIN_TOKEN), body: JSON.stringify(data) });

        expect(status).toBe(409);
        expect(body).toEqual({
            message: 'Esa pista ya tiene reflexiones y no se puede mover, cambiar ni quitar',
            code: 'TRACK_HEARD'
        });
    });

    test('los endpoints administrativos exigen autenticación', async () => {
        server = await startServer(createService());

        expect((await request('/api/velo/tracks')).status).toBe(401);
        expect((await request('/api/velo/tracks', {
            method: 'POST',
            headers: jsonHeaders(),
            body: JSON.stringify({})
        })).status).toBe(401);
        expect((await request('/api/velo/tracks/pista-1', {
            method: 'PUT',
            headers: jsonHeaders(),
            body: JSON.stringify({})
        })).status).toBe(401);
        expect((await request('/api/velo/tracks/order', {
            method: 'PATCH',
            headers: jsonHeaders(),
            body: JSON.stringify({ trackIds: [] })
        })).status).toBe(401);
    });
});
