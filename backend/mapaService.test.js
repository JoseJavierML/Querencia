const { createMapaService } = require('./mapaService');

const vinyl = (id, artist, title, published, overrides = {}) => ({
    _id: id,
    artist,
    title,
    genre: 'Flamenco',
    youtubeVideoId: 'abc123DEF45',
    lastFmInfo: { published },
    ...overrides
});

const VINYLS = [
    vinyl('1', 'Camarón de la Isla', 'Volando voy', '1979-07-26'),
    vinyl('2', 'Niña Pastori', 'Cai', '2000-01-01'),
    vinyl('3', 'Michel Camilo & Tomatito', 'La vacilona', '2000-02-21', { genre: 'Jazz' }),
    vinyl('4', 'Bebo Valdés', 'Corazón loco', '2003-05-22', { genre: 'Jazz' }),
    vinyl('5', 'Elbicho', 'De los malos', '2003-06-13'),
    vinyl('6', 'Artista desconocido', 'Sin ficha', null, { genre: null, youtubeVideoId: null, lastFmInfo: undefined })
];

const getMap = (vinyls = VINYLS) => createMapaService({
    vinylRepository: { findAll: jest.fn(async () => vinyls) }
}).getMap();

describe('Servicio de El Mapa', () => {
    test('exige el repositorio', () => {
        expect(() => createMapaService({})).toThrow('vinylRepository es obligatorio');
    });

    test('reparte cada disco en España, fuera o sin ubicar, y las tres partes suman el total', async () => {
        const map = await getMap();

        expect(map).toMatchObject({ total: 6, ubicados: 3, fueraDeEspana: 1, sinUbicar: 2 });
        expect(map.ubicados + map.fueraDeEspana + map.sinUbicar).toBe(map.total);
    });

    test('los discos sin procedencia confirmada no aparecen en ningún territorio', async () => {
        const { discos, territorios } = await getMap();

        expect(discos.filter(({ territorios: places }) => places.length === 0).map(({ _id }) => _id)).toEqual(['5', '6']);
        expect(territorios.flatMap(({ artistas }) => artistas.map(({ nombre }) => nombre))).not.toContain('Elbicho');
    });

    test('agrupa por provincia con su recuento, sus años y la fuente de cada artista', async () => {
        const { territorios } = await getMap();
        const [cadiz] = territorios;

        expect(cadiz).toMatchObject({
            id: 'cadiz', nombre: 'Cádiz', comunidad: 'Andalucía', extranjero: false, total: 2, desde: 1979, hasta: 2000
        });
        expect(cadiz.artistas.map(({ nombre }) => nombre)).toEqual(['Camarón de la Isla', 'Niña Pastori']);
        expect(cadiz.artistas[0]).toEqual({
            nombre: 'Camarón de la Isla',
            municipio: 'San Fernando',
            vinculo: 'nacimiento',
            fuente: expect.stringMatching(/^https:\/\/es\.wikipedia\.org\//)
        });
        expect(territorios.find(({ id }) => id === 'cuba')).toMatchObject({ extranjero: true, lat: null, lon: null });
    });

    test('una colaboración cuenta en cada territorio, pero una sola vez en el total', async () => {
        const { discos, territorios, total } = await getMap([VINYLS[2]]);

        expect(total).toBe(1);
        expect(discos[0].territorios).toEqual(['republica-dominicana', 'almeria']);
        expect(territorios.map((territory) => territory.total)).toEqual([1, 1]);
    });

    test('dos artistas del mismo sitio no duplican el disco', async () => {
        const { territorios } = await getMap([vinyl('1', 'Los Delinqüentes & Tomasito', 'Camino del hoyo', '2010-10-18')]);

        expect(territorios).toHaveLength(1);
        expect(territorios[0]).toMatchObject({ id: 'cadiz', total: 1 });
        expect(territorios[0].artistas).toHaveLength(2);
    });

    test('el rango de años sale de las fichas; los discos sin fecha se cuentan aparte y van al final', async () => {
        const { anios, discos } = await getMap();

        expect(anios).toEqual({ desde: 1979, hasta: 2003, sinFecha: 1 });
        expect(discos.map(({ year }) => year)).toEqual([1979, 2000, 2000, 2003, 2003, null]);
    });

    test('con El Archivo vacío no inventa un rango', async () => {
        expect(await getMap([])).toEqual({
            total: 0,
            ubicados: 0,
            fueraDeEspana: 0,
            sinUbicar: 0,
            anios: { desde: null, hasta: null, sinFecha: 0 },
            territorios: [],
            discos: []
        });
    });
});
