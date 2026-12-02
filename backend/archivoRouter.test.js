const express = require('express');
const { createArchivoRouter, CONFIGURATION_FAILURE_MESSAGE } = require('./archivoRouter');
const {
    ArchivoValidationError,
    ArchivoNotFoundError,
    ArchivoUpstreamError,
    ArchivoTimeoutError,
    ArchivoConfigurationError
} = require('./archivoService');

const USER_TOKEN = 'Bearer user-token';

const authMiddleware = (req, res, next) => {
    if (req.headers.authorization === USER_TOKEN) {
        req.user = { email: 'ana@uclm.es', role: 'usuario' };
        return next();
    }

    return res.status(401).json({
        authenticated: false,
        message: 'Acceso denegado: No hay token'
    });
};

const startServer = (archivoService, logger = { error: jest.fn() }) => new Promise((resolve) => {
    const app = express();
    app.use(express.json());
    app.use('/api/archivo', createArchivoRouter({
        archivoService,
        authMiddleware,
        logger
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
    getCatalog: jest.fn().mockResolvedValue({
        total: 0,
        generos: [],
        discos: []
    }),
    getVinylById: jest.fn(),
    searchVinyl: jest.fn(),
    ...overrides
});

const createVinyl = (overrides = {}) => ({
    _id: '507f1f77bcf86cd799439011',
    title: 'La leyenda del tiempo',
    artist: 'Camarón de la Isla',
    album: 'La leyenda del tiempo',
    coverUrl: 'https://example.com/cover.jpg',
    genre: 'Flamenco',
    youtubeVideoId: 'abc123DEF45',
    playable: true,
    catalogKey: 'camaron-de-la-isla::la-leyenda-del-tiempo',
    lastFmInfo: {
        tags: ['flamenco'],
        summary: 'Una escucha fundamental'
    },
    ...overrides
});

describe('Rutas de El Archivo', () => {
    test('los tres endpoints exigen autenticación', async () => {
        const service = createService();
        server = await startServer(service);

        expect((await request('/api/archivo/discos')).status).toBe(401);
        expect((await request('/api/archivo/disco/507f1f77bcf86cd799439011')).status).toBe(401);
        expect((await request('/api/archivo/buscar', {
            method: 'POST',
            headers: jsonHeaders(),
            body: JSON.stringify({ query: 'La leyenda del tiempo' })
        })).status).toBe(401);

        expect(service.getCatalog).not.toHaveBeenCalled();
        expect(service.getVinylById).not.toHaveBeenCalled();
        expect(service.searchVinyl).not.toHaveBeenCalled();
    });

    test('GET /discos devuelve el catálogo plano y traduce los filtros', async () => {
        const catalog = {
            total: 1,
            generos: [{ etiqueta: 'Flamenco', total: 1 }],
            discos: [{ ...createVinyl(), year: 1979 }]
        };
        const getCatalog = jest.fn().mockResolvedValue(catalog);
        server = await startServer(createService({ getCatalog }));

        const { status, body } = await request(
            '/api/archivo/discos?genero=Flamenco&artista=Camar%C3%B3n%20de%20la%20Isla',
            { headers: jsonHeaders(USER_TOKEN) }
        );

        expect(status).toBe(200);
        expect(body).toEqual(catalog);
        expect(getCatalog).toHaveBeenCalledWith({
            genre: 'Flamenco',
            artist: 'Camarón de la Isla'
        });
    });

    test('GET /discos traduce una validación fallida a 400 y un fallo inesperado a 500', async () => {
        const getCatalog = jest.fn()
            .mockRejectedValueOnce(new ArchivoValidationError('El género no puede superar los 80 caracteres'))
            .mockRejectedValueOnce(new Error('Mongo caído'));
        server = await startServer(createService({ getCatalog }));

        const invalid = await request('/api/archivo/discos?genero=x', { headers: jsonHeaders(USER_TOKEN) });
        expect(invalid.status).toBe(400);
        expect(invalid.body.message).toBe('El género no puede superar los 80 caracteres');

        const broken = await request('/api/archivo/discos', { headers: jsonHeaders(USER_TOKEN) });
        expect(broken.status).toBe(500);
        expect(broken.body.message).toBe('No se pudo obtener el catálogo del archivo');
    });

    test('la ruta antigua de cajones ya no existe', async () => {
        server = await startServer(createService());

        const { port } = server.address();
        const response = await fetch(`http://127.0.0.1:${port}/api/archivo/cajones`, {
            headers: jsonHeaders(USER_TOKEN)
        });
        expect(response.status).toBe(404);
    });

    test('GET /disco/:id devuelve el detalle completo', async () => {
        const vinyl = createVinyl();
        const getVinylById = jest.fn().mockResolvedValue(vinyl);
        server = await startServer(createService({ getVinylById }));

        const { status, body } = await request('/api/archivo/disco/507f1f77bcf86cd799439011', {
            headers: jsonHeaders(USER_TOKEN)
        });

        expect(status).toBe(200);
        expect(body).toMatchObject({
            _id: '507f1f77bcf86cd799439011',
            title: 'La leyenda del tiempo',
            youtubeVideoId: 'abc123DEF45',
            playable: true
        });
        expect(getVinylById).toHaveBeenCalledWith('507f1f77bcf86cd799439011');
    });

    test('POST /buscar responde 201 cuando crea un disco nuevo', async () => {
        const searchVinyl = jest.fn().mockResolvedValue({
            vinyl: createVinyl(),
            cached: false,
            created: true,
            stale: false
        });
        server = await startServer(createService({ searchVinyl }));

        const { status, body } = await request('/api/archivo/buscar', {
            method: 'POST',
            headers: jsonHeaders(USER_TOKEN),
            body: JSON.stringify({
                artist: 'Camarón de la Isla',
                title: 'La leyenda del tiempo'
            })
        });

        expect(status).toBe(201);
        expect(body).toMatchObject({
            cached: false,
            created: true,
            stale: false,
            disco: {
                title: 'La leyenda del tiempo',
                playable: true
            }
        });
        expect(searchVinyl).toHaveBeenCalledWith({
            query: undefined,
            artist: 'Camarón de la Isla',
            title: 'La leyenda del tiempo'
        });
    });

    test('POST /buscar responde 200 cuando reutiliza la caché', async () => {
        const searchVinyl = jest.fn().mockResolvedValue({
            vinyl: createVinyl(),
            cached: true,
            created: false,
            stale: false
        });
        server = await startServer(createService({ searchVinyl }));

        const { status, body } = await request('/api/archivo/buscar', {
            method: 'POST',
            headers: jsonHeaders(USER_TOKEN),
            body: JSON.stringify({ query: 'La leyenda del tiempo' })
        });

        expect(status).toBe(200);
        expect(body.cached).toBe(true);
        expect(body.created).toBe(false);
    });

    test('traduce los errores de dominio a códigos HTTP', async () => {
        const getVinylById = jest.fn()
            .mockRejectedValueOnce(new ArchivoValidationError('El identificador del disco no es válido'))
            .mockRejectedValueOnce(new ArchivoNotFoundError('El disco no existe en el archivo'));
        server = await startServer(createService({ getVinylById }));

        const invalid = await request('/api/archivo/disco/no-valido', {
            headers: jsonHeaders(USER_TOKEN)
        });
        expect(invalid.status).toBe(400);

        const missing = await request('/api/archivo/disco/507f1f77bcf86cd799439099', {
            headers: jsonHeaders(USER_TOKEN)
        });
        expect(missing.status).toBe(404);
    });

    test.each([
        [new ArchivoConfigurationError('LASTFM_API_KEY no está configurada'), 503],
        [new ArchivoTimeoutError(), 504],
        [new ArchivoUpstreamError(), 502]
    ])('traduce los fallos externos a su código HTTP', async (error, expectedStatus) => {
        const searchVinyl = jest.fn().mockRejectedValue(error);
        server = await startServer(createService({ searchVinyl }));

        const { status } = await request('/api/archivo/buscar', {
            method: 'POST',
            headers: jsonHeaders(USER_TOKEN),
            body: JSON.stringify({ query: 'La leyenda del tiempo' })
        });

        expect(status).toBe(expectedStatus);
    });

    test('no revela al cliente la configuración interna cuando falta la clave del proveedor', async () => {
        const internalDetail = 'LASTFM_API_KEY no está configurada';
        const logger = { error: jest.fn() };
        const searchVinyl = jest.fn().mockRejectedValue(new ArchivoConfigurationError(internalDetail));
        server = await startServer(createService({ searchVinyl }), logger);

        const { status, body } = await request('/api/archivo/buscar', {
            method: 'POST',
            headers: jsonHeaders(USER_TOKEN),
            body: JSON.stringify({ query: 'La leyenda del tiempo' })
        });

        expect(status).toBe(503);
        expect(body).toEqual({ message: CONFIGURATION_FAILURE_MESSAGE });
        expect(JSON.stringify(body)).not.toMatch(/LASTFM|API_KEY|\.env/i);
        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining(internalDetail));
    });

    test('devuelve 400 cuando la búsqueda no es válida', async () => {
        const searchVinyl = jest.fn().mockRejectedValue(
            new ArchivoValidationError('Indica una búsqueda o un artista y un título')
        );
        server = await startServer(createService({ searchVinyl }));

        const { status, body } = await request('/api/archivo/buscar', {
            method: 'POST',
            headers: jsonHeaders(USER_TOKEN),
            body: JSON.stringify({})
        });

        expect(status).toBe(400);
        expect(body).toEqual({
            message: 'Indica una búsqueda o un artista y un título'
        });
    });
});
