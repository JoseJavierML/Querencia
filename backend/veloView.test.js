/**
 * @jest-environment jsdom
 */
const fs = require('fs');
const path = require('path');

jest.mock('./frontend/js/api.js', () => ({
    api: {
        obtenerVeloDelDia: jest.fn(),
        reflexionarVelo: jest.fn(),
        logout: jest.fn()
    }
}));

jest.mock('./frontend/js/youtubeApi.js', () => ({
    loadYouTubeApi: jest.fn()
}));

const PAGE_BODY = (() => {
    const html = fs.readFileSync(path.join(__dirname, 'frontend', 'velo.html'), 'utf8');
    const body = html.slice(html.indexOf('<body'), html.lastIndexOf('</body>'));
    return body
        .replace(/^<body[^>]*>/, '')
        .replace(/<script[\s\S]*?<\/script>/g, '');
})();

const flush = async (rounds = 4) => {
    for (let index = 0; index < rounds; index += 1) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const createYouTubeMock = () => {
    const PlayerState = { ENDED: 0, PLAYING: 1, PAUSED: 2 };

    class Player {
        constructor(host, options) {
            this.options = options;
            this.getIframe = () => null;
            this.getPlayerState = () => -1;
            this.playVideo = jest.fn();
            this.pauseVideo = jest.fn();
            this.destroy = jest.fn();
            setTimeout(() => options.events.onReady(), 0);
        }
    }

    return { Player, PlayerState };
};

const $ = (selector) => document.querySelector(selector);
const isShown = (id) => !document.getElementById(id).hidden;
const visibleStates = () => ['loadingState', 'emptyState', 'errorState', 'blindState', 'revealedState']
    .filter(isShown);

const LAST_LISTENED = {
    releaseDate: '2026-11-20T00:00:00.000Z',
    participated: true,
    title: 'Entre dos aguas',
    artist: 'Paco de Lucía',
    coverUrl: 'https://example.com/entre-dos-aguas.jpg',
    vinylId: 'vinilo-1',
    vinyl: {
        _id: 'vinilo-1',
        title: 'Entre dos aguas',
        artist: 'Paco de Lucía',
        coverUrl: null,
        youtubeVideoId: 'abc123DEF45',
        playable: true
    }
};

const REVEALED_TRACK = {
    _id: 'pista-1',
    releaseDate: '2026-12-02T00:00:00.000Z',
    audioUrl: 'https://example.com/pista.mp3',
    title: 'Volver',
    artist: 'Estrella Morente',
    coverUrl: null,
    participated: true,
    reflections: [
        { _id: 'r1', userId: 'u1', text: 'Una voz que vuelve', isMine: true },
        { _id: 'r2', userId: 'u2', text: '<b>Otra</b> escucha', isMine: false }
    ]
};

let api;

const setPointer = (fine) => {
    window.matchMedia = jest.fn((query) => ({
        matches: query === '(pointer: fine)' ? fine : false,
        media: query,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn()
    }));
};

const bootPage = async (response) => {
    jest.resetModules();
    document.body.innerHTML = PAGE_BODY;

    ({ api } = require('./frontend/js/api.js'));
    const { loadYouTubeApi } = require('./frontend/js/youtubeApi.js');
    loadYouTubeApi.mockResolvedValue(createYouTubeMock());

    if (response instanceof Error) {
        api.obtenerVeloDelDia.mockRejectedValue(response);
    } else {
        api.obtenerVeloDelDia.mockResolvedValue(response);
    }

    require('./frontend/js/velo.js');
    await flush();
};

const apiError = (status, message) => Object.assign(new Error(message), { status });

beforeAll(() => {
    window.scrollTo = jest.fn();
    HTMLMediaElement.prototype.load = jest.fn();
});

beforeEach(() => {
    setPointer(true);
});

afterEach(() => {
    jest.clearAllMocks();
});

describe('Vista de El Velo: entre entregas', () => {
    test('la carga empieza visible y la cabecera no promete una canción diaria', () => {
        document.body.innerHTML = PAGE_BODY;

        expect(isShown('loadingState')).toBe(true);
        expect(isShown('emptyState')).toBe(false);
        expect($('.page-header .eyebrow').textContent).toBe('Escucha ciega');
        // La cabecera se ve siempre, haya o no pista: no promete ni niega una frecuencia (D-54).
        expect($('.page-header .lede').textContent).not.toMatch(/al día|diari|cada día|semana|a su tiempo|no llega/i);
    });

    test('sin pieza ni historial muestra la pausa y los caminos para seguir escuchando', async () => {
        await bootPage({ resting: true, lastListening: null });

        expect(visibleStates()).toEqual(['emptyState']);
        expect($('#restHeading').textContent).toBe('El Velo descansa.');
        expect($('.rest-lede').textContent).toMatch(/no publica cada día, y es a propósito/);
        expect($('#emptyState').textContent).not.toMatch(/mañana/i);
        expect($('#restLast').hidden).toBe(true);

        const paths = [...document.querySelectorAll('.rest-path')];
        expect(paths.map((link) => link.getAttribute('href')))
            .toEqual(['archivo.html', 'diario.html', 'muro.html']);
        expect(paths.map((link) => link.querySelector('.rest-path-name').textContent))
            .toEqual(['El Archivo.', 'El Diario.', 'El Muro.']);
    });

    test('mantiene velada la última pieza si el usuario no la escuchó', async () => {
        await bootPage({
            resting: true,
            lastListening: { releaseDate: '2026-11-20T00:00:00.000Z', participated: false }
        });

        expect(visibleStates()).toEqual(['emptyState']);
        expect($('#restLast').hidden).toBe(false);
        expect($('#restLast').classList.contains('is-veiled')).toBe(true);
        expect($('#restLastLabel').textContent).toBe('La última entrega');
        expect($('#restLastTitle').textContent).toBe('Llegó el 20 de noviembre de 2026');
        expect($('#restLastMeta').textContent).toMatch(/sigue velado/);
        expect($('#restLastCover').hasAttribute('src')).toBe(false);
        expect($('#restLastVinyl').children).toHaveLength(0);
    });

    test('recuerda la última escucha con su portada y el vinilo enlazado', async () => {
        await bootPage({ resting: true, lastListening: LAST_LISTENED });

        expect($('#restLast').classList.contains('is-veiled')).toBe(false);
        expect($('#restLastLabel').textContent).toBe('Tu última escucha');
        expect($('#restLastTitle').textContent).toBe('«Entre dos aguas»');
        expect($('#restLastMeta').textContent).toBe('Paco de Lucía · se reveló el 20 de noviembre de 2026');

        const cover = $('#restLastCover');
        expect(cover.getAttribute('src')).toBe('https://example.com/entre-dos-aguas.jpg');
        expect(cover.hidden).toBe(true);
        cover.dispatchEvent(new Event('load'));
        expect(cover.hidden).toBe(false);
        expect($('#restLastFallback').hidden).toBe(true);

        expect($('#restLastVinyl .qv-mini-vinyl')).not.toBeNull();
    });

    test('si la portada de la última escucha falla vuelve a la funda impresa', async () => {
        await bootPage({ resting: true, lastListening: LAST_LISTENED });

        $('#restLastCover').dispatchEvent(new Event('error'));

        expect($('#restLastCover').hidden).toBe(true);
        expect($('#restLastCover').hasAttribute('src')).toBe(false);
        expect($('#restLastFallback').hidden).toBe(false);
    });

    test('sigue mostrando el reposo si el servidor responde 404', async () => {
        await bootPage(apiError(404, 'No hay una pista programada para hoy'));

        expect(visibleStates()).toEqual(['emptyState']);
        expect($('#restLast').hidden).toBe(true);
    });
});

describe('Vista de El Velo: con pieza publicada', () => {
    test('a ciegas no muestra metadatos y enfoca la reflexión sin desplazar la página', async () => {
        const focus = jest.spyOn(HTMLTextAreaElement.prototype, 'focus');
        await bootPage({ audioUrl: 'https://www.youtube.com/watch?v=abc123DEF45' });
        await wait(300);

        expect(visibleStates()).toEqual(['blindState']);
        expect($('#trackTitle').textContent).toBe('');
        expect($('#blindPlayer .yt-toggle')).not.toBeNull();
        expect(focus).toHaveBeenCalledWith({ preventScroll: true });
        focus.mockRestore();
    });

    test('en pantallas táctiles no enfoca el campo al cargar', async () => {
        setPointer(false);
        const focus = jest.spyOn(HTMLTextAreaElement.prototype, 'focus');
        await bootPage({ audioUrl: 'https://example.com/pista.mp3' });
        await wait(300);

        expect(visibleStates()).toEqual(['blindState']);
        expect(focus).not.toHaveBeenCalled();
        focus.mockRestore();
    });

    test('al reflexionar retira el velo y muestra las voces sin interpretar HTML', async () => {
        await bootPage({ _id: 'pista-1', audioUrl: 'https://example.com/pista.mp3' });
        api.reflexionarVelo.mockResolvedValue(REVEALED_TRACK);

        $('#reflectBtn').click();
        await flush();
        expect(api.reflexionarVelo).not.toHaveBeenCalled();
        expect($('#blindError').hidden).toBe(false);

        $('#reflectionText').value = '  Una voz que vuelve  ';
        $('#reflectBtn').click();
        await flush();

        expect(api.reflexionarVelo).toHaveBeenCalledWith('Una voz que vuelve', 'pista-1');
        expect(visibleStates()).toEqual(['revealedState']);
        expect($('#trackTitle').textContent).toBe('Volver');
        expect($('#trackArtist').textContent).toBe('Estrella Morente');
        expect($('#trackDate').textContent).toBe('Pista del 2 de diciembre de 2026');
        expect($('#reflectionCount').textContent).toBe('2 reflexiones');

        const cards = document.querySelectorAll('.reflection-card');
        expect(cards).toHaveLength(2);
        expect(cards[0].classList.contains('is-mine')).toBe(true);
        expect(cards[1].querySelector('b')).toBeNull();
        expect(cards[1].querySelector('.reflection-text').textContent).toBe('<b>Otra</b> escucha');
    });

    test('si la pista cambió al enviar (medianoche) carga la nueva y conserva el texto (#60)', async () => {
        await bootPage({ _id: 'pista-1', audioUrl: 'https://example.com/pista.mp3' });
        api.reflexionarVelo.mockRejectedValue(Object.assign(
            apiError(409, 'Ha empezado un nuevo día en El Velo y la pista ha cambiado.'),
            { code: 'TRACK_CHANGED' }
        ));
        api.obtenerVeloDelDia.mockResolvedValue({ _id: 'pista-2', audioUrl: 'https://example.com/otra.mp3' });

        $('#reflectionText').value = 'Escrita antes de medianoche';
        $('#reflectBtn').click();
        await flush();

        expect(api.reflexionarVelo).toHaveBeenCalledWith('Escrita antes de medianoche', 'pista-1');
        expect(visibleStates()).toEqual(['blindState']);
        expect($('#reflectionText').value).toBe('Escrita antes de medianoche');
        expect($('#blindError').hidden).toBe(false);
        expect($('#blindError').textContent).toMatch(/tu texto sigue aquí/);

        api.reflexionarVelo.mockResolvedValue(REVEALED_TRACK);
        $('#reflectBtn').click();
        await flush();
        expect(api.reflexionarVelo).toHaveBeenLastCalledWith('Escrita antes de medianoche', 'pista-2');
    });

    test('al volver desde un aviso carga la pista de hoy, salvo que haya una reflexión a medias', async () => {
        const worker = new EventTarget();
        Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: worker });
        const pressNotice = async (type = 'velo-hoy') => {
            worker.dispatchEvent(new MessageEvent('message', { data: { type } }));
            await flush();
        };
        try {
            await bootPage({ _id: 'pista-1', audioUrl: 'https://www.youtube.com/watch?v=abc123DEF45' });
            await pressNotice('otro');
            expect(api.obtenerVeloDelDia).toHaveBeenCalledTimes(1);
            await pressNotice();
            expect(api.obtenerVeloDelDia).toHaveBeenCalledTimes(2);

            $('#reflectionText').value = 'A medias';
            await pressNotice();
            expect(api.obtenerVeloDelDia).toHaveBeenCalledTimes(2);
            expect($('#reflectionText').value).toBe('A medias');
        } finally {
            delete navigator.serviceWorker;
        }
    });

    test('quien ya participó entra directamente en la pieza revelada', async () => {
        await bootPage(REVEALED_TRACK);

        expect(visibleStates()).toEqual(['revealedState']);
        expect($('#trackTitle').textContent).toBe('Volver');
    });

    test('un error de red muestra el aviso y permite reintentar hasta el reposo', async () => {
        await bootPage(apiError(500, 'No se pudo obtener la pista del día'));

        expect(visibleStates()).toEqual(['errorState']);
        expect($('#loadError').textContent).toBe('No se pudo obtener la pista del día');

        api.obtenerVeloDelDia.mockResolvedValue({ resting: true, lastListening: null });
        $('#retryBtn').click();
        await flush();

        expect(visibleStates()).toEqual(['emptyState']);
    });
});
