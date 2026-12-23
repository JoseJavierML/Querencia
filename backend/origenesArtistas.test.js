const { TERRITORIOS, ORIGENES, SIN_CONFIRMAR, splitArtists, findOrigins } = require('./origenesArtistas');
const { slugify } = require('./archivoUtils');
const { CATALOGO_VINILOS } = require('./scripts/catalogoVinilos');

const namesOf = (artist) => findOrigins(artist).map(({ artista }) => artista);

describe('Procedencia de los artistas', () => {
    test('cada línea lleva un territorio conocido, un vínculo válido y una fuente que se puede abrir', () => {
        const invalid = ORIGENES.filter(({ artista, territorio, municipio, vinculo, fuente }) => !(
            artista && TERRITORIOS[territorio] &&
            (municipio === null || (typeof municipio === 'string' && municipio.trim())) &&
            ['nacimiento', 'formacion'].includes(vinculo) &&
            new URL(fuente).protocol === 'https:'
        ));

        expect(invalid).toEqual([]);
    });

    test('ningún artista se repite ni está a la vez confirmado y sin confirmar', () => {
        const keys = [...ORIGENES.map(({ artista }) => artista), ...Object.keys(SIN_CONFIRMAR)].map(slugify);

        expect(keys.filter((key, index) => keys.indexOf(key) !== index)).toEqual([]);
    });

    test('las provincias tienen coordenadas dentro de España y los demás países no llevan punto', () => {
        Object.values(TERRITORIOS).forEach(({ nombre, extranjero, lat, lon }) => {
            const inSpain = lat > 35 && lat < 44 && lon > -9.5 && lon < 4.5;
            expect(`${nombre}: ${inSpain}`).toBe(`${nombre}: ${!extranjero}`);
        });
    });

    test('todo artista del catálogo está situado o consta por qué no', () => {
        const unknown = CATALOGO_VINILOS
            .map(({ artist }) => artist)
            .filter((artist) => findOrigins(artist).length === 0 && !SIN_CONFIRMAR[artist]);

        expect(unknown).toEqual([]);
    });

    test('reconoce el nombre sin tildes ni mayúsculas y no parte los que llevan «y»', () => {
        expect(namesOf('camaron de la isla')).toEqual(['Camarón de la Isla']);
        expect(namesOf('Lole y Manuel')).toEqual(['Lole y Manuel']);
    });

    test('una colaboración suma los orígenes de quienes firman, sin inventar el que falta', () => {
        expect(namesOf('Michel Camilo & Tomatito')).toEqual(['Michel Camilo', 'Tomatito']);
        expect(namesOf('C. Tangana, Niño de Elche & La Húngara')).toEqual(['C. Tangana', 'Niño de Elche']);
    });

    test('separa a quienes firman un disco, consten o no', () => {
        expect(splitArtists('C. Tangana, Niño de Elche & La Húngara')).toEqual(['C. Tangana', 'Niño de Elche', 'La Húngara']);
        expect(splitArtists('Lole y Manuel')).toEqual(['Lole y Manuel']);
        expect(splitArtists('  ')).toEqual([]);
        expect(splitArtists(null)).toEqual([]);
    });

    test.each([undefined, null, '', '   ', 'Artista que no está', 'Elbicho'])('sin dato no devuelve nada: %j', (artist) => {
        expect(findOrigins(artist)).toEqual([]);
    });
});
