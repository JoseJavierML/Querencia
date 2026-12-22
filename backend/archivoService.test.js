const {
    createArchivoService,
    ArchivoValidationError,
    ArchivoNotFoundError,
    ArchivoUpstreamError,
    ArchivoTimeoutError,
    ArchivoConfigurationError
} = require('./archivoService');
const { buildCatalogKey } = require('./archivoUtils');
const { MAX_QUERY_LENGTH } = require('./archivoConstants');

const VIDEO_ID = 'abc123DEF45';
const NOW = new Date('2026-11-06T12:00:00.000Z');

const lastFmSearch = {
    results: {
        trackmatches: {
            track: [
                {
                    name: 'La leyenda del tiempo',
                    artist: 'Camarón de la Isla',
                    url: 'https://www.last.fm/music/Camar%C3%B3n/La+leyenda+del+tiempo',
                    listeners: '1000',
                    mbid: 'mbid-1',
                    image: [
                        { '#text': 'https://example.com/search.jpg', size: 'extralarge' }
                    ]
                }
            ]
        }
    }
};

const lastFmInfo = {
    track: {
        name: 'La leyenda del tiempo',
        artist: { name: 'Camarón de la Isla' },
        album: {
            title: 'La leyenda del tiempo',
            image: [
                { '#text': 'https://example.com/cover.jpg', size: 'extralarge' }
            ]
        },
        duration: '240',
        listeners: '1000',
        playcount: '2000',
        url: 'https://www.last.fm/music/Camar%C3%B3n/La+leyenda+del+tiempo',
        mbid: 'mbid-1',
        toptags: {
            tag: [
                { name: 'flamenco' },
                { name: 'copla' }
            ]
        },
        wiki: {
            summary: '<a href="https://www.last.fm">Una escucha fundamental</a>',
            published: '01 Jan 1979'
        }
    }
};

const createJsonResponse = (data, { ok = true, status = 200 } = {}) => ({
    ok,
    status,
    json: jest.fn().mockResolvedValue(data),
    text: jest.fn().mockResolvedValue(typeof data === 'string' ? data : JSON.stringify(data))
});

const createFetchImpl = ({
    search = lastFmSearch,
    info = lastFmInfo,
    youtube = { items: [{ id: { videoId: VIDEO_ID } }] },
    youtubeHtml = '<html>"videoId":"abc123DEF45"</html>'
} = {}) => jest.fn((url) => {
    const parsed = new URL(url);

    if (parsed.hostname === 'ws.audioscrobbler.com') {
        const method = parsed.searchParams.get('method');
        if (method === 'track.search') {
            return Promise.resolve(createJsonResponse(search));
        }
        if (method === 'track.getInfo') {
            return Promise.resolve(createJsonResponse(info));
        }
    }

    if (parsed.hostname === 'www.googleapis.com') {
        return Promise.resolve(createJsonResponse(youtube));
    }

    if (parsed.hostname === 'www.youtube.com') {
        return Promise.resolve(createJsonResponse(youtubeHtml));
    }

    return Promise.reject(new Error(`URL no esperada: ${url}`));
});

const createRepo = (overrides = {}) => ({
    findByCatalogKey: jest.fn().mockResolvedValue(null),
    findById: jest.fn().mockResolvedValue(null),
    findAll: jest.fn().mockResolvedValue([]),
    upsertByCatalogKey: jest.fn(),
    updateById: jest.fn(),
    touchById: jest.fn().mockResolvedValue(null),
    ...overrides
});

const createCachedVinyl = (overrides = {}) => ({
    _id: '507f1f77bcf86cd799439011',
    catalogKey: buildCatalogKey('Camarón de la Isla', 'La leyenda del tiempo'),
    title: 'La leyenda del tiempo',
    artist: 'Camarón de la Isla',
    album: 'La leyenda del tiempo',
    coverUrl: 'https://example.com/cover.jpg',
    genre: 'Flamenco',
    youtubeVideoId: VIDEO_ID,
    lastFmInfo: {
        mbid: 'mbid-1',
        url: 'https://www.last.fm/music/Camar%C3%B3n/La+leyenda+del+tiempo',
        listeners: 1000,
        playcount: 2000,
        duration: 240,
        published: '01 Jan 1979',
        summary: 'Una escucha fundamental',
        tags: ['flamenco', 'copla'],
        album: 'La leyenda del tiempo',
        fetchedAt: new Date('2026-11-05T00:00:00.000Z')
    },
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-11-05T00:00:00.000Z'),
    lastAccessedAt: null,
    ...overrides
});

const buildService = (overrides = {}) => {
    const repo = overrides.repo || createRepo();
    const fetchImpl = overrides.fetchImpl || createFetchImpl();
    const service = createArchivoService({
        vinylRepository: repo,
        fetchImpl,
        lastFmApiKey: 'clave-lastfm',
        youtubeApiKey: 'clave-youtube',
        youtubeScrapingEnabled: false,
        // Estas pruebas describen el respaldo de Last.fm; iTunes tiene las suyas.
        itunesEnabled: false,
        lastFmEnabled: true,
        cacheTtlDays: 30,
        httpTimeoutMs: 1000,
        now: () => new Date(NOW),
        logger: {
            warn: jest.fn(),
            debug: jest.fn()
        },
        ...overrides.options
    });

    return { service, repo, fetchImpl };
};

describe('Servicio de El Archivo', () => {
    test('devuelve un disco cacheado sin consumir APIs externas', async () => {
        const cached = createCachedVinyl();
        const repo = createRepo({
            findByCatalogKey: jest.fn().mockResolvedValue(cached)
        });
        const { service, fetchImpl } = buildService({ repo });

        const result = await service.searchVinyl({
            artist: 'Camarón de la Isla',
            title: 'La leyenda del tiempo'
        });

        expect(result).toMatchObject({
            cached: true,
            created: false,
            stale: false
        });
        expect(result.vinyl.title).toBe('La leyenda del tiempo');
        expect(result.vinyl.playable).toBe(true);
        expect(fetchImpl).not.toHaveBeenCalled();
        expect(repo.touchById).toHaveBeenCalledWith(cached._id);
        expect(repo.upsertByCatalogKey).not.toHaveBeenCalled();
    });

    test('no reintenta YouTube en cada búsqueda de una ficha reciente sin audio', async () => {
        const cached = createCachedVinyl({
            youtubeVideoId: null,
            updatedAt: new Date('2026-11-06T00:00:00.000Z')
        });
        const repo = createRepo({
            findByCatalogKey: jest.fn().mockResolvedValue(cached)
        });
        const { service, fetchImpl } = buildService({ repo });

        const result = await service.searchVinyl({
            artist: 'Camarón de la Isla',
            title: 'La leyenda del tiempo'
        });

        expect(result.cached).toBe(true);
        expect(result.vinyl.playable).toBe(false);
        expect(fetchImpl).not.toHaveBeenCalled();
        expect(repo.updateById).not.toHaveBeenCalled();
        expect(repo.touchById).toHaveBeenCalledWith(cached._id);
    });

    test('busca en Last.fm y YouTube y guarda un disco nuevo con metadatos normalizados', async () => {
        const repo = createRepo({
            upsertByCatalogKey: jest.fn().mockImplementation(async (data) => ({
                _id: '507f1f77bcf86cd799439012',
                ...data,
                createdAt: NOW,
                updatedAt: NOW
            }))
        });
        const { service, fetchImpl } = buildService({ repo });

        const result = await service.searchVinyl({
            artist: 'Camarón de la Isla',
            title: 'La leyenda del tiempo'
        });

        expect(result).toMatchObject({
            cached: false,
            created: true,
            stale: false
        });
        expect(result.vinyl).toMatchObject({
            title: 'La leyenda del tiempo',
            artist: 'Camarón de la Isla',
            album: 'La leyenda del tiempo',
            coverUrl: 'https://example.com/cover.jpg',
            genre: 'Flamenco',
            youtubeVideoId: VIDEO_ID,
            playable: true
        });
        expect(repo.upsertByCatalogKey).toHaveBeenCalledWith(expect.objectContaining({
            catalogKey: buildCatalogKey('Camarón de la Isla', 'La leyenda del tiempo'),
            youtubeVideoId: VIDEO_ID,
            genre: 'Flamenco',
            lastFmInfo: expect.objectContaining({
                tags: ['flamenco', 'copla'],
                summary: 'Una escucha fundamental'
            })
        }));
        // track.search + track.getInfo + YouTube search + YouTube videos (duraciones).
        expect(fetchImpl).toHaveBeenCalledTimes(4);
        const youtubeSearch = fetchImpl.mock.calls
            .map(([url]) => new URL(url))
            .find((url) => url.pathname.endsWith('/youtube/v3/search'));
        expect(youtubeSearch.searchParams.get('q')).toBe('Camarón de la Isla La leyenda del tiempo');
    });

    test('resuelve una búsqueda libre y reutiliza la caché por artista y título', async () => {
        const cached = createCachedVinyl();
        const repo = createRepo({
            findByCatalogKey: jest.fn().mockResolvedValue(cached)
        });
        const { service, fetchImpl } = buildService({ repo });

        const result = await service.searchVinyl({
            query: 'La leyenda del tiempo'
        });

        expect(result.cached).toBe(true);
        expect(result.created).toBe(false);
        expect(repo.findByCatalogKey).toHaveBeenCalledWith(cached.catalogKey);
        expect(fetchImpl).toHaveBeenCalledTimes(2);
        expect(repo.upsertByCatalogKey).not.toHaveBeenCalled();
    });

    test('refresca la caché caducada con Last.fm', async () => {
        const cached = createCachedVinyl({
            youtubeVideoId: null,
            lastFmInfo: {
                ...createCachedVinyl().lastFmInfo,
                fetchedAt: new Date('2020-01-01T00:00:00.000Z')
            }
        });
        const repo = createRepo({
            findByCatalogKey: jest.fn().mockResolvedValue(cached),
            updateById: jest.fn().mockImplementation(async (id, updates) => ({
                ...cached,
                ...updates,
                _id: id
            }))
        });
        const { service, fetchImpl } = buildService({ repo });

        const result = await service.searchVinyl({
            artist: 'Camarón de la Isla',
            title: 'La leyenda del tiempo'
        });

        expect(result).toMatchObject({
            cached: true,
            created: false,
            stale: false
        });
        expect(result.vinyl.youtubeVideoId).toBe(VIDEO_ID);
        expect(repo.updateById).toHaveBeenCalledWith(
            cached._id,
            expect.objectContaining({
                catalogKey: cached.catalogKey,
                youtubeVideoId: VIDEO_ID
            })
        );
        // track.getInfo + YouTube search + YouTube videos (duraciones).
        expect(fetchImpl).toHaveBeenCalledTimes(3);
    });

    test('una ficha revisada a mano no se refresca ni recibe otro vídeo, aunque haya caducado', async () => {
        const cached = createCachedVinyl({
            genre: 'Flamenco',
            youtubeVideoId: null,
            curatedAt: new Date('2020-01-01T00:00:00.000Z'),
            lastFmInfo: { ...createCachedVinyl().lastFmInfo, fetchedAt: new Date('2020-01-01T00:00:00.000Z') }
        });
        const repo = createRepo({ findByCatalogKey: jest.fn().mockResolvedValue(cached) });
        const { service, fetchImpl } = buildService({ repo });

        const result = await service.searchVinyl({ artist: 'Camarón de la Isla', title: 'La leyenda del tiempo' });

        expect(result).toMatchObject({ cached: true, stale: false, vinyl: { genre: 'Flamenco', youtubeVideoId: null } });
        expect(fetchImpl).not.toHaveBeenCalled();
        expect(repo.updateById).not.toHaveBeenCalled();
        expect(repo.touchById).toHaveBeenCalledWith(cached._id);
    });

    test('conserva la copia caducada si Last.fm no responde', async () => {
        const cached = createCachedVinyl({
            lastFmInfo: {
                ...createCachedVinyl().lastFmInfo,
                fetchedAt: new Date('2020-01-01T00:00:00.000Z')
            }
        });
        const repo = createRepo({
            findByCatalogKey: jest.fn().mockResolvedValue(cached)
        });
        const fetchImpl = jest.fn().mockRejectedValue(new Error('red no disponible'));
        const { service } = buildService({ repo, fetchImpl });

        const result = await service.searchVinyl({
            artist: 'Camarón de la Isla',
            title: 'La leyenda del tiempo'
        });

        expect(result).toMatchObject({
            cached: true,
            created: false,
            stale: true
        });
        expect(result.vinyl.title).toBe('La leyenda del tiempo');
        expect(repo.upsertByCatalogKey).not.toHaveBeenCalled();
    });

    test('guarda metadatos aunque YouTube no devuelva un vídeo', async () => {
        const repo = createRepo({
            upsertByCatalogKey: jest.fn().mockImplementation(async (data) => ({
                _id: '507f1f77bcf86cd799439013',
                ...data,
                createdAt: NOW,
                updatedAt: NOW
            }))
        });
        const baseFetch = createFetchImpl();
        const fetchImpl = jest.fn((url) => {
            const parsed = new URL(url);
            if (parsed.hostname === 'www.googleapis.com') {
                return Promise.reject(new Error('cuota agotada'));
            }
            return baseFetch(url);
        });
        const { service } = buildService({ repo, fetchImpl });

        const result = await service.searchVinyl({
            artist: 'Camarón de la Isla',
            title: 'La leyenda del tiempo'
        });

        expect(result.created).toBe(true);
        expect(result.vinyl.youtubeVideoId).toBeNull();
        expect(result.vinyl.playable).toBe(false);
        expect(repo.upsertByCatalogKey).toHaveBeenCalledWith(expect.objectContaining({
            youtubeVideoId: null
        }));
    });

    test('rechaza la búsqueda externa si falta LASTFM_API_KEY y no hay caché', async () => {
        const { service } = buildService({
            options: {
                lastFmApiKey: ''
            }
        });

        await expect(service.searchVinyl({
            artist: 'Camarón de la Isla',
            title: 'La leyenda del tiempo'
        })).rejects.toBeInstanceOf(ArchivoConfigurationError);
    });

    test('valida que la búsqueda o el par artista-título estén presentes', async () => {
        const { service } = buildService();

        await expect(service.searchVinyl({})).rejects.toBeInstanceOf(ArchivoValidationError);
        await expect(service.searchVinyl({ artist: 'Camarón de la Isla' }))
            .rejects.toBeInstanceOf(ArchivoValidationError);
        await expect(service.searchVinyl({ query: 'a'.repeat(MAX_QUERY_LENGTH + 1) }))
            .rejects.toBeInstanceOf(ArchivoValidationError);
    });

    test('devuelve el catálogo plano ordenado por artista con año y recuento de géneros', async () => {
        const repo = createRepo({
            findAll: jest.fn().mockResolvedValue([
                {
                    _id: '3',
                    title: 'Kind of Blue',
                    artist: 'Miles Davis',
                    genre: 'Jazz',
                    youtubeVideoId: VIDEO_ID,
                    lastFmInfo: { published: '17 Aug 1959, 00:00' }
                },
                {
                    _id: '2',
                    title: 'Soleá',
                    artist: 'Paco de Lucía',
                    genre: 'Flamenco',
                    youtubeVideoId: null
                },
                {
                    _id: '1',
                    title: 'La leyenda del tiempo',
                    artist: 'Camarón de la Isla',
                    genre: 'Flamenco',
                    youtubeVideoId: VIDEO_ID,
                    lastFmInfo: { published: '1979' }
                }
            ])
        });
        const { service } = buildService({ repo });

        const result = await service.getCatalog();

        expect(result.total).toBe(3);
        expect(result).not.toHaveProperty('cajones');
        expect(result.discos.map((disco) => disco._id)).toEqual(['1', '3', '2']);
        expect(result.discos[0]).toMatchObject({
            title: 'La leyenda del tiempo',
            artist: 'Camarón de la Isla',
            genre: 'Flamenco',
            playable: true,
            year: 1979
        });
        expect(result.discos[1].year).toBe(1959);
        expect(result.discos[2]).toMatchObject({ playable: false, year: null });
        expect(result.discos[0]).not.toHaveProperty('lastFmInfo');
        expect(result.generos).toEqual([
            { etiqueta: 'Flamenco', total: 2 },
            { etiqueta: 'Jazz', total: 1 }
        ]);
        expect(repo.findAll).toHaveBeenCalledWith({ genre: '', artist: '' });
    });

    test('pasa los filtros normalizados al repositorio y rechaza filtros no válidos', async () => {
        const repo = createRepo({ findAll: jest.fn().mockResolvedValue([]) });
        const { service } = buildService({ repo });

        const empty = await service.getCatalog({ genre: '  Flamenco ', artist: ' Camarón   de la Isla ' });
        expect(empty).toEqual({ total: 0, generos: [], discos: [] });
        expect(repo.findAll).toHaveBeenCalledWith({ genre: 'Flamenco', artist: 'Camarón de la Isla' });

        await expect(service.getCatalog({ genre: 'x'.repeat(81) }))
            .rejects.toBeInstanceOf(ArchivoValidationError);
        await expect(service.getCatalog({ artist: ['Camarón'] }))
            .rejects.toBeInstanceOf(ArchivoValidationError);
        expect(service).not.toHaveProperty('getDrawers');
    });

    test('traduce un error HTTP de Last.fm a ArchivoUpstreamError', async () => {
        const fetchImpl = jest.fn().mockResolvedValue({
            ok: false,
            status: 500,
            json: jest.fn()
        });
        const { service } = buildService({ fetchImpl });

        await expect(service.searchVinyl({
            artist: 'Camarón de la Isla',
            title: 'La leyenda del tiempo'
        })).rejects.toBeInstanceOf(ArchivoUpstreamError);
    });

    test('traduce una respuesta JSON malformada a ArchivoUpstreamError', async () => {
        const fetchImpl = jest.fn().mockResolvedValue({
            ok: true,
            status: 200,
            json: jest.fn().mockRejectedValue(new SyntaxError('JSON inválido'))
        });
        const { service } = buildService({ fetchImpl });

        await expect(service.searchVinyl({
            artist: 'Camarón de la Isla',
            title: 'La leyenda del tiempo'
        })).rejects.toBeInstanceOf(ArchivoUpstreamError);
    });

    test('cancela una llamada externa que supera el timeout', async () => {
        const fetchImpl = jest.fn((url, options = {}) => new Promise((resolve, reject) => {
            options.signal.addEventListener('abort', () => {
                const error = new Error('abortado');
                error.name = 'AbortError';
                reject(error);
            });
        }));
        const { service } = buildService({
            fetchImpl,
            options: { httpTimeoutMs: 5 }
        });

        await expect(service.searchVinyl({
            artist: 'Camarón de la Isla',
            title: 'La leyenda del tiempo'
        })).rejects.toBeInstanceOf(ArchivoTimeoutError);
    });

    test('valida el identificador y devuelve el detalle del disco', async () => {
        const id = '507f1f77bcf86cd799439011';
        const repo = createRepo({
            findById: jest.fn().mockImplementation(async (requestedId) => (
                requestedId === id ? createCachedVinyl({ _id: id }) : null
            ))
        });
        const { service } = buildService({ repo });

        await expect(service.getVinylById('no-valido'))
            .rejects.toBeInstanceOf(ArchivoValidationError);
        await expect(service.getVinylById('507f1f77bcf86cd799439099'))
            .rejects.toBeInstanceOf(ArchivoNotFoundError);

        const vinyl = await service.getVinylById(id);
        expect(vinyl._id).toBe(id);
        expect(repo.touchById).toHaveBeenCalledWith(id);
    });
});
