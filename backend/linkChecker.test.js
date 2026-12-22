const { createLinkChecker, titleMatches, REASONS } = require('./linkChecker');

const VINYL = {
    _id: 'd1', title: 'Volando voy', artist: 'Camarón de la Isla', youtubeVideoId: '185796I1VWk', coverUrl: 'https://example.com/a.jpg'
};
const oembed = (title = 'Camarón De La Isla - Volando Voy') => new Response(JSON.stringify({ title }), { status: 200 });
const image = (type = 'image/jpeg') => new Response(null, { status: 200, headers: { 'Content-Type': type } });
const status = (code) => new Response('x', { status: code });

let clock;
let video;
let cover;
let fetch;
let checker;

beforeEach(() => {
    clock = 1000;
    video = jest.fn(async () => oembed());
    cover = jest.fn(async () => image());
    fetch = jest.fn((url, options) => (String(url).startsWith('https://www.youtube.com/oembed') ? video : cover)(url, options));
    checker = createLinkChecker({ fetch, now: () => clock, wait: async () => {} });
});

const check = async (overrides = {}, options) => checker.checkAll([{ ...VINYL, ...overrides }], options);

describe('Vídeos', () => {
    test('un vídeo disponible no deja ninguna incidencia', async () => {
        expect(await check()).toMatchObject({ total: 1, videos: 1, covers: 1, failures: 0, warnings: 0, unchecked: 0, issues: [] });

        const url = new URL(video.mock.calls[0][0]);
        expect(url.searchParams.get('url')).toBe('https://www.youtube.com/watch?v=185796I1VWk');
        expect(url.searchParams.has('key')).toBe(false);
    });

    test.each([
        [400, 'video_no_existe'],
        [404, 'video_no_existe'],
        [401, 'video_no_incrustable'],
        [403, 'video_privado']
    ])('un %s de YouTube es un fallo: %s', async (code, reason) => {
        video.mockImplementation(async () => status(code));

        const report = await check();
        expect(report.failures).toBe(1);
        expect(report.issues).toEqual([
            { vinylId: 'd1', title: 'Volando voy', artist: 'Camarón de la Isla', link: 'video', level: 'fallo', reason, detail: null }
        ]);
        expect(video).toHaveBeenCalledTimes(1);
    });

    test('un título que no se parece es un aviso, no un fallo', async () => {
        video.mockImplementation(async () => oembed('Bebo Valdés & Diego El Cigala - Inolvidable'));

        const report = await check({ title: 'Lágrimas Negras' });
        expect([report.failures, report.warnings]).toEqual([0, 1]);
        expect(report.issues[0]).toMatchObject({ level: 'aviso', reason: 'video_otro_titulo', detail: 'Bebo Valdés & Diego El Cigala - Inolvidable' });
    });

    test('un identificador mal formado no llega a YouTube', async () => {
        expect((await check({ youtubeVideoId: 'mal' })).issues[0].reason).toBe('video_no_valido');
        expect(video).not.toHaveBeenCalled();
    });

    test.each([
        ['un corte de red', async () => { throw new TypeError('fetch failed'); }],
        ['un 429', async () => status(429)],
        ['un 503', async () => status(503)]
    ])('%s se reintenta y, si sigue igual, queda sin comprobar', async (_name, answer) => {
        video.mockImplementation(answer);

        expect(await check()).toMatchObject({ failures: 0, unchecked: 1, issues: [{ level: 'sin_comprobar', reason: 'video_sin_respuesta' }] });
        expect(video).toHaveBeenCalledTimes(2);
    });

    test('si el reintento responde, no hay incidencia', async () => {
        video.mockImplementationOnce(async () => status(500));
        expect((await check()).issues).toEqual([]);
    });

    test('una respuesta que no es JSON no se da por buena', async () => {
        video.mockImplementation(async () => new Response('<html>', { status: 200 }));
        expect((await check()).issues[0]).toMatchObject({ level: 'sin_comprobar', reason: 'video_sin_respuesta' });
    });
});

describe('Portadas', () => {
    test('pide solo las cabeceras', async () => {
        await check();
        expect(cover.mock.calls[0][1].method).toBe('HEAD');
    });

    test.each([404, 410, 500])('un %s es un fallo y dice el estado', async (code) => {
        cover.mockImplementation(async () => status(code));
        expect((await check()).issues[0]).toMatchObject({ link: 'portada', level: 'fallo', reason: 'portada_no_disponible', detail: `Estado ${code}` });
    });

    test('si el servidor no admite HEAD, repite con GET', async () => {
        cover.mockImplementation(async (_url, { method }) => (method === 'HEAD' ? status(405) : image()));
        expect((await check()).issues).toEqual([]);
        expect(cover.mock.calls.map(([, { method }]) => method)).toEqual(['HEAD', 'GET']);
    });

    test('una página web en lugar de una imagen es un fallo', async () => {
        cover.mockImplementation(async () => image('text/html; charset=utf-8'));
        expect((await check()).issues[0]).toMatchObject({ level: 'fallo', reason: 'portada_no_es_imagen' });
    });

    test('sin respuesta queda sin comprobar', async () => {
        cover.mockImplementation(async () => { throw new TypeError('fetch failed'); });
        expect((await check()).issues[0]).toMatchObject({ link: 'portada', level: 'sin_comprobar' });
    });

    test.each([
        'http://169.254.169.254/latest', 'http://localhost:8080/a.jpg', 'http://metadata.google.internal/a', 'http://[::1]/a.jpg',
        'http://servidor/a.jpg', 'file:///etc/passwd', 'no es una url'
    ])('no hace ninguna petición a «%s»', async (coverUrl) => {
        expect((await check({ coverUrl })).issues[0]).toMatchObject({ level: 'fallo', reason: 'portada_no_valida' });
        expect(cover).not.toHaveBeenCalled();
    });
});

describe('Informe', () => {
    test('un disco sin vídeo o sin portada no cuenta como enlace roto', async () => {
        expect(await check({ youtubeVideoId: null, coverUrl: null })).toMatchObject({ total: 1, videos: 0, covers: 0, issues: [] });
        expect(fetch).not.toHaveBeenCalled();
    });

    test('ordena primero los fallos, después los avisos y al final lo que no se pudo comprobar', async () => {
        video.mockImplementation(async (url) => {
            const id = new URL(new URL(url).searchParams.get('url')).searchParams.get('v');
            return { aaaaaaaaaaa: status(503), bbbbbbbbbbb: oembed('Otra cosa'), ccccccccccc: status(404) }[id];
        });
        const report = await checker.checkAll(['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc']
            .map((youtubeVideoId) => ({ ...VINYL, youtubeVideoId, coverUrl: null })));

        expect(report.issues.map(({ level }) => level)).toEqual(['fallo', 'aviso', 'sin_comprobar']);
    });

    test('no pasa de seis peticiones a la vez', async () => {
        let open = 0;
        let peak = 0;
        video.mockImplementation(async () => {
            open += 1;
            peak = Math.max(peak, open);
            await new Promise((resolve) => setImmediate(resolve));
            open -= 1;
            return oembed();
        });
        const report = await checker.checkAll(Array.from({ length: 40 }, () => ({ ...VINYL, coverUrl: null })));

        expect([report.videos, peak]).toEqual([40, 6]);
    });

    test('al agotarse el tiempo, lo que falta queda sin comprobar', async () => {
        video.mockImplementation(async () => { clock += 600; return oembed(); });
        checker = createLinkChecker({ fetch, now: () => clock, wait: async () => {}, concurrency: 1 });
        const report = await checker.checkAll(Array.from({ length: 4 }, () => ({ ...VINYL, coverUrl: null })), { budgetMs: 1000 });

        expect(video).toHaveBeenCalledTimes(2);
        expect(report).toMatchObject({ videos: 4, failures: 0, unchecked: 2 });
    });

    test('cada motivo tiene su texto', () => {
        expect(Object.values(REASONS).every((text) => /^(El|La|YouTube) .+[^.]$/.test(text))).toBe(true);
    });
});

test('compara los títulos igual que el probador del panel', () => {
    const panel = require('./frontend/js/youtubeTester.js').titleMatches;
    const cases = [
        ['Camarón De La Isla - Volando Voy (Remastered)', 'Volando voy'], ['Rocío Márquez - Luz De Luna', 'El primer rayo de luz (Tangos)'],
        ['Inolvidable', 'Lágrimas negras'], ['Niño de Elche - (O)', '(O)'], ['', 'La Marca'], ['Crîtto de lâ Nabahâ', 'Crîtto de lâ Nabahâ']
    ];

    expect(cases.map((names) => titleMatches(...names))).toEqual(cases.map((names) => panel(...names)));
    expect(cases.map((names) => titleMatches(...names))).toEqual([true, false, false, true, false, true]);
});
