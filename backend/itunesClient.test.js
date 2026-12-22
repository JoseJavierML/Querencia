const { createArchivoService } = require('./archivoService');
const { cleanAlbumTitle, createItunesClient, isItunesVinyl, isSameTitle, toLargeArtwork } = require('./itunesClient');
const { buildCatalogKey } = require('./archivoUtils');
const { ArchivoConfigurationError, ArchivoNotFoundError, ArchivoTimeoutError, ArchivoUpstreamError } = require('./archivoErrors');
const { createHttpJsonClient } = require('./httpJsonClient');

const NOW = new Date('2026-12-02T10:00:00.000Z');
const VIDEO_ID = 'abc123DEF45';
const ART = 'https://is1-ssl.mzstatic.com/image/thumb/Music118/v4/77/b4/52/77b45294/00602537646227.rgb.jpg';

const album = (overrides = {}) => ({
    wrapperType: 'collection',
    collectionType: 'Album',
    collectionId: 1444047398,
    artistName: 'Camarón de la Isla',
    collectionName: 'La Leyenda Del Tiempo (Edición 35ºAniversario)',
    primaryGenreName: 'Flamenco',
    releaseDate: '1979-01-01T00:00:00Z',
    trackCount: 10,
    artworkUrl100: `${ART}/100x100bb.jpg`,
    collectionViewUrl: 'https://music.apple.com/es/album/la-leyenda-del-tiempo/1444047398?uo=4',
    ...overrides
});

const SEARCH_RESULTS = {
    resultCount: 3,
    results: [
        album({ collectionId: 1, artistName: 'Israel Fernández', collectionName: 'La Leyenda Del Tiempo - Single', trackCount: 1 }),
        album(),
        album({ collectionId: 3, collectionName: 'La Leyenda del Tiempo (Remastered 2018) [feat. Paco de Lucía]' })
    ]
};

const LOOKUP_RESULTS = {
    resultCount: 3,
    results: [
        album(),
        { wrapperType: 'track', trackTimeMillis: 200000 },
        { wrapperType: 'track', trackTimeMillis: 175000 }
    ]
};

const jsonResponse = (data, { ok = true, status = 200 } = {}) => ({
    ok,
    status,
    json: jest.fn().mockResolvedValue(data)
});

const SONG = {
    wrapperType: 'track',
    kind: 'song',
    trackId: 1440000001,
    collectionId: 1440000000,
    artistName: 'Paco de Lucía',
    trackName: 'Entre Dos Aguas (Remastered)',
    collectionName: 'Fuente y Caudal',
    primaryGenreName: 'Flamenco',
    releaseDate: '1973-01-01T08:00:00Z',
    trackTimeMillis: 361000,
    artworkUrl100: `${ART}/100x100bb.jpg`,
    trackViewUrl: 'https://music.apple.com/es/album/entre-dos-aguas/1440000000?i=1440000001&uo=4'
};

const createFetch = ({
    search = SEARCH_RESULTS,
    songs = { resultCount: 1, results: [SONG] },
    lookup = LOOKUP_RESULTS,
    lastFm = { error: 33, message: 'Pro Required - The owner of this API key must have an active Pro subscription' },
    lastFmStatus = 403
} = {}) => jest.fn((url) => {
    const parsed = new URL(url);
    if (parsed.hostname === 'itunes.apple.com' && parsed.pathname === '/search') {
        return Promise.resolve(jsonResponse(parsed.searchParams.get('entity') === 'song' ? songs : search));
    }
    if (parsed.hostname === 'itunes.apple.com' && parsed.pathname === '/lookup') {
        return lookup instanceof Error ? Promise.reject(lookup) : Promise.resolve(jsonResponse(lookup));
    }
    if (parsed.hostname === 'ws.audioscrobbler.com') {
        return Promise.resolve(jsonResponse(lastFm, { ok: lastFmStatus < 400, status: lastFmStatus }));
    }
    if (parsed.hostname === 'www.googleapis.com') {
        return Promise.resolve(jsonResponse({ items: [{ id: { videoId: VIDEO_ID } }] }));
    }
    return Promise.reject(new Error(`URL no esperada: ${url}`));
});

const createRepo = (overrides = {}) => ({
    findByCatalogKey: jest.fn().mockResolvedValue(null),
    findById: jest.fn().mockResolvedValue(null),
    findAll: jest.fn().mockResolvedValue([]),
    upsertByCatalogKey: jest.fn().mockImplementation(async (data) => ({
        _id: '507f1f77bcf86cd799439021',
        ...data,
        createdAt: NOW,
        updatedAt: NOW
    })),
    updateById: jest.fn().mockImplementation(async (id, data) => ({ _id: id, ...data, updatedAt: NOW })),
    touchById: jest.fn().mockResolvedValue(null),
    ...overrides
});

const buildService = ({ fetchImpl = createFetch(), repo = createRepo(), options = {} } = {}) => {
    const logger = { warn: jest.fn(), debug: jest.fn(), error: jest.fn() };
    const clock = { now: NOW };
    const service = createArchivoService({
        vinylRepository: repo,
        fetchImpl,
        lastFmApiKey: '',
        youtubeApiKey: 'clave-youtube',
        youtubeScrapingEnabled: false,
        cacheTtlDays: 30,
        httpTimeoutMs: 1000,
        now: () => new Date(clock.now),
        logger,
        ...options
    });
    return { service, repo, fetchImpl, logger, clock };
};

const callsTo = (fetchImpl, hostname) => fetchImpl.mock.calls
    .map(([url]) => new URL(url))
    .filter((url) => url.hostname === hostname);

describe('Utilidades del cliente de iTunes', () => {
    test('limpia los sufijos de edición y de formato del título del álbum', () => {
        expect(cleanAlbumTitle('La Leyenda Del Tiempo (Edición 35ºAniversario)')).toBe('La Leyenda Del Tiempo');
        expect(cleanAlbumTitle('La Leyenda del Tiempo (Remastered 2018) [feat. Paco de Lucía]')).toBe('La Leyenda del Tiempo');
        expect(cleanAlbumTitle('Volver - Single')).toBe('Volver');
        expect(cleanAlbumTitle('Omega (Deluxe Edition) - EP')).toBe('Omega');
        expect(cleanAlbumTitle('Entre dos aguas (en directo)')).toBe('Entre dos aguas (en directo)');
    });

    test('compara títulos sin los añadidos finales entre paréntesis o corchetes', () => {
        expect(isSameTitle('MALAMENTE (Cap.1: Augurio)', 'MALAMENTE')).toBe(true);
        expect(isSameTitle('Despierta (feat. Diego del Morao) [Bulería]', 'Despierta')).toBe(true);
        expect(isSameTitle('El primer rayo de luz (Tangos)', 'El Primer Rayo de Luz')).toBe(true);
        expect(isSameTitle('Volver - Single', 'volver')).toBe(true);
        expect(isSameTitle('Volver a Empezar', 'Volver')).toBe(false);
        expect(isSameTitle('', '')).toBe(false);
    });

    test('pide la portada en alta resolución', () => {
        expect(toLargeArtwork(`${ART}/100x100bb.jpg`)).toBe(`${ART}/600x600bb.jpg`);
        expect(toLargeArtwork(`${ART}/60x60bb.png`, 300)).toBe(`${ART}/300x300bb.jpg`);
        expect(toLargeArtwork('javascript:alert(1)')).toBeNull();
    });

    test('reconoce las fichas creadas con iTunes', () => {
        expect(isItunesVinyl({ lastFmInfo: { mbid: 'itunes:42' } })).toBe(true);
        expect(isItunesVinyl({ lastFmInfo: { url: 'https://music.apple.com/es/album/x/42' } })).toBe(true);
        expect(isItunesVinyl({ lastFmInfo: { mbid: 'abc', url: 'https://www.last.fm/music/x' } })).toBe(false);
        expect(isItunesVinyl({})).toBe(false);
    });
});

describe('Búsqueda de El Archivo con iTunes', () => {
    test('busca el álbum en iTunes por defecto y lo guarda con el formato de siempre', async () => {
        const { service, repo, fetchImpl } = buildService();

        const result = await service.searchVinyl({ query: 'Camarón leyenda del tiempo' });

        expect(callsTo(fetchImpl, 'ws.audioscrobbler.com')).toHaveLength(0);
        const [search] = callsTo(fetchImpl, 'itunes.apple.com');
        expect(search.pathname).toBe('/search');
        expect(Object.fromEntries(search.searchParams)).toEqual({
            country: 'ES',
            term: 'Camarón leyenda del tiempo',
            media: 'music',
            entity: 'album',
            limit: '10'
        });

        expect(result).toMatchObject({ cached: false, created: true, stale: false });
        expect(result.vinyl).toMatchObject({
            title: 'La Leyenda Del Tiempo',
            artist: 'Camarón de la Isla',
            album: 'La Leyenda Del Tiempo (Edición 35ºAniversario)',
            coverUrl: `${ART}/600x600bb.jpg`,
            genre: 'Flamenco',
            youtubeVideoId: VIDEO_ID,
            playable: true
        });
        expect(result.vinyl.lastFmInfo).toMatchObject({
            mbid: 'itunes:1444047398',
            url: 'https://music.apple.com/es/album/la-leyenda-del-tiempo/1444047398',
            published: '1979',
            duration: 375000,
            tags: ['Flamenco'],
            summary: ''
        });
        expect(repo.upsertByCatalogKey).toHaveBeenCalledWith(expect.objectContaining({
            catalogKey: buildCatalogKey('Camarón de la Isla', 'La Leyenda Del Tiempo')
        }));
    });

    test('elige el álbum que mejor encaja con artista y título, no el primero de la lista', async () => {
        const { service } = buildService();

        const result = await service.searchVinyl({ artist: 'Israel Fernández', title: 'La leyenda del tiempo' });

        expect(result.vinyl.artist).toBe('Israel Fernández');
    });

    test('a igualdad de título prefiere un álbum completo antes que un sencillo', async () => {
        const fetchImpl = createFetch({
            search: {
                results: [
                    album({ collectionId: 7, artistName: 'Grupo A', collectionName: 'Volver - Single', trackCount: 1 }),
                    album({ collectionId: 8, artistName: 'Grupo B', collectionName: 'Volver', trackCount: 12 })
                ]
            }
        });
        const { service } = buildService({ fetchImpl });

        const result = await service.searchVinyl({ query: 'Volver' });

        expect(result.vinyl.artist).toBe('Grupo B');
    });

    test('reutiliza la caché si el álbum encontrado ya estaba en el archivo', async () => {
        const cached = {
            _id: '507f1f77bcf86cd799439022',
            catalogKey: buildCatalogKey('Camarón de la Isla', 'La Leyenda Del Tiempo'),
            title: 'La Leyenda Del Tiempo',
            artist: 'Camarón de la Isla',
            youtubeVideoId: VIDEO_ID,
            lastFmInfo: { mbid: 'itunes:1444047398', fetchedAt: NOW }
        };
        const repo = createRepo({
            findByCatalogKey: jest.fn().mockImplementation(async (key) => (key === cached.catalogKey ? cached : null))
        });
        const { service } = buildService({ repo });

        const result = await service.searchVinyl({ query: 'Camarón leyenda del tiempo' });

        expect(result).toMatchObject({ cached: true, created: false });
        expect(repo.upsertByCatalogKey).not.toHaveBeenCalled();
    });

    test('guarda el disco sin duración si falla la consulta de las pistas', async () => {
        const { service } = buildService({ fetchImpl: createFetch({ lookup: new Error('red caída') }) });

        const result = await service.searchVinyl({ query: 'Camarón leyenda del tiempo' });

        expect(result.created).toBe(true);
        expect(result.vinyl.lastFmInfo.duration).toBeNull();
    });

    test('responde «no encontrado» si iTunes no devuelve ningún álbum', async () => {
        const { service } = buildService({ fetchImpl: createFetch({ search: { resultCount: 0, results: [] } }) });

        await expect(service.searchVinyl({ query: 'zzzz inexistente' })).rejects.toBeInstanceOf(ArchivoNotFoundError);
    });
});

const staleVinyl = (overrides = {}) => ({
    _id: '507f1f77bcf86cd799439024',
    catalogKey: buildCatalogKey('Paco de Lucía', 'Entre dos Aguas'),
    title: 'Entre dos Aguas',
    artist: 'Paco de Lucía',
    genre: 'Sin clasificar',
    youtubeVideoId: VIDEO_ID,
    lastFmInfo: {
        mbid: 'mbid-1',
        url: 'https://www.last.fm/music/Paco',
        duration: 300000,
        fetchedAt: new Date('2026-01-01T00:00:00.000Z')
    },
    ...overrides
});

describe('iTunes como proveedor principal y Last.fm como respaldo', () => {
    test('por defecto no consulta Last.fm aunque haya una clave configurada', async () => {
        const { service, fetchImpl } = buildService({ options: { lastFmApiKey: 'clave-bloqueada' } });

        await service.searchVinyl({ query: 'Camarón leyenda del tiempo' });

        expect(callsTo(fetchImpl, 'ws.audioscrobbler.com')).toHaveLength(0);
    });

    test('con el respaldo habilitado, Last.fm solo se consulta si iTunes no encuentra el disco y un error 33 lo aparta una hora', async () => {
        const fetchImpl = createFetch({ search: { resultCount: 0, results: [] } });
        const { service, logger, clock } = buildService({
            fetchImpl,
            options: { lastFmApiKey: 'clave-bloqueada', lastFmEnabled: 'true' }
        });

        await expect(service.searchVinyl({ query: 'zzzz inexistente' })).rejects.toBeInstanceOf(ArchivoNotFoundError);
        expect(callsTo(fetchImpl, 'ws.audioscrobbler.com')).toHaveLength(1);
        expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('suscripción Pro'));

        await expect(service.searchVinyl({ query: 'zzzz inexistente' })).rejects.toBeInstanceOf(ArchivoNotFoundError);
        expect(callsTo(fetchImpl, 'ws.audioscrobbler.com')).toHaveLength(1);

        clock.now = new Date(NOW.getTime() + 61 * 60 * 1000);
        await expect(service.searchVinyl({ query: 'zzzz inexistente' })).rejects.toBeInstanceOf(ArchivoNotFoundError);
        expect(callsTo(fetchImpl, 'ws.audioscrobbler.com')).toHaveLength(2);
    });

    test('la clave de Last.fm nunca viaja en las peticiones a iTunes', async () => {
        const { service, fetchImpl } = buildService({
            options: { lastFmApiKey: 'clave-bloqueada', lastFmEnabled: 'true' }
        });

        await service.searchVinyl({ query: 'Camarón leyenda del tiempo' });

        callsTo(fetchImpl, 'itunes.apple.com').forEach((url) => {
            expect(url.toString()).not.toContain('clave-bloqueada');
            expect(url.searchParams.has('api_key')).toBe(false);
        });
    });

    test('sin ningún proveedor activo, la búsqueda informa del fallo de configuración', async () => {
        const { service } = buildService({ options: { itunesEnabled: 'false' } });

        await expect(service.searchVinyl({ query: 'Volver' })).rejects.toBeInstanceOf(ArchivoConfigurationError);
    });

    test('refresca una ficha caducada de álbum por su identificador de colección', async () => {
        const cached = {
            _id: '507f1f77bcf86cd799439023',
            catalogKey: buildCatalogKey('Camarón de la Isla', 'La Leyenda Del Tiempo'),
            title: 'La Leyenda Del Tiempo',
            artist: 'Camarón de la Isla',
            youtubeVideoId: VIDEO_ID,
            lastFmInfo: { mbid: 'itunes:1444047398', fetchedAt: new Date('2026-01-01T00:00:00.000Z') }
        };
        const repo = createRepo({ findByCatalogKey: jest.fn().mockResolvedValue(cached) });
        const { service, fetchImpl } = buildService({ repo });

        const result = await service.searchVinyl({ artist: 'Camarón de la Isla', title: 'La Leyenda Del Tiempo' });

        const [lookup] = callsTo(fetchImpl, 'itunes.apple.com');
        expect(lookup.pathname).toBe('/lookup');
        expect(lookup.searchParams.get('id')).toBe('1444047398');
        expect(result).toMatchObject({ cached: true, stale: false });
        expect(repo.updateById).toHaveBeenCalledWith(cached._id, expect.objectContaining({
            coverUrl: `${ART}/600x600bb.jpg`,
            catalogKey: cached.catalogKey
        }));
    });

    test('refresca una ficha de canción por su identificador de pista', async () => {
        const cached = staleVinyl({
            lastFmInfo: { mbid: 'itunes:song:1440000001', fetchedAt: new Date('2026-01-01T00:00:00.000Z') }
        });
        const repo = createRepo({ findByCatalogKey: jest.fn().mockResolvedValue(cached) });
        const { service, fetchImpl } = buildService({ repo, fetchImpl: createFetch({ lookup: { results: [SONG] } }) });

        const result = await service.searchVinyl({ artist: 'Paco de Lucía', title: 'Entre dos Aguas' });

        const [lookup] = callsTo(fetchImpl, 'itunes.apple.com');
        expect(lookup.pathname).toBe('/lookup');
        expect(lookup.searchParams.get('id')).toBe('1440000001');
        expect(result.stale).toBe(false);
        expect(repo.updateById).toHaveBeenCalledWith(cached._id, expect.objectContaining({
            title: 'Entre Dos Aguas',
            genre: 'Flamenco',
            lastFmInfo: expect.objectContaining({ mbid: 'itunes:song:1440000001', duration: 361000, published: '1973' })
        }));
    });

    test('una ficha antigua de Last.fm pasa a iTunes cuando hay una coincidencia exacta de canción', async () => {
        const cached = staleVinyl();
        const repo = createRepo({ findByCatalogKey: jest.fn().mockResolvedValue(cached) });
        const { service, fetchImpl } = buildService({ repo });

        const result = await service.searchVinyl({ artist: 'Paco de Lucía', title: 'Entre dos Aguas' });

        expect(callsTo(fetchImpl, 'ws.audioscrobbler.com')).toHaveLength(0);
        expect(result.stale).toBe(false);
        expect(repo.updateById).toHaveBeenCalledWith(cached._id, expect.objectContaining({
            catalogKey: cached.catalogKey,
            genre: 'Flamenco',
            coverUrl: `${ART}/600x600bb.jpg`,
            album: 'Fuente y Caudal',
            lastFmInfo: expect.objectContaining({
                url: 'https://music.apple.com/es/album/entre-dos-aguas/1440000000?i=1440000001'
            })
        }));
    });

    test('sin coincidencia exacta en iTunes conserva la ficha antigua tal como estaba', async () => {
        const cached = staleVinyl({
            catalogKey: buildCatalogKey('Estrella Morente', 'Volver'),
            title: 'Volver',
            artist: 'Estrella Morente'
        });
        const repo = createRepo({ findByCatalogKey: jest.fn().mockResolvedValue(cached) });
        const { service, fetchImpl } = buildService({ repo });

        const result = await service.searchVinyl({ artist: 'Estrella Morente', title: 'Volver' });

        expect(result).toMatchObject({ cached: true, stale: true });
        expect(result.vinyl.lastFmInfo.duration).toBe(300000);
        expect(repo.updateById).not.toHaveBeenCalled();
        expect(callsTo(fetchImpl, 'ws.audioscrobbler.com')).toHaveLength(0);
    });
});

describe('Buscador de iTunes del panel', () => {
    const createClient = (fetchImpl, timeoutMs = 1000) => createItunesClient({
        ...createHttpJsonClient({ fetchImpl, timeoutMs }),
        now: () => NOW
    });

    test('devuelve canciones con la portada grande y el género agrupado, sin elegir ninguna', async () => {
        const songs = { results: [SONG, { ...SONG, trackId: 2, trackName: 'Otra', primaryGenreName: 'Iberia' }, { wrapperType: 'artist' }] };
        const fetchImpl = createFetch({ songs });

        const results = await createClient(fetchImpl).searchCatalog({ term: 'paco de lucía' });

        expect(results.map(({ title, genre }) => [title, genre])).toEqual([
            ['Entre Dos Aguas', 'Flamenco'], ['Otra', 'Músicas del mundo']
        ]);
        expect(results[0]).toMatchObject({ album: 'Fuente y Caudal', coverUrl: `${ART}/600x600bb.jpg` });
        expect(callsTo(fetchImpl, 'itunes.apple.com')).toHaveLength(1);
    });

    test.each(['Raíces', 'Europa', 'Iberia'])('«%s» pasa a «Músicas del mundo» (D-50)', async (primaryGenreName) => {
        const client = createClient(createFetch({ songs: { results: [{ ...SONG, primaryGenreName }] } }));
        expect((await client.searchCatalog({ term: 'x' }))[0].genre).toBe('Músicas del mundo');
    });

    test('también busca álbumes, con una sola consulta', async () => {
        const fetchImpl = createFetch();

        const results = await createClient(fetchImpl).searchCatalog({ term: 'la leyenda del tiempo', type: 'album' });

        expect(results).toHaveLength(3);
        expect(callsTo(fetchImpl, 'itunes.apple.com').map(({ searchParams }) => searchParams.get('entity'))).toEqual(['album']);
    });

    test('sin resultados devuelve una lista vacía', async () => {
        expect(await createClient(createFetch({ songs: { results: [] } })).searchCatalog({ term: 'zzz' })).toEqual([]);
    });

    test('corta la espera si iTunes no responde y explica un estado de error', async () => {
        const hanging = (_url, { signal }) => new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(new DOMException('cancelada', 'AbortError')));
        });

        await expect(createClient(hanging, 20).searchCatalog({ term: 'x' })).rejects.toBeInstanceOf(ArchivoTimeoutError);
        await expect(createClient(async () => jsonResponse({}, { ok: false, status: 403 })).searchCatalog({ term: 'x' }))
            .rejects.toBeInstanceOf(ArchivoUpstreamError);
    });
});
