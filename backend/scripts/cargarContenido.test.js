const { DEBATES, PISTAS } = require('./contenidoEditorial');
const { cargarDebates, cargarPistas } = require('./cargarContenido');
const { CATALOGO_VINILOS } = require('./catalogoVinilos');
const { SEED_VINYLS } = require('./seedVinyls');
const { createDebateService } = require('../debateService');
const { createVeloService, VeloDuplicateDateError } = require('../veloService');
const { buildCatalogKey } = require('../archivoUtils');
const { MAX_TITLE_LENGTH, MAX_CONTENT_LENGTH } = require('../debateConstants');
const { DAY_IN_MILLISECONDS } = require('../timeConstants');

const keyOf = ({ artist, title }) => buildCatalogKey(artist, title);
const repeated = (values) => values.filter((value, index) => values.indexOf(value) !== index);
const CATALOG_KEYS = new Set([...SEED_VINYLS, ...CATALOGO_VINILOS].map(keyOf));

describe('Contenido editorial', () => {
    test('los debates caben en El Muro, no se repiten y acaban con una pregunta', () => {
        expect(repeated(DEBATES.map(({ title }) => title))).toEqual([]);
        expect(DEBATES.filter(({ title, content }) => (
            title.length > MAX_TITLE_LENGTH || content.length > MAX_CONTENT_LENGTH || !content.endsWith('?')
        ))).toEqual([]);
    });

    test('todos los discos citados están en el catálogo comprobado', () => {
        const discs = [...DEBATES.map(({ vinyl }) => vinyl).filter(Boolean), ...PISTAS];
        expect(discs.filter((disc) => !CATALOG_KEYS.has(keyOf(disc)))).toEqual([]);
    });

    test('El Velo tiene una pista cada día del 22/12/2026 al 15/01/2027, sin repetir artista', () => {
        const start = Date.UTC(2026, 11, 22);
        expect(PISTAS.map(({ fecha }) => fecha)).toEqual(Array.from({ length: 25 }, (_, day) => (
            new Date(start + day * DAY_IN_MILLISECONDS).toISOString().slice(0, 10)
        )));
        expect(repeated(PISTAS.map(({ artist }) => artist))).toEqual([]);
    });

    test('El Muro no habla de una canción que va a sonar en El Velo', () => {
        const tracks = new Set(PISTAS.map(keyOf));
        expect(DEBATES.filter(({ vinyl }) => vinyl && tracks.has(keyOf(vinyl)))).toEqual([]);
    });
});

// Repositorios en memoria: las validaciones son las de los servicios reales.
const DISCS = [
    { _id: 'a'.repeat(24), artist: 'Triana', title: 'Abre la puerta', youtubeVideoId: 'aaaaaaaaaaa' },
    { _id: 'b'.repeat(24), artist: 'Peret', title: 'Canta y sé feliz', youtubeVideoId: 'bbbbbbbbbbb' },
    { _id: 'c'.repeat(24), artist: 'Buika', title: 'Mi niña Lola', youtubeVideoId: 'ccccccccccc' }
].map((disc) => ({ ...disc, catalogKey: keyOf(disc), coverUrl: `https://example.test/${disc.youtubeVideoId}.jpg` }));

const vinylRepository = {
    findByCatalogKey: async (key) => DISCS.find(({ catalogKey }) => catalogKey === key) || null,
    findById: async (id) => DISCS.find(({ _id }) => _id === id) || null
};
const userRepository = { findByEmail: async (email) => (email === 'admin@example.test' ? { _id: 'u1', email } : null) };

const createStore = (stored = []) => {
    const items = [...stored];
    return {
        items,
        findAll: async () => [...items],
        findByReleaseDate: async (date) => items.find(({ releaseDate }) => releaseDate.getTime() === date.getTime()) || null,
        create: jest.fn(async (data) => {
            items.push(data);
            return data;
        })
    };
};

describe('Carga de debates en El Muro', () => {
    const debates = [
        { title: 'Con disco', content: '¿Qué os parece?', vinyl: { artist: 'Triana', title: 'Abre la puerta' } },
        { title: 'Sin disco', content: '¿Y a vosotros?' }
    ];
    const cargar = (debateRepository, options = {}) => cargarDebates({
        debates,
        debateRepository,
        debateService: createDebateService({ debateRepository, userRepository, vinylRepository }),
        vinylRepository,
        authorEmail: 'admin@example.test',
        aplicar: true,
        ...options
    });

    test('en simulación cuenta lo que publicaría y no guarda nada', async () => {
        const store = createStore();
        const summary = await cargar(store, { aplicar: false });

        expect(summary.nuevos).toHaveLength(2);
        expect(store.create).not.toHaveBeenCalled();
    });

    test('publica con la portada y el vínculo del disco, y repetirla no añade nada', async () => {
        const store = createStore();
        await cargar(store);

        expect(store.items).toEqual([
            expect.objectContaining({
                title: 'Con disco', authorId: 'u1', isAnonymous: false,
                vinylId: DISCS[0]._id, coverImageUrl: DISCS[0].coverUrl
            }),
            expect.objectContaining({ title: 'Sin disco', authorId: 'u1', coverImageUrl: null })
        ]);

        const second = await cargar(store);
        expect(second).toEqual({ nuevos: [], existentes: ['Con disco', 'Sin disco'], fallidos: [] });
        expect(store.items).toHaveLength(2);
    });

    test('respeta un debate con el mismo título y no publica si falta su disco', async () => {
        const guardado = { title: 'SIN DISCO', content: 'Texto anterior' };
        const store = createStore([guardado]);
        const summary = await cargar(store, {
            debates: [debates[1], { ...debates[0], vinyl: { artist: 'Nadie', title: 'Nada' } }]
        });

        expect(summary.existentes).toEqual(['Sin disco']);
        expect(summary.fallidos).toEqual([{ elemento: 'Con disco', motivo: 'Nadie — Nada no está en El Archivo' }]);
        expect(store.items).toEqual([{ title: 'SIN DISCO', content: 'Texto anterior' }]);
    });
});

describe('Programación de El Velo', () => {
    const pistas = [
        { fecha: '2026-12-21', artist: 'Buika', title: 'Mi niña Lola' },
        { fecha: '2026-12-22', artist: 'Triana', title: 'Abre la puerta' },
        { fecha: '2026-12-23', artist: 'Peret', title: 'Canta y sé feliz' }
    ];
    const cargar = (veloRepository, options = {}) => cargarPistas({
        pistas,
        veloRepository,
        veloService: createVeloService({
            veloRepository,
            userRepository,
            vinylRepository,
            now: () => new Date('2026-12-22T10:00:00Z')
        }),
        vinylRepository,
        today: '2026-12-22',
        aplicar: true,
        ...options
    });

    test('en simulación separa las fechas pasadas y no guarda nada', async () => {
        const store = createStore();
        const summary = await cargar(store, { aplicar: false });

        expect(summary.nuevos).toEqual(['2026-12-22 · Triana — Abre la puerta', '2026-12-23 · Peret — Canta y sé feliz']);
        expect(summary.pasadas).toEqual(['2026-12-21 · Buika — Mi niña Lola']);
        expect(store.create).not.toHaveBeenCalled();
    });

    test('programa cada fecha a medianoche UTC con el vídeo del disco, y repetirla no añade nada', async () => {
        const store = createStore();
        await cargar(store);

        expect(store.items).toHaveLength(2);
        expect(store.items[0]).toEqual({
            releaseDate: new Date('2026-12-22T00:00:00.000Z'),
            audioUrl: 'https://www.youtube.com/watch?v=aaaaaaaaaaa',
            title: 'Abre la puerta',
            artist: 'Triana',
            coverUrl: DISCS[0].coverUrl,
            vinylId: DISCS[0]._id
        });

        const second = await cargar(store);
        expect(second.nuevos).toEqual([]);
        expect(second.existentes).toHaveLength(2);
        expect(store.items).toHaveLength(2);
    });

    test('no toca una fecha ocupada ni repite una canción que ya está en otra', async () => {
        const ocupada = { releaseDate: new Date('2026-12-22T00:00:00.000Z'), audioUrl: 'https://example.test/otra.mp3', title: 'Otra' };
        const sonada = { releaseDate: new Date('2026-11-05T00:00:00.000Z'), audioUrl: 'https://www.youtube.com/watch?v=bbbbbbbbbbb' };
        const store = createStore([ocupada, sonada]);
        const summary = await cargar(store);

        expect(summary.nuevos).toEqual([]);
        expect(summary.existentes).toEqual([
            '2026-12-22 · Triana — Abre la puerta (la fecha ya tiene pista)',
            '2026-12-23 · Peret — Canta y sé feliz (la canción ya está en El Velo)'
        ]);
        expect(store.create).not.toHaveBeenCalled();
        expect(store.items).toEqual([ocupada, sonada]);
    });

    test('si alguien ocupa la fecha mientras se carga, la respeta y sigue', async () => {
        const store = createStore();
        const createTrack = jest.fn()
            .mockRejectedValueOnce(new VeloDuplicateDateError())
            .mockResolvedValueOnce({});
        const summary = await cargar(store, { veloService: { createTrack } });

        expect(summary.existentes).toEqual(['2026-12-22 · Triana — Abre la puerta (la fecha ya tiene pista)']);
        expect(summary.nuevos).toEqual(['2026-12-23 · Peret — Canta y sé feliz']);
        expect(summary.fallidos).toEqual([]);
    });
});
