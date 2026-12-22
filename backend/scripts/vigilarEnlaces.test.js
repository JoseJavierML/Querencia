const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readRepositoryVinyls, toMarkdown, showReport, isAlarming } = require('./vigilarEnlaces');

const issue = (overrides = {}) => ({
    vinylId: null, title: 'La Marca', artist: 'Rocío Márquez', link: 'video', level: 'fallo', reason: 'video_no_existe', detail: null, ...overrides
});
const report = (overrides = {}) => ({ total: 3, videos: 3, covers: 2, failures: 0, warnings: 0, unchecked: 0, issues: [], ...overrides });

test('lee el catálogo del repositorio con las portadas de iTunes', async () => {
    const requestJson = jest.fn(async () => ({
        results: [{
            wrapperType: 'track', kind: 'song', trackId: 1, trackName: 'Volando voy', artistName: 'Camarón', collectionName: 'La leyenda del tiempo',
            artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.jpg', primaryGenreName: 'Flamenco'
        }]
    }));
    const vinyls = await readRepositoryVinyls({
        requestJson,
        entries: [
            { artist: 'Camarón', title: 'Volando voy', itunesId: 1, youtubeVideoId: 'aaaaaaaaaaa' },
            { artist: 'Otra', title: 'Retirada', itunesId: 2, youtubeVideoId: 'bbbbbbbbbbb' }
        ]
    });

    expect(vinyls[0]).toMatchObject({ title: 'Volando voy', youtubeVideoId: 'aaaaaaaaaaa', coverUrl: expect.stringContaining('mzstatic.com') });
    expect(vinyls[1].coverUrl).toBeNull();
});

test('termina con error si hay fallos o si no se pudo comprobar la mayoría', () => {
    expect(isAlarming(report({ warnings: 3 }))).toBe(false);
    expect(isAlarming(report({ unchecked: 2 }))).toBe(false);
    expect(isAlarming(report({ failures: 1 }))).toBe(true);
    expect(isAlarming(report({ unchecked: 3 }))).toBe(true);
});

describe('Resumen', () => {
    test('separa los fallos de los avisos y dice dónde se corrigen', () => {
        const text = toMarkdown(report({
            failures: 1,
            warnings: 1,
            issues: [issue(), issue({ title: 'Lágrimas Negras', level: 'aviso', reason: 'video_otro_titulo', detail: 'Inolvidable' })]
        }), 'Catálogo del repositorio');

        expect(text).toContain('Catálogo del repositorio: 3 discos, 3 vídeos y 2 portadas.');
        expect(text).toContain('### Enlaces que fallan (1)');
        expect(text).toContain('| Lágrimas Negras | Rocío Márquez | video | El vídeo tiene otro título\\: Inolvidable |');
        expect(text).not.toContain('Sin comprobar (');
        expect(text).toContain('El Archivo → Editar');
    });

    test('un título de YouTube no puede meter enlaces, tablas ni HTML', () => {
        const text = toMarkdown(report({ warnings: 1, issues: [issue({ level: 'aviso', reason: 'video_otro_titulo', detail: 'a|b\n<img src=x> [clic](https://x.y) @alguien' })] }), 'Prueba');
        const [row] = text.split('\n').filter((line) => line.startsWith('| La Marca'));

        expect(row).toContain('a\\|b &lt;img src=x> \\[clic\\]\\(https\\://x.y\\) \\@alguien');
    });

    test('sin incidencias lo dice', () => {
        const lines = [];
        showReport(report(), 'Prueba', (line) => lines.push(line));
        expect(toMarkdown(report(), 'Prueba')).toContain('Todo responde bien.');
        expect(lines).toHaveLength(2);
    });
});

test('funciona sin dependencias instaladas, como en la tarea semanal', () => {
    // Copia solo el código, sin node_modules, y lo carga en otro proceso.
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'enlaces-'));
    try {
        const backend = path.join(__dirname, '..');
        fs.mkdirSync(path.join(folder, 'scripts'));
        ['', 'scripts'].forEach((part) => fs.readdirSync(path.join(backend, part))
            .filter((name) => name.endsWith('.js') && !name.endsWith('.test.js'))
            .forEach((name) => fs.copyFileSync(path.join(backend, part, name), path.join(folder, part, name))));

        const output = execFileSync(process.execPath, ['-e', "console.log(Object.keys(require('./scripts/vigilarEnlaces.js')).length)"], {
            cwd: folder, encoding: 'utf8', env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' }
        });
        expect(output.trim()).toBe('4');
    } finally {
        fs.rmSync(folder, { recursive: true, force: true });
    }
});
