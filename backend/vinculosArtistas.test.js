const { CLASES, VINCULOS, findLink } = require('./vinculosArtistas');
const { ORIGENES, SIN_CONFIRMAR } = require('./origenesArtistas');
const { slugify } = require('./archivoUtils');

const ARTISTS = [...ORIGENES.map(({ artista }) => artista), ...Object.keys(SIN_CONFIRMAR)];

describe('Vínculos documentados entre artistas', () => {
    test('cada línea une a dos artistas conocidos, con su clase y una frase completa', () => {
        const invalid = VINCULOS.filter(({ artistas: [left, right], clase, texto }) => !(
            ARTISTS.includes(left) && ARTISTS.includes(right) && left !== right &&
            CLASES.includes(clase) &&
            texto.endsWith('.')
        ));

        expect(invalid).toEqual([]);
    });

    test('todos tienen una fuente que se puede abrir', () => {
        const invalid = VINCULOS.filter(({ artistas }) => new URL(findLink(...artistas).fuente).protocol !== 'https:');

        expect(invalid).toEqual([]);
    });

    test('la fuente es el artículo de uno de los dos o de alguien nombrado en la frase', () => {
        // Un vínculo citado en un artículo ajeno se revisa a mano: son pocos y están aquí a la vista.
        const elsewhere = VINCULOS
            .filter(({ artistas, texto, articulo }) => !artistas.includes(articulo) && !texto.includes(articulo))
            .map(({ artistas, articulo }) => `${artistas.join(' y ')} (${articulo})`);

        expect(elsewhere).toEqual([
            'Estrella Morente y Kiki Morente (Soleá Morente)',
            'Enrique Morente y Los Evangelistas (Los Planetas)',
            'Kiko Veneno y Pata Negra (Martirio)',
            'Los Delinqüentes y Muchachito Bombo Infierno (Kiko Veneno)',
            'Los Delinqüentes y Tomasito (Kiko Veneno)',
            'Muchachito Bombo Infierno y Tomasito (Kiko Veneno)',
            'Los Planetas y Los Evangelistas (Soleá Morente)',
            'Los Evangelistas y Soleá Morente (Los Planetas)',
            'Los Evangelistas y Carmen Linares (Los Planetas)'
        ]);
    });

    test('ninguna pareja se repite, tampoco al revés', () => {
        const pairs = VINCULOS.map(({ artistas }) => artistas.map(slugify).sort().join('|'));

        expect(pairs.filter((pair, index) => pairs.indexOf(pair) !== index)).toEqual([]);
    });

    test('se encuentra en cualquier orden y sin tildes, y no se inventa el que no consta', () => {
        const link = findLink('Camarón de la Isla', 'Paco de Lucía');

        expect(link).toEqual({
            clase: 'colaboracion',
            texto: 'Grabaron nueve discos juntos entre 1969 y 1977.',
            fuente: 'https://es.wikipedia.org/wiki/Camar%C3%B3n_de_la_Isla'
        });
        expect(findLink('paco de lucia', 'camaron de la isla')).toEqual(link);
        expect(findLink('Camarón de la Isla', 'Judeline')).toBeNull();
        expect(findLink('Camarón de la Isla', 'Camarón de la Isla')).toBeNull();
    });
});
