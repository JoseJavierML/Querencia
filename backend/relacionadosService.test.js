const { createRelacionadosService, LIMITES } = require('./relacionadosService');
const { ArchivoNotFoundError, ArchivoValidationError } = require('./archivoErrors');

const idOf = (number) => number.toString(16).padStart(24, '0');
const vinyl = (number, artist, title, published, overrides = {}) => ({
    _id: idOf(number),
    artist,
    title,
    genre: 'Flamenco',
    youtubeVideoId: 'abc123DEF45',
    lastFmInfo: { published },
    ...overrides
});

const relatedTo = async (vinyls, number = 1) => (
    createRelacionadosService({ vinylRepository: { findAll: async () => vinyls } }).getRelated(idOf(number))
);
const titles = ({ relacionados }, tipo) => (
    relacionados.filter((relation) => !tipo || relation.tipo === tipo).map(({ disco }) => disco.title)
);
const reasons = ({ relacionados }, index = 0) => relacionados[index].motivos.map(({ tipo, texto }) => `${tipo}: ${texto}`);

describe('Discos relacionados', () => {
    test('exige el repositorio', () => {
        expect(() => createRelacionadosService({})).toThrow('vinylRepository es obligatorio');
    });

    test('distingue el identificador mal escrito del que no existe', async () => {
        const findAll = jest.fn(async () => [vinyl(1, 'Triana', 'En el lago', '1975')]);
        const service = createRelacionadosService({ vinylRepository: { findAll } });

        await expect(service.getRelated('no-es-un-id')).rejects.toBeInstanceOf(ArchivoValidationError);
        await expect(service.getRelated(undefined)).rejects.toBeInstanceOf(ArchivoValidationError);
        expect(findAll).not.toHaveBeenCalled();
        await expect(service.getRelated(idOf(9))).rejects.toBeInstanceOf(ArchivoNotFoundError);
    });

    test('un vínculo documentado lleva su fuente y sus coincidencias van aparte, como afinidad', async () => {
        const result = await relatedTo([
            vinyl(1, 'Camarón de la Isla', 'Volando voy', '1979-07-26'),
            vinyl(2, 'Paco de Lucía', 'Río Ancho', '1976-01-01')
        ]);

        expect(result.disco).toMatchObject({ _id: idOf(1), title: 'Volando voy', year: 1979 });
        expect(result.relacionados).toHaveLength(1);
        expect(result.relacionados[0].tipo).toBe('documentado');
        expect(result.relacionados[0].motivos[0]).toEqual({
            tipo: 'documentado',
            clase: 'colaboracion',
            texto: 'Grabaron nueve discos juntos entre 1969 y 1977.',
            fuente: expect.stringMatching(/^https:/)
        });
        expect(reasons(result).slice(1)).toEqual([
            'afinidad: género (Flamenco)', 'afinidad: década de 1970', 'afinidad: procedencia (Cádiz)'
        ]);
        expect(result.relacionados[0].motivos.slice(1).every(({ fuente }) => fuente === null)).toBe(true);
    });

    test('coincidir en género y época nunca se presenta como un vínculo documentado', async () => {
        const result = await relatedTo([
            vinyl(1, 'Peret', 'Canta y sé feliz', '1974', { genre: 'Pop' }),
            vinyl(2, 'Los Chichos', 'Quiero ser libre', '1973', { genre: 'Pop' })
        ]);

        expect(result.relacionados[0].tipo).toBe('afinidad');
        expect(result.relacionados[0].motivos.map(({ tipo }) => tipo)).toEqual(['afinidad', 'afinidad']);
    });

    test('hacen falta dos coincidencias, y un dato que falta no coincide con otro que falta', async () => {
        const unknown = { genre: null, lastFmInfo: undefined };
        expect(titles(await relatedTo([
            vinyl(1, 'Artista A', 'Uno', null, unknown),
            vinyl(2, 'Artista B', 'Dos', null, unknown),
            vinyl(3, 'Artista C', 'Tres', '1990')
        ]))).toEqual([]);

        expect(titles(await relatedTo([
            vinyl(1, 'Artista A', 'Uno', '1990'),
            vinyl(2, 'Artista B', 'Solo el género', '1950'),
            vinyl(3, 'Artista C', 'Género y década', '1999')
        ]))).toEqual(['Género y década']);
    });

    test('la época cercana cuenta entre décadas distintas, hasta cinco años', async () => {
        const result = await relatedTo([
            vinyl(1, 'Artista A', 'Base', '1999'),
            vinyl(2, 'Artista B', 'Cinco años', '2004'),
            vinyl(3, 'Artista C', 'Seis años', '2005')
        ]);

        expect(titles(result)).toEqual(['Cinco años']);
        expect(reasons(result)).toContain('afinidad: época (1999 y 2004)');
    });

    test('la etiqueta de la tienda sirve de estilo si dice algo más que el género', async () => {
        const tagged = (published, tag) => ({ genre: 'Pop', lastFmInfo: { published, tags: [tag] } });
        const result = await relatedTo([
            vinyl(1, 'Artista A', 'Base', null, tagged('1990', 'Pop en español')),
            vinyl(2, 'Artista B', 'Mismo estilo', null, tagged('2020', 'Pop en Español')),
            vinyl(3, 'Artista C', 'Solo pop', null, tagged('2020', 'Pop'))
        ]);

        expect(titles(result)).toEqual(['Mismo estilo']);
        expect(reasons(result)).toEqual(['afinidad: género (Pop)', 'afinidad: estilo (Pop en español)']);
    });

    test('compartir a uno de los artistas es otro tipo, y no se confunde con un vínculo', async () => {
        const result = await relatedTo([
            vinyl(1, 'Michel Camilo & Tomatito', 'La vacilona', '2000'),
            vinyl(2, 'Tomatito', 'Barrio negro', '1991')
        ]);

        expect(result.relacionados[0].tipo).toBe('artista');
        expect(reasons(result)[0]).toBe('artista: También es de Tomatito.');
        expect(result.relacionados[0].motivos.some(({ tipo }) => tipo === 'documentado')).toBe(false);
    });

    test('quienes firman juntos un disco de El Archivo quedan unidos por ese disco', async () => {
        const result = await relatedTo([
            vinyl(1, 'La Tania', 'Uno', '2024'),
            vinyl(2, 'Yerai Cortés', 'Dos', '1980'),
            vinyl(3, 'La Tania & Yerai Cortés', 'Los almendros', '2024')
        ]);

        expect(titles(result, 'documentado')).toEqual(['Dos']);
        expect(result.relacionados[0].motivos[0]).toEqual({
            tipo: 'documentado', clase: 'colaboracion', texto: 'Firman juntos «Los almendros», en El Archivo.', fuente: null
        });
        expect(titles(result, 'artista')).toEqual(['Los almendros']);
    });

    test('ordena por tipo, después por coincidencias y por cercanía en el tiempo', async () => {
        const result = await relatedTo([
            vinyl(1, 'Camarón de la Isla', 'Base', '1979'),
            vinyl(2, 'Artista B', 'Afín lejano', '1971'),
            vinyl(3, 'Artista C', 'Afín cercano', '1978'),
            vinyl(4, 'Camarón de la Isla', 'Del mismo', '1989'),
            vinyl(5, 'Tomatito', 'Documentado sin más', '2010', { genre: 'Jazz' }),
            vinyl(6, 'Paco de Lucía', 'Documentado y afín', '1976')
        ]);

        expect(titles(result)).toEqual([
            'Documentado y afín', 'Documentado sin más', 'Del mismo', 'Afín cercano', 'Afín lejano'
        ]);
    });

    test('limita cada tipo y no repite artista entre los documentados ni entre los afines', async () => {
        const result = await relatedTo([
            vinyl(1, 'Camarón de la Isla', 'Base', '1979'),
            ...Array.from({ length: 6 }, (_, index) => vinyl(10 + index, 'Camarón de la Isla', `Propio ${index}`, '1979')),
            vinyl(20, 'Paco de Lucía', 'Río Ancho', '1976'),
            vinyl(21, 'Paco de Lucía', 'Zyryab', '1990'),
            ...Array.from({ length: 9 }, (_, index) => vinyl(30 + index, `Artista ${index}`, `Afín ${index}`, '1979')),
            vinyl(40, 'Artista 0', 'Otro del cero', '1979')
        ]);

        expect(titles(result, 'documentado')).toEqual(['Río Ancho']);
        expect(titles(result, 'artista')).toHaveLength(LIMITES.artista);
        expect(titles(result, 'afinidad')).toHaveLength(LIMITES.afinidad);
        expect(titles(result, 'afinidad')).not.toContain('Otro del cero');
    });

    test('el propio disco nunca aparece entre sus relacionados', async () => {
        const result = await relatedTo([vinyl(1, 'Triana', 'En el lago', '1975'), vinyl(2, 'Triana', 'Abre la puerta', '1975')]);

        expect(titles(result)).toEqual(['Abre la puerta']);
    });
});
