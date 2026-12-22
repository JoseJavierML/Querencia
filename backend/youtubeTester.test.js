/**
 * @jest-environment jsdom
 */
const { createYouTubeTester, parseYouTubeId, titleMatches } = require('./frontend/js/youtubeTester.js');

const ID = 'D6VcCK9qaCc';

describe('Identificador del vídeo', () => {
    test.each([
        ID,
        `  ${ID} `,
        `https://www.youtube.com/watch?v=${ID}&t=30s`,
        `https://music.youtube.com/watch?v=${ID}`,
        `https://m.youtube.com/watch?v=${ID}`,
        `youtu.be/${ID}?si=abc`,
        `https://www.youtube.com/embed/${ID}`,
        `https://www.youtube.com/shorts/${ID}`,
        `https://www.youtube-nocookie.com/embed/${ID}`
    ])('lo saca de «%s»', (value) => {
        expect(parseYouTubeId(value)).toBe(ID);
    });

    test.each(['', null, 'corto', 'https://vimeo.com/12345678901', `https://ejemplo.com/watch?v=${ID}`, 'https://www.youtube.com/@canal', 'https://www.youtube.com/watch'])(
        'no acepta «%s»',
        (value) => { expect(parseYouTubeId(value)).toBe(''); }
    );
});

describe('Coincidencia de títulos', () => {
    test.each([
        ['Camarón De La Isla - Volando Voy (Remastered)', 'Volando voy', true],
        ['Rocio Marquez - El Primer Rayo De Luz', 'El primer rayo de luz (Tangos)', true],
        ['Rocío Márquez - Luz De Luna', 'El primer rayo de luz (Tangos)', false],
        ['Inolvidable', 'Lágrimas negras', false],
        ['El cante flamenco | Rocío Márquez y Alfredo Lagos', 'La Marca', false],
        ['Niño de Elche - (O)', '(O)', true]
    ])('«%s» frente a «%s»: %s', (video, disc, expected) => {
        expect(titleMatches(video, disc)).toBe(expected);
    });
});

describe('Probador de vídeos', () => {
    let players;
    let frame;
    let status;
    const loadApi = async () => ({
        Player: class {
            constructor(host, options) {
                Object.assign(this, { host, options, destroy: jest.fn() });
                players.push(this);
            }
        }
    });
    const create = (options = {}) => createYouTubeTester({ frame, status, getDiscTitle: () => 'La Marca', loadApi, ...options });
    const play = (title, player = players.at(-1)) => player.options.events
        .onStateChange({ data: 1, target: { getVideoData: () => ({ title }) } });

    beforeEach(() => {
        players = [];
        frame = document.createElement('div');
        frame.hidden = true;
        status = document.createElement('p');
    });

    test('solo da por bueno el vídeo cuando empieza a sonar', async () => {
        const tester = create();

        await tester.test(`https://youtu.be/${ID}`);
        expect(players[0].options.videoId).toBe(ID);
        expect([tester.getResult().state, frame.hidden]).toEqual(['loading', false]);
        players[0].options.events.onReady();
        expect(tester.getResult().state).toBe('ready');
        play('Rocío Márquez, BRONQUIO - La Marca');

        expect(tester.getResult()).toEqual({ videoId: ID, state: 'ok' });
    });

    test('avisa si suena, pero parece otra canción', async () => {
        const tester = create();
        await tester.test(ID);
        play('El cante flamenco');

        expect(tester.getResult().state).toBe('warning');
        expect(status.textContent).toContain('«El cante flamenco»');
    });

    test.each([[100, /borrado o es privado/], [101, /fuera de YouTube/], [150, /fuera de YouTube/], [2, /identificador/], [999, /error 999/]])(
        'explica el error %i del reproductor',
        async (data, message) => {
            const tester = create();
            await tester.test(ID);
            players[0].options.events.onError({ data });

            expect(tester.getResult().state).toBe('error');
            expect(status.textContent).toMatch(message);
        }
    );

    test('un enlace no válido no llega a cargar el reproductor', async () => {
        const tester = create();
        await tester.test('https://vimeo.com/1');

        expect(tester.getResult()).toEqual({ videoId: '', state: 'error' });
        expect(players).toHaveLength(0);
    });

    test('la respuesta tardía de una prueba anterior no cambia la actual', async () => {
        const tester = create();
        await tester.test('aaaaaaaaaaa');
        await tester.test(ID);
        players[0].options.events.onError({ data: 100 });

        expect(players[0].destroy).toHaveBeenCalled();
        expect(tester.getResult()).toEqual({ videoId: ID, state: 'loading' });
    });

    test('si no carga la API de YouTube, no culpa al vídeo', async () => {
        const tester = create({ loadApi: async () => { throw new Error('sin red'); } });
        await tester.test(ID);

        expect(tester.getResult().state).toBe('idle');
        expect(status.textContent).toMatch(/conexión/);
    });
});
