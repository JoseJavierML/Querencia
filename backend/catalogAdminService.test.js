const {
    createCatalogAdminService,
    findVinylIssues,
    GENRE_LABELS,
    VinylDuplicateError,
    VinylInUseError
} = require('./catalogAdminService');
const { buildCatalogKey } = require('./archivoUtils');
const { ArchivoValidationError, ArchivoNotFoundError } = require('./archivoErrors');

const NOW = new Date('2026-12-23T10:00:00.000Z');

const stored = (overrides = {}) => {
    const vinyl = {
        _id: 'disco-1',
        title: 'Volando voy',
        artist: 'Camarón de la Isla',
        album: 'La leyenda del tiempo',
        coverUrl: 'https://is1-ssl.mzstatic.com/portada/600x600bb.jpg',
        genre: 'Flamenco',
        youtubeVideoId: '185796I1VWk',
        lastFmInfo: { mbid: 'itunes:song:1442731517', url: 'https://music.apple.com/es/album/1', published: '1979', duration: 205000, tags: ['Flamenco'] },
        ...overrides
    };
    return { ...vinyl, catalogKey: buildCatalogKey(vinyl.artist, vinyl.title) };
};

const INPUT = {
    title: 'La Marca',
    artist: 'Rocío Márquez',
    album: 'Tercer Cielo',
    coverUrl: 'https://is1-ssl.mzstatic.com/marca/600x600bb.jpg',
    genre: 'Flamenco',
    year: 2022,
    youtube: 'https://youtu.be/D6VcCK9qaCc'
};

// Repositorio en memoria con la misma clave única que la colección.
const createVinylRepository = (vinyls) => {
    const rows = [...vinyls];
    const rejectRepeated = (catalogKey, id) => {
        if (rows.some((row) => row.catalogKey === catalogKey && row._id !== id)) {
            throw Object.assign(new Error('E11000'), { code: 11000 });
        }
    };
    return {
        findAll: jest.fn(async () => rows.map((row) => ({ ...row }))),
        findById: jest.fn(async (id) => rows.find((row) => row._id === id) || null),
        findByCatalogKey: jest.fn(async (key) => rows.find((row) => row.catalogKey === key) || null),
        create: jest.fn(async (data) => {
            rejectRepeated(data.catalogKey);
            rows.push({ _id: `nuevo-${rows.length}`, ...data });
            return rows.at(-1);
        }),
        updateById: jest.fn(async (id, updates) => {
            rejectRepeated(updates.catalogKey, id);
            return Object.assign(rows.find((row) => row._id === id), updates);
        }),
        deleteById: jest.fn(async (id) => {
            const index = rows.findIndex((row) => row._id === id);
            return index < 0 ? null : rows.splice(index, 1)[0];
        })
    };
};

const createFakes = ({ vinyls = [stored()], references = {} } = {}) => {
    const counter = (count = 0) => ({ countByVinylId: jest.fn(async () => count) });
    const fakes = {
        vinylRepository: createVinylRepository(vinyls),
        veloRepository: counter(references.velo),
        diaryRepository: counter(references.diario),
        debateRepository: counter(references.muro),
        itunes: { searchCatalog: jest.fn(async () => []) },
        onVinylUpdated: jest.fn(async () => 2),
        now: () => NOW
    };
    return { ...fakes, service: createCatalogAdminService(fakes) };
};

describe('Fichas por completar', () => {
    test('una ficha con todo no tiene avisos', () => {
        expect(findVinylIssues(stored())).toEqual([]);
    });

    test.each([
        ['Iberia, que no es ningún filtro', { genre: 'Iberia' }, ['genero']],
        ['Sin clasificar', { genre: 'Sin clasificar' }, ['genero']],
        ['sin portada, vídeo, álbum ni año', { coverUrl: null, youtubeVideoId: null, album: null, lastFmInfo: {} }, ['portada', 'video', 'album', 'anio']]
    ])('detecta %s', (_name, overrides, issues) => {
        expect(findVinylIssues(stored(overrides))).toEqual(issues);
    });
});

describe('Listado para el panel', () => {
    const vinyls = [
        stored(),
        stored({ _id: 'disco-2', artist: 'Rocío Márquez', title: 'La Marca', genre: 'Iberia' }),
        stored({ _id: 'disco-3', artist: 'Rocío Márquez', title: 'El primer rayo de luz (Tangos)', genre: 'Sin clasificar', coverUrl: null })
    ];

    test('cuenta el total y las fichas por completar aunque se filtre', async () => {
        const { service } = createFakes({ vinyls });

        const result = await service.listVinyls({ search: 'camaron' });

        expect(result).toMatchObject({ total: 3, incomplete: 2, genres: GENRE_LABELS });
        expect(result.vinyls.map(({ _id }) => _id)).toEqual(['disco-1']);
    });

    test('busca sin tildes ni mayúsculas y con las palabras en cualquier orden', async () => {
        const { service } = createFakes({ vinyls });

        expect((await service.listVinyls({ search: 'marca ROCIO' })).vinyls.map(({ title }) => title)).toEqual(['La Marca']);
    });

    test('pone primero los discos con ese título y después los que solo coinciden por el álbum', async () => {
        const { service } = createFakes({
            vinyls: [
                stored({ _id: 'a', artist: 'Bebo Valdés', title: 'Corazón loco', album: 'Lágrimas negras' }),
                stored({ _id: 'b', artist: 'Bebo Valdés', title: 'Lágrimas negras', album: 'Lágrimas negras' })
            ]
        });

        expect((await service.listVinyls({ search: 'lagrimas negras' })).vinyls.map(({ _id }) => _id)).toEqual(['b', 'a']);
    });

    test('puede mostrar solo las fichas por completar, por orden alfabético', async () => {
        const { service } = createFakes({ vinyls });

        const { vinyls: result } = await service.listVinyls({ onlyIncomplete: true });

        expect(result.map(({ title, issues }) => [title, issues])).toEqual([
            ['El primer rayo de luz (Tangos)', ['genero', 'portada']],
            ['La Marca', ['genero']]
        ]);
    });
});

describe('Alta de un disco', () => {
    test('normaliza la ficha y la marca como revisada', async () => {
        const { service, vinylRepository } = createFakes();

        const created = await service.createVinyl({ ...INPUT, title: '  La   Marca ' });

        expect(vinylRepository.create).toHaveBeenCalledWith(expect.objectContaining({
            title: 'La Marca',
            catalogKey: 'rocio-marquez::la-marca',
            youtubeVideoId: 'D6VcCK9qaCc',
            curatedAt: NOW,
            lastFmInfo: { album: 'Tercer Cielo', published: '2022' }
        }));
        expect(created).toMatchObject({ title: 'La Marca', year: 2022, issues: [], playable: true });
    });

    test('guarda el enlace y la duración del resultado de iTunes elegido', async () => {
        const { service, vinylRepository } = createFakes();

        await service.createVinyl({
            ...INPUT,
            source: { id: 'itunes:song:1618050312', url: 'https://music.apple.com/es/album/la-marca/1?i=2&uo=4', duration: 181000, tags: ['Iberia'] }
        });

        expect(vinylRepository.create.mock.calls[0][0].lastFmInfo).toMatchObject({
            mbid: 'itunes:song:1618050312',
            url: 'https://music.apple.com/es/album/la-marca/1?i=2',
            duration: 181000,
            published: '2022'
        });
    });

    test.each([
        'https://www.youtube.com/watch?v=D6VcCK9qaCc&t=30s',
        'https://music.youtube.com/watch?v=D6VcCK9qaCc',
        'https://www.youtube.com/embed/D6VcCK9qaCc',
        'https://www.youtube.com/shorts/D6VcCK9qaCc',
        ' D6VcCK9qaCc '
    ])('acepta el vídeo como %s', async (youtube) => {
        const { service } = createFakes();
        expect((await service.createVinyl({ ...INPUT, youtube })).youtubeVideoId).toBe('D6VcCK9qaCc');
    });

    test.each([
        ['sin título', { title: ' ' }],
        ['sin artista', { artist: undefined }],
        ['un título sin letras ni números', { title: '¿?' }],
        ['un título demasiado largo', { title: 'a'.repeat(201) }],
        ['una portada que no es http', { coverUrl: 'javascript:alert(1)' }],
        ['un vídeo que no es de YouTube', { youtube: 'https://vimeo.com/12345' }],
        ['un género que no es ningún filtro', { genre: 'Iberia' }],
        ['un año imposible', { year: 2031 }],
        ['un año que no es un número', { year: 'dos mil' }],
        ['un origen que no es iTunes', { source: { id: 'itunes:song:1', url: 'https://example.com/x' } }],
        ['un identificador de iTunes inventado', { source: { id: 'otro:1', url: null } }]
    ])('rechaza %s', async (_name, overrides) => {
        const { service, vinylRepository } = createFakes();

        await expect(service.createVinyl({ ...INPUT, ...overrides })).rejects.toBeInstanceOf(ArchivoValidationError);
        expect(vinylRepository.create).not.toHaveBeenCalled();
    });

    test('reconoce un disco repetido aunque cambien tildes, mayúsculas y espacios', async () => {
        const { service, vinylRepository } = createFakes();

        await expect(service.createVinyl({ ...INPUT, artist: 'CAMARON de la isla', title: ' volando  VOY ' }))
            .rejects.toMatchObject({ name: 'VinylDuplicateError', vinyl: { _id: 'disco-1' } });
        expect(vinylRepository.create).not.toHaveBeenCalled();
    });

    test('dos altas simultáneas del mismo disco dejan solo una', async () => {
        const { service } = createFakes();

        const results = await Promise.allSettled([service.createVinyl(INPUT), service.createVinyl(INPUT)]);

        expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
        expect(results.find(({ status }) => status === 'rejected').reason).toBeInstanceOf(VinylDuplicateError);
    });
});

describe('Edición de un disco', () => {
    const EDIT = { title: 'Volando voy', artist: 'Camarón de la Isla', album: 'La leyenda del tiempo', genre: 'Flamenco', year: 1979, youtube: 'aaaaaaaaaaa', coverUrl: null };

    test('conserva los datos del proveedor y lleva el cambio a El Velo', async () => {
        const { service, vinylRepository, onVinylUpdated } = createFakes({
            vinyls: [stored({ lastFmInfo: { ...stored().lastFmInfo, published: '12 Mar 1979, 00:00' } })]
        });

        const result = await service.updateVinyl('disco-1', EDIT);

        expect(vinylRepository.updateById.mock.calls[0][1].lastFmInfo).toMatchObject({
            mbid: 'itunes:song:1442731517', duration: 205000, published: '12 Mar 1979, 00:00'
        });
        expect(result).toMatchObject({ vinyl: { youtubeVideoId: 'aaaaaaaaaaa', issues: ['portada'] }, updatedTracks: 2 });
        expect(onVinylUpdated).toHaveBeenCalledWith(expect.objectContaining({ _id: 'disco-1', youtubeVideoId: 'aaaaaaaaaaa' }));
    });

    test('recalcula la clave al cambiar el título', async () => {
        const { service, vinylRepository } = createFakes();

        await service.updateVinyl('disco-1', { ...EDIT, title: 'Volando voy (directo)' });

        expect(vinylRepository.updateById.mock.calls[0][1].catalogKey).toBe('camaron-de-la-isla::volando-voy-directo');
    });

    test('un género suelto que ya estaba guardado no impide corregir lo demás', async () => {
        const { service } = createFakes({ vinyls: [stored({ genre: 'Iberia' })] });

        expect((await service.updateVinyl('disco-1', { ...EDIT, genre: 'Iberia' })).vinyl.genre).toBe('Iberia');
    });

    test('no deja que un disco tome el nombre de otro', async () => {
        const { service, onVinylUpdated } = createFakes({ vinyls: [stored(), stored({ _id: 'disco-2', title: 'Soy gitano' })] });

        await expect(service.updateVinyl('disco-2', EDIT)).rejects.toBeInstanceOf(VinylDuplicateError);
        expect(onVinylUpdated).not.toHaveBeenCalled();
    });

    test('avisa si el disco ya no existe', async () => {
        await expect(createFakes().service.updateVinyl('otro', EDIT)).rejects.toBeInstanceOf(ArchivoNotFoundError);
    });
});

describe('Borrado de un disco', () => {
    test('borra directamente un disco que nadie usa', async () => {
        const { service, vinylRepository } = createFakes();

        expect((await service.deleteVinyl('disco-1')).references).toEqual({ velo: 0, diario: 0, muro: 0 });
        expect(vinylRepository.deleteById).toHaveBeenCalledWith('disco-1');
    });

    test.each(['velo', 'diario', 'muro'])('si está en uso en %s, pide confirmarlo', async (place) => {
        const { service, vinylRepository } = createFakes({ references: { [place]: 3 } });

        await expect(service.deleteVinyl('disco-1')).rejects.toBeInstanceOf(VinylInUseError);
        await expect(service.deleteVinyl('disco-1')).rejects.toMatchObject({ references: { [place]: 3 } });
        expect(vinylRepository.deleteById).not.toHaveBeenCalled();

        await service.deleteVinyl('disco-1', { acceptReferences: true });
        expect(vinylRepository.deleteById).toHaveBeenCalledTimes(1);
    });
});

describe('Búsqueda en iTunes', () => {
    const candidate = (overrides = {}) => ({
        title: 'Volando voy',
        artist: 'Camarón de la Isla',
        album: 'La leyenda del tiempo',
        coverUrl: 'https://is1-ssl.mzstatic.com/portada/600x600bb.jpg',
        genre: 'Flamenco',
        lastFmInfo: { mbid: 'itunes:song:1', url: 'https://music.apple.com/es/album/1', published: '1979', duration: 205000, tags: ['Flamenco'] },
        ...overrides
    });

    test('devuelve los campos del formulario y marca los que ya están', async () => {
        const { service, itunes } = createFakes();
        itunes.searchCatalog.mockResolvedValue([candidate(), candidate({ title: 'Otra' })]);

        const results = await service.searchStore({ term: ' camarón ' });

        expect(itunes.searchCatalog).toHaveBeenCalledWith({ term: 'camarón', type: 'song' });
        expect(results[0]).toEqual({
            title: 'Volando voy',
            artist: 'Camarón de la Isla',
            album: 'La leyenda del tiempo',
            coverUrl: 'https://is1-ssl.mzstatic.com/portada/600x600bb.jpg',
            year: 1979,
            genre: 'Flamenco',
            storeGenre: 'Flamenco',
            source: { id: 'itunes:song:1', url: 'https://music.apple.com/es/album/1', duration: 205000, tags: ['Flamenco'] },
            inCatalog: true
        });
        expect(results[1].inCatalog).toBe(false);
    });

    test('un género de iTunes que no es ningún filtro queda sin clasificar', async () => {
        const { service, itunes } = createFakes();
        itunes.searchCatalog.mockResolvedValue([candidate({
            genre: 'Banda Sonora', lastFmInfo: { ...candidate().lastFmInfo, tags: ['Banda sonora'] }
        })]);

        expect((await service.searchStore({ term: 'cine', type: 'album' }))[0])
            .toMatchObject({ genre: 'Sin clasificar', storeGenre: 'Banda sonora' });
        expect(itunes.searchCatalog).toHaveBeenCalledWith({ term: 'cine', type: 'album' });
    });

    test.each([undefined, '', ' a ', 'a'.repeat(201)])('no consulta iTunes con «%s»', async (term) => {
        const { service, itunes } = createFakes();

        await expect(service.searchStore({ term })).rejects.toBeInstanceOf(ArchivoValidationError);
        expect(itunes.searchCatalog).not.toHaveBeenCalled();
    });
});
