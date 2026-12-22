const { CATALOGO_VINILOS } = require('./catalogoVinilos');
const { SEED_VINYLS } = require('./seedVinyls');
const { cargarCatalogo } = require('./cargarCatalogo');
const { Vinyl } = require('../vinylModel');
const { MAX_ARTIST_LENGTH, MAX_TITLE_LENGTH } = require('../archivoConstants');
const { buildCatalogKey, isValidYouTubeVideoId, normalizeForComparison } = require('../archivoUtils');

const repeated = (values) => values.filter((value, index) => values.indexOf(value) !== index);
const keyOf = ({ artist, title }) => buildCatalogKey(artist, title);

describe('Integridad del catálogo de El Archivo', () => {
    test('la ampliación añade más de 100 discos', () => {
        expect(CATALOGO_VINILOS.length).toBeGreaterThan(100);
    });

    test('cada disco tiene artista, título e identificadores válidos', () => {
        const invalid = CATALOGO_VINILOS.filter(({ artist, title, itunesId, youtubeVideoId }) => !(
            typeof artist === 'string' && artist.trim() === artist && artist && artist.length <= MAX_ARTIST_LENGTH &&
            typeof title === 'string' && title.trim() === title && title && title.length <= MAX_TITLE_LENGTH &&
            Number.isInteger(itunesId) && itunesId > 0 &&
            isValidYouTubeVideoId(youtubeVideoId)
        ));
        expect(invalid).toEqual([]);
    });

    test('no repite artista y título, ni dentro del lote ni con el poblado inicial', () => {
        expect(repeated([...SEED_VINYLS, ...CATALOGO_VINILOS].map(keyOf))).toEqual([]);
    });

    test('no asigna la misma canción de iTunes ni el mismo vídeo a dos discos', () => {
        expect(repeated(CATALOGO_VINILOS.map((disco) => disco.itunesId))).toEqual([]);
        expect(repeated(CATALOGO_VINILOS.map((disco) => disco.youtubeVideoId))).toEqual([]);
    });

    test('reparte los discos: ningún artista acumula más de cuatro', () => {
        const totals = CATALOGO_VINILOS.reduce((map, { artist }) => {
            const key = normalizeForComparison(artist);
            return map.set(key, (map.get(key) || 0) + 1);
        }, new Map());
        expect([...totals].filter(([, total]) => total > 4)).toEqual([]);
    });
});

describe('Carga de la ampliación', () => {
    const entries = [
        { artist: 'Camarón de la Isla', title: 'Volando voy', itunesId: 1, youtubeVideoId: 'aaaaaaaaaaa' },
        { artist: 'Triana', title: 'En el lago', itunesId: 2, youtubeVideoId: 'bbbbbbbbbbb' }
    ];
    const songs = [
        {
            wrapperType: 'track', kind: 'song', trackId: 1, artistName: 'Camarón de la Isla',
            trackName: 'Volando Voy (Rumba)', collectionName: 'La Leyenda del Tiempo',
            primaryGenreName: 'Flamenco', releaseDate: '1979-06-16T12:00:00Z', trackTimeMillis: 203000,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.jpg',
            trackViewUrl: 'https://music.apple.com/es/album/1?i=1&uo=4'
        },
        {
            wrapperType: 'track', kind: 'song', trackId: 2, artistName: 'Triana',
            trackName: 'En el lago', collectionName: 'El patio',
            primaryGenreName: 'Músicas del mundo', releaseDate: '1975-04-14T12:00:00Z', trackTimeMillis: 395000,
            artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/b/100x100bb.jpg',
            trackViewUrl: 'https://music.apple.com/es/album/2?i=2&uo=4'
        }
    ];

    // Repositorio en memoria con la misma restricción de clave única que MongoDB.
    const createRepository = (initial = []) => {
        const stored = initial.map((vinyl) => ({ ...vinyl }));
        return {
            stored,
            findAll: jest.fn(async () => stored.map((vinyl) => ({ ...vinyl }))),
            create: jest.fn(async (data) => {
                if (stored.some((vinyl) => vinyl.catalogKey === data.catalogKey)) {
                    throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
                }
                stored.push(data);
                return data;
            })
        };
    };
    const requestSongs = (results = songs) => jest.fn(async () => ({ results }));

    test('guarda la ficha de iTunes con el vídeo comprobado y pasa la validación del modelo', async () => {
        const vinylRepository = createRepository();

        const summary = await cargarCatalogo({
            vinylRepository, requestJson: requestSongs(), entries, aplicar: true
        });

        expect(summary.nuevos).toHaveLength(2);
        expect(vinylRepository.stored[0]).toMatchObject({
            artist: 'Camarón de la Isla',
            title: 'Volando voy',
            catalogKey: 'camaron-de-la-isla::volando-voy',
            album: 'La Leyenda del Tiempo',
            genre: 'Flamenco',
            youtubeVideoId: 'aaaaaaaaaaa',
            coverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/a/600x600bb.jpg',
            lastFmInfo: { mbid: 'itunes:song:1', published: '1979', duration: 203000 }
        });
        // «Músicas del mundo» debe caer en el género que ya existe, no en otro cajón.
        expect(vinylRepository.stored[1].genre).toBe('Músicas del mundo');
        await expect(new Vinyl(vinylRepository.stored[0]).validate()).resolves.toBeUndefined();
    });

    test('consulta iTunes una sola vez para todo el lote', async () => {
        const requestJson = requestSongs();
        await cargarCatalogo({ vinylRepository: createRepository(), requestJson, entries, aplicar: true });
        expect(requestJson).toHaveBeenCalledTimes(1);
        expect(new URL(requestJson.mock.calls[0][0]).searchParams.get('id')).toBe('1,2');
    });

    test('repetir la carga no duplica nada ni vuelve a consultar iTunes', async () => {
        const vinylRepository = createRepository();
        await cargarCatalogo({ vinylRepository, requestJson: requestSongs(), entries, aplicar: true });
        const requestJson = requestSongs();

        const summary = await cargarCatalogo({ vinylRepository, requestJson, entries, aplicar: true });

        expect(summary.nuevos).toEqual([]);
        expect(summary.existentes).toHaveLength(2);
        expect(vinylRepository.stored).toHaveLength(2);
        expect(requestJson).not.toHaveBeenCalled();
    });

    test('no toca un disco guardado aunque iTunes le diera otro título o artista', async () => {
        const previos = [
            { _id: 'x', artist: 'Camarón de la Isla', title: 'Volando Voy (Rumba)', catalogKey: 'camaron-de-la-isla::volando-voy-rumba' },
            { _id: 'y', artist: 'Triana & Otros', title: 'En el lago', catalogKey: 'triana-otros::en-el-lago', lastFmInfo: { mbid: 'itunes:song:2' } }
        ];
        const vinylRepository = createRepository(previos);

        const summary = await cargarCatalogo({
            vinylRepository, requestJson: requestSongs(), entries, aplicar: true
        });

        expect(summary.existentes).toHaveLength(2);
        expect(vinylRepository.create).not.toHaveBeenCalled();
        expect(vinylRepository.stored).toEqual(previos);
    });

    test('la simulación no guarda nada', async () => {
        const vinylRepository = createRepository();
        const summary = await cargarCatalogo({ vinylRepository, requestJson: requestSongs(), entries });
        expect(summary.nuevos).toHaveLength(2);
        expect(vinylRepository.create).not.toHaveBeenCalled();
    });

    test('descarta y avisa si iTunes no devuelve la canción o devuelve otra', async () => {
        const vinylRepository = createRepository();
        const summary = await cargarCatalogo({
            vinylRepository,
            requestJson: requestSongs([{ ...songs[0], trackName: 'Otra canción' }]),
            entries,
            aplicar: true
        });
        expect(summary.nuevos).toEqual([]);
        expect(summary.fallidos.map(({ disco }) => disco)).toEqual([
            'Camarón de la Isla — Volando voy',
            'Triana — En el lago'
        ]);
        expect(vinylRepository.create).not.toHaveBeenCalled();
    });
});
