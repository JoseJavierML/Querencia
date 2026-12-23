/**
 * @jest-environment jsdom
 */
// Los títulos escritos en las páginas acaban en punto y las cuatro vistas se llaman igual en
// todas partes (D-51 y D-52). Los títulos que vienen de la base de datos no se comprueban aquí.
const fs = require('fs');
const path = require('path');

const FRONTEND = path.join(__dirname, 'frontend');
const VIEWS = { 'muro.html': 'El Muro.', 'diario.html': 'El Diario.', 'velo.html': 'El Velo.', 'archivo.html': 'El Archivo.' };
const TITLES = {
    ...Object.fromEntries(Object.entries(VIEWS).map(([page, name]) => [page, `${name} | Querencia.`])),
    'admin.html': 'Administración. | Querencia.',
    'index.html': 'Querencia. | El refugio del oyente.',
    'offline.html': 'Sin conexión. | Querencia.'
};

const read = (page) => fs.readFileSync(path.join(FRONTEND, page), 'utf8');
const load = (page) => new DOMParser().parseFromString(read(page), 'text/html');
const textOf = (element) => element.textContent.trim();

describe('Títulos y nombres de las vistas', () => {
    test('se comprueban todas las páginas', () => {
        expect(fs.readdirSync(FRONTEND).filter((name) => name.endsWith('.html')).sort())
            .toEqual(Object.keys(TITLES).sort());
    });

    test.each(Object.entries(TITLES))('%s se titula «%s» y sus encabezados acaban en punto', (page, title) => {
        const document = load(page);
        const headings = [...document.querySelectorAll('h1, h2, h3')].map(textOf).filter(Boolean);

        expect(document.title).toBe(title);
        expect(headings.length).toBeGreaterThan(0);
        expect(headings.filter((heading) => !heading.endsWith('.'))).toEqual([]);
    });

    test.each(Object.entries(VIEWS))('%s tiene «%s» como encabezado principal', (page, name) => {
        expect(textOf(load(page).querySelector('h1'))).toBe(name);
    });

    test.each(Object.keys(TITLES).filter((page) => !['index.html', 'offline.html'].includes(page)))(
        'la navegación de %s nombra igual las cuatro vistas',
        (page) => {
            const links = [...load(page).querySelectorAll('.nav-links a')];

            expect(Object.fromEntries(links.map((link) => [link.getAttribute('href'), textOf(link)]))).toEqual(VIEWS);
        }
    );

    test('ningún texto conserva los nombres anteriores', () => {
        const scripts = fs.readdirSync(path.join(FRONTEND, 'js')).map((name) => `js/${name}`);

        for (const file of [...Object.keys(TITLES), ...scripts]) {
            // Los comentarios se quitan: «archivo» también puede ser allí un fichero.
            const source = read(file).replace(/^\s*\/\/.*$/gm, '');

            expect(`${file}: ${source.match(/Muro de Debates|Diario Íntimo|[Cc]ola del Velo|\b(?:en|de) el archivo\b|\bdel archivo\b/)}`)
                .toBe(`${file}: null`);
        }
    });
});
