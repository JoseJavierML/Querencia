/**
 * @jest-environment jsdom
 */
const fs = require('fs');
const path = require('path');

jest.mock('./frontend/js/api.js', () => ({
    api: {
        listarCatalogoArchivo: jest.fn(),
        buscarArchivo: jest.fn(),
        obtenerDiscoArchivo: jest.fn(),
        logout: jest.fn()
    }
}));

jest.mock('./frontend/js/youtubeApi.js', () => ({
    loadYouTubeApi: jest.fn()
}));

jest.mock('./frontend/js/ambientColor.js', () => {
    const actual = jest.requireActual('./frontend/js/ambientColor.js');
    return {
        ...actual,
        extractAmbientColor: jest.fn(() => Promise.resolve([120, 80, 40]))
    };
});

const VIDEO_A = 'abc123DEF45';
const VIDEO_B = 'zyx987WVU65';

const CATALOG = {
    total: 3,
    generos: [{ etiqueta: 'Flamenco', total: 2 }, { etiqueta: 'Jazz', total: 1 }],
    discos: [
        { _id: 'v1', title: 'La leyenda del tiempo', artist: 'Camarón de la Isla', genre: 'Flamenco', year: 1979, coverUrl: 'https://lastfm.freetls.fastly.net/i/u/300x300/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png', youtubeVideoId: VIDEO_A, playable: true },
        { _id: 'v2', title: 'Kind of Blue', artist: 'Miles Davis', genre: 'Jazz', year: 1959, coverUrl: null, youtubeVideoId: VIDEO_B, playable: true },
        { _id: 'v3', title: 'Soleá', artist: 'Paco de Lucía', genre: 'Flamenco', year: null, coverUrl: null, youtubeVideoId: null, playable: false }
    ]
};

const PAGE_BODY = (() => {
    const html = fs.readFileSync(path.join(__dirname, 'frontend', 'archivo.html'), 'utf8');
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

const createYouTubeMock = () => {
    const PlayerState = { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3 };
    const players = [];

    class Player {
        constructor(host, options) {
            this.options = options;
            this.state = -1;
            this.loadVideoById = jest.fn();
            this.playVideo = jest.fn(() => this.emit(PlayerState.PLAYING));
            this.pauseVideo = jest.fn(() => this.emit(PlayerState.PAUSED));
            this.stopVideo = jest.fn();
            this.seekTo = jest.fn();
            this.getPlayerState = () => this.state;
            this.getDuration = () => 200;
            this.getCurrentTime = () => 50;
            this.getIframe = () => null;
            players.push(this);
            setTimeout(() => options.events.onReady(), 0);
        }

        emit(data) {
            this.state = data;
            this.options.events.onStateChange({ data });
        }
    }

    return { YT: { Player, PlayerState }, players };
};

const $ = (selector) => document.querySelector(selector);
const card = (id) => document.querySelector(`.sleeve-item[data-vinyl-id="${id}"]`);

let api;
let youtube;

const bootPage = async ({ catalog = CATALOG, catalogError = null } = {}) => {
    jest.resetModules();
    document.body.className = '';
    document.body.innerHTML = PAGE_BODY;

    ({ api } = require('./frontend/js/api.js'));
    const { loadYouTubeApi } = require('./frontend/js/youtubeApi.js');

    youtube = createYouTubeMock();
    loadYouTubeApi.mockResolvedValue(youtube.YT);

    if (catalogError) {
        api.listarCatalogoArchivo.mockRejectedValueOnce(catalogError);
    }
    api.listarCatalogoArchivo.mockResolvedValue(catalog);
    api.obtenerDiscoArchivo.mockImplementation((id) => Promise.resolve(
        CATALOG.discos.find((disc) => disc._id === id)
    ));

    require('./frontend/js/archivo.js');
    await flush();
};

beforeAll(() => {
    Element.prototype.scrollIntoView = jest.fn();
    window.scrollTo = jest.fn();
});

afterEach(() => {
    jest.clearAllMocks();
});

describe('Vista de El Archivo: galería de portadas', () => {
    test('sustituye los cajones por una galería con portada, título, artista y año', async () => {
        await bootPage();

        expect(document.querySelector('.drawer, .crate, [data-cajon]')).toBeNull();
        expect(api.listarCatalogoArchivo).toHaveBeenCalledTimes(1);

        const items = document.querySelectorAll('#archiveGallery .sleeve-item');
        expect(items).toHaveLength(3);
        expect($('#archiveGallery').getAttribute('aria-busy')).toBe('false');
        expect($('#archiveSummary').textContent).toBe('3 discos en el archivo.');

        const first = card('v1');
        expect(first.querySelector('.sleeve-title').textContent).toBe('La leyenda del tiempo');
        expect(first.querySelector('.sleeve-artist').textContent).toBe('Camarón de la Isla');
        expect(first.querySelector('.sleeve-year').textContent).toBe('1979');

        const cover = first.querySelector('.sleeve-jacket img');
        expect(cover.getAttribute('loading')).toBe('lazy');
        expect(cover.getAttribute('src')).toMatch(/300x300\/a+\.jpg$/);
        expect(cover.getAttribute('alt')).toBe('');
        expect(first.querySelector('.sleeve').getAttribute('aria-label'))
            .toBe('Abrir la ficha de La leyenda del tiempo de Camarón de la Isla');

        // Sin portada, la funda se imprime con título y artista.
        expect(card('v2').querySelector('.sleeve-jacket img')).toBeNull();
        expect(card('v2').querySelector('.sleeve-print-title').textContent).toBe('Kind of Blue');
    });

    test('cada portada reproducible tiene su botón «Poner en el tocadiscos»', async () => {
        await bootPage();

        const put = card('v1').querySelector('.sleeve-put');
        expect(put.textContent).toBe('Poner en el tocadiscos');
        expect(put.disabled).toBe(false);
        expect(card('v1').draggable).toBe(true);

        const silent = card('v3').querySelector('.sleeve-put');
        expect(silent.disabled).toBe(true);
        expect(silent.textContent).toBe('Sin audio');
    });

    test('filtra por género con chips accesibles y vuelve a mostrarlo todo', async () => {
        await bootPage();

        const chips = Array.from(document.querySelectorAll('#genreFilters .genre-chip'));
        expect(chips.map((chip) => chip.dataset.genre)).toEqual(['', 'Flamenco', 'Jazz']);
        expect(chips[0].getAttribute('aria-pressed')).toBe('true');

        chips[2].click();

        expect(document.querySelectorAll('#archiveGallery .sleeve-item')).toHaveLength(1);
        expect(card('v2')).not.toBeNull();
        expect($('#genreFilters .genre-chip[data-genre="Jazz"]').getAttribute('aria-pressed')).toBe('true');
        expect($('#archiveSummary').textContent).toBe('1 disco de Jazz, de 3 en el archivo.');

        $('#genreFilters .genre-chip[data-genre=""]').click();
        expect(document.querySelectorAll('#archiveGallery .sleeve-item')).toHaveLength(3);
    });

    test('muestra el estado vacío cuando el archivo no tiene discos', async () => {
        await bootPage({ catalog: { total: 0, generos: [], discos: [] } });

        expect($('#emptyState').hidden).toBe(false);
        expect($('#archiveGallery').hidden).toBe(true);
        expect($('#genreFilters').hidden).toBe(true);
        expect($('#archiveSummary').textContent).toBe('El archivo todavía está vacío.');
    });

    test('si falla la carga muestra el error y el botón de reintento vuelve a pedir el catálogo', async () => {
        await bootPage({ catalogError: new Error('El archivo no responde') });

        expect($('#errorState').hidden).toBe(false);
        expect($('#loadError').textContent).toBe('El archivo no responde');
        expect($('#archiveGallery').hidden).toBe(true);

        $('#retryBtn').click();
        await flush();

        expect(api.listarCatalogoArchivo).toHaveBeenCalledTimes(2);
        expect($('#errorState').hidden).toBe(true);
        expect(document.querySelectorAll('#archiveGallery .sleeve-item')).toHaveLength(3);
    });
});

describe('Vista de El Archivo: buscador', () => {
    const submit = async (text) => {
        $('#archiveSearchInput').value = text;
        $('#archiveSearchForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await flush();
    };

    test('incorpora el disco encontrado a la galería y lo resalta', async () => {
        await bootPage();
        api.buscarArchivo.mockResolvedValue({
            disco: { _id: 'v9', title: 'Ancestral', artist: 'Arcángel', genre: 'Flamenco', youtubeVideoId: VIDEO_A, playable: true },
            created: true,
            cached: false,
            stale: false
        });

        await submit('  Ancestral  ');

        expect(api.buscarArchivo).toHaveBeenCalledWith({ query: 'Ancestral' });
        expect($('#archiveSearchHeading').textContent).toBe('Ancestral');
        expect($('#archiveSearchNote').textContent)
            .toBe('El disco entra en el archivo. Lo tienes resaltado en la galería.');

        const found = card('v9');
        expect(found).not.toBeNull();
        expect(found.classList.contains('is-found')).toBe(true);
        expect(document.activeElement).toBe(found.querySelector('.sleeve'));
        expect(document.querySelectorAll('#archiveGallery .sleeve-item')).toHaveLength(4);
    });

    test('quita el filtro de género si ocultaría el resultado', async () => {
        await bootPage();
        $('#genreFilters .genre-chip[data-genre="Jazz"]').click();
        api.buscarArchivo.mockResolvedValue({ disco: CATALOG.discos[0], cached: true });

        await submit('Camarón');

        expect($('#genreFilters .genre-chip[data-genre=""]').getAttribute('aria-pressed')).toBe('true');
        expect(card('v1').classList.contains('is-found')).toBe(true);
    });

    test('valida la consulta vacía sin llamar al servidor', async () => {
        await bootPage();

        await submit('   ');

        expect(api.buscarArchivo).not.toHaveBeenCalled();
        expect($('#archiveSearchHeading').textContent).toBe('Escribe qué disco quieres encontrar');
        expect($('#archiveSearchInput').getAttribute('aria-invalid')).toBe('true');
    });

    test('ante un fallo de configuración del servidor muestra un texto genérico, sin nombres internos', async () => {
        await bootPage();
        api.buscarArchivo.mockRejectedValueOnce(
            Object.assign(new Error('LASTFM_API_KEY no está configurada'), { status: 503 })
        );

        await submit('Volver');

        expect($('#archiveSearchHeading').textContent).toBe('El archivo no puede consultar ahora');
        expect($('#archiveSearchMessage').textContent)
            .toBe('La búsqueda externa no está disponible. Puedes intentarlo más tarde.');
        expect($('#archiveSearchLive').textContent).not.toMatch(/LASTFM|API_KEY/);
        expect($('#archiveSearchRetry').hidden).toBe(false);
    });

    test('explica el fallo del catálogo musical y permite reintentar la misma búsqueda', async () => {
        await bootPage();
        api.buscarArchivo.mockRejectedValueOnce(Object.assign(new Error('El proveedor no respondió'), { status: 502 }));

        await submit('Volver');

        expect($('#archiveSearchHeading').textContent).toBe('El catálogo musical no respondió');
        expect($('#archiveSearchRetry').hidden).toBe(false);

        api.buscarArchivo.mockResolvedValueOnce({ disco: CATALOG.discos[1], cached: true });
        $('#archiveSearchRetry').click();
        await flush();

        expect(api.buscarArchivo).toHaveBeenLastCalledWith({ query: 'Volver' });
        expect(card('v2').classList.contains('is-found')).toBe(true);
    });
});

describe('Vista de El Archivo: tocadiscos', () => {
    test('arranca en reposo, con el brazo en su soporte y el botón deshabilitado', async () => {
        await bootPage();

        expect($('#turntable').dataset.mode).toBe('idle');
        expect($('#tonearm').style.getPropertyValue('--arm-angle')).toBe('0.00deg');
        expect($('#playToggle').disabled).toBe(true);
        expect($('#turntableStatus').textContent)
            .toBe('Arrastra una portada hasta el plato o pulsa «Poner en el tocadiscos».');
    });

    test('«Poner en el tocadiscos» coloca el disco, lo hace sonar y mueve el brazo sobre los surcos', async () => {
        await bootPage();

        card('v1').querySelector('.sleeve-put').click();
        await flush();

        const [player] = youtube.players;
        expect(player.loadVideoById).toHaveBeenCalledWith(VIDEO_A);
        expect($('#turntableTitle').textContent).toBe('La leyenda del tiempo');
        expect($('#turntableArtist').textContent).toBe('Camarón de la Isla');
        expect($('#turntable').classList.contains('has-record')).toBe(true);
        expect($('#turntable').classList.contains('has-cover')).toBe(true);
        expect($('#recordCover').getAttribute('src')).toMatch(/300x300\/a+\.jpg$/);

        expect($('#turntable').dataset.mode).toBe('playing');
        expect($('#turntableStatus').textContent).toBe('Sonando en el tocadiscos.');
        expect($('#playToggle').getAttribute('aria-pressed')).toBe('true');
        expect($('#playToggle').getAttribute('aria-label')).toBe('Pausar el vinilo');
        // 50 s de 200: un cuarto del recorrido entre el borde y la galleta.
        expect($('#tonearm').style.getPropertyValue('--arm-angle')).toBe('31.00deg');
    });

    test('al pausar el plato se detiene y el brazo vuelve a su soporte', async () => {
        await bootPage();
        card('v1').querySelector('.sleeve-put').click();
        await flush();

        $('#playToggle').click();

        expect(youtube.players[0].pauseVideo).toHaveBeenCalled();
        expect($('#turntable').dataset.mode).toBe('paused');
        expect($('#tonearm').style.getPropertyValue('--arm-angle')).toBe('0.00deg');
        expect($('#playToggle').getAttribute('aria-pressed')).toBe('false');
        expect($('#turntableStatus').textContent).toBe('En pausa.');
    });

    test('la ficha del disco se abre desde la portada y su botón pone el disco en el plato', async () => {
        await bootPage();

        card('v2').querySelector('.sleeve').click();
        await flush();

        expect($('#discoModal').hidden).toBe(false);
        expect(api.obtenerDiscoArchivo).toHaveBeenCalledWith('v2');
        expect($('#discoModalTitle').textContent).toBe('Kind of Blue');
        expect($('#discoPlay').textContent).toBe('Poner en el tocadiscos');

        $('#discoPlay').click();
        await flush();

        expect($('#discoModal').hidden).toBe(true);
        expect(youtube.players[0].loadVideoById).toHaveBeenCalledWith(VIDEO_B);
        expect($('#turntableTitle').textContent).toBe('Kind of Blue');
        expect(document.activeElement).toBe($('#playToggle'));
    });

    describe('portada de la ficha al cambiar rápido de disco', () => {
        const ART_A = 'https://is1-ssl.mzstatic.com/image/thumb/Music1/v4/aa/disco-a.jpg';
        const ART_B = 'https://is1-ssl.mzstatic.com/image/thumb/Music2/v4/bb/disco-b.jpg';
        let originalImage;
        let loaders;

        // Imagen falsa: guarda cada manejador asignado para poder dispararlo
        // tarde, como haría el navegador con una descarga lenta.
        class FakeImage {
            constructor() {
                this.handlers = { load: [], error: [] };
                this.attributes = {};
                loaders.push(this);
            }

            set onload(fn) { if (fn) this.handlers.load.push(fn); }

            set onerror(fn) { if (fn) this.handlers.error.push(fn); }

            set src(value) { this.attributes.src = value; }

            get src() { return this.attributes.src; }

            removeAttribute(name) { delete this.attributes[name]; }

            finish(type = 'load') { this.handlers[type].forEach((fn) => fn()); }
        }

        const watchCoverSources = () => {
            const seen = [];
            const observer = new MutationObserver(() => {
                const src = $('#discoCover').getAttribute('src');
                if (src && !$('#discoCover').hidden) seen.push(src);
            });
            observer.observe($('#discoCover'), { attributes: true, attributeFilter: ['src', 'hidden'] });
            return { seen, stop: () => observer.disconnect() };
        };

        beforeEach(() => {
            loaders = [];
            originalImage = window.Image;
            window.Image = FakeImage;
        });

        afterEach(() => {
            window.Image = originalImage;
        });

        test('al cerrar una ficha y abrir otra enseguida nunca aparece la portada del disco anterior', async () => {
            await bootPage();
            const coverA = `${ART_A}/600x600bb.jpg`;
            const coverB = `${ART_B}/600x600bb.jpg`;
            const watcher = watchCoverSources();

            api.obtenerDiscoArchivo.mockResolvedValueOnce({ ...CATALOG.discos[0], coverUrl: coverA });
            card('v1').querySelector('.sleeve').click();
            await flush();

            const loaderA = loaders.find((loader) => loader.src === coverA);
            expect(loaderA).toBeDefined();
            expect($('#discoCover').hidden).toBe(true);
            expect($('#discoCoverFallback').hidden).toBe(false);

            $('#discoClose').click();
            expect($('#discoCover').hasAttribute('src')).toBe(false);
            expect($('#discoCover').hasAttribute('srcset')).toBe(false);
            expect($('#discoCover').hidden).toBe(true);

            api.obtenerDiscoArchivo.mockResolvedValueOnce({ ...CATALOG.discos[1], coverUrl: coverB });
            card('v2').querySelector('.sleeve').click();
            await flush();

            // La descarga del primer disco termina tarde: debe ignorarse.
            loaderA.finish('load');
            loaderA.finish('error');
            expect($('#discoCover').hidden).toBe(true);
            expect($('#discoCoverFallback').hidden).toBe(false);

            const loaderB = loaders.find((loader) => loader.src === coverB);
            loaderB.finish('load');

            expect($('#discoCover').hidden).toBe(false);
            expect($('#discoCover').getAttribute('src')).toBe(coverB);
            expect($('#discoCoverFallback').hidden).toBe(true);
            expect(watcher.seen.some((src) => src.startsWith(ART_A))).toBe(false);
            watcher.stop();
        });

        test('usa la portada ya cargada en la galería como vista previa hasta que llega la grande', async () => {
            await bootPage();
            const galleryImage = card('v1').querySelector('.sleeve-jacket img');
            galleryImage.dispatchEvent(new Event('load'));
            const preview = galleryImage.getAttribute('src');

            api.obtenerDiscoArchivo.mockResolvedValueOnce({ ...CATALOG.discos[0] });
            card('v1').querySelector('.sleeve').click();
            await flush();

            expect($('#discoCover').hidden).toBe(false);
            expect($('#discoCover').getAttribute('src')).toBe(preview);

            const loader = loaders.find((item) => item.src === CATALOG.discos[0].coverUrl);
            loader.finish('load');
            expect($('#discoCover').getAttribute('src')).toBe(CATALOG.discos[0].coverUrl);
        });

        test('si la portada grande falla, prueba la pequeña sin dejar nada a medias', async () => {
            await bootPage();
            const cover = `${ART_A}/600x600bb.jpg`;
            api.obtenerDiscoArchivo.mockResolvedValueOnce({ ...CATALOG.discos[1], coverUrl: cover });
            card('v2').querySelector('.sleeve').click();
            await flush();

            loaders.find((loader) => loader.src === cover).finish('error');
            const small = loaders.find((loader) => loader.src === `${ART_A}/300x300bb.jpg`);
            expect(small).toBeDefined();
            expect($('#discoCover').hidden).toBe(true);

            small.finish('load');
            expect($('#discoCover').getAttribute('src')).toBe(`${ART_A}/300x300bb.jpg`);
        });
    });

    test('la ficha enlaza a Apple Music y oculta cualquier enlace a otros servicios', async () => {
        await bootPage();
        api.obtenerDiscoArchivo.mockResolvedValueOnce({
            ...CATALOG.discos[0],
            lastFmInfo: { url: 'https://music.apple.com/es/album/la-leyenda-del-tiempo/1444047398', tags: ['Flamenco'] }
        });

        card('v1').querySelector('.sleeve').click();
        await flush();

        expect($('#discoExternal').hidden).toBe(false);
        expect($('#discoExternal').getAttribute('href')).toBe('https://music.apple.com/es/album/la-leyenda-del-tiempo/1444047398');
        expect($('#discoExternal').textContent.trim()).toBe('Ver en Apple Music');
        expect($('#discoSummary').textContent).toBe('No hay una sinopsis disponible para este disco.');

        $('#discoClose').click();
        api.obtenerDiscoArchivo.mockResolvedValueOnce({
            ...CATALOG.discos[1],
            lastFmInfo: { url: 'https://www.last.fm/music/Miles+Davis/Kind+of+Blue', summary: 'Un clásico.' }
        });
        card('v2').querySelector('.sleeve').click();
        await flush();

        expect($('#discoExternal').hidden).toBe(true);
        expect($('#discoExternal').hasAttribute('href')).toBe(false);
        expect(document.body.textContent).not.toMatch(/last\.fm/i);
    });

    test('arrastrar una portada resalta el plato y soltarla la reproduce', async () => {
        await bootPage();

        const store = {};
        const dataTransfer = {
            setData: jest.fn((type, value) => { store[type] = value; }),
            getData: jest.fn((type) => store[type] || ''),
            setDragImage: jest.fn()
        };
        const dragEvent = (type) => {
            const event = new Event(type, { bubbles: true, cancelable: true });
            event.dataTransfer = dataTransfer;
            return event;
        };

        card('v2').dispatchEvent(dragEvent('dragstart'));
        expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', 'v2');
        expect(document.body.classList.contains('dragging-vinyl')).toBe(true);

        $('#turntableDock').dispatchEvent(dragEvent('dragover'));
        expect($('#turntableDock').classList.contains('is-drag-over')).toBe(true);

        $('#turntableDock').dispatchEvent(dragEvent('drop'));
        await flush();

        expect($('#turntableDock').classList.contains('is-drag-over')).toBe(false);
        expect(document.body.classList.contains('dragging-vinyl')).toBe(false);
        expect(youtube.players[0].loadVideoById).toHaveBeenCalledWith(VIDEO_B);
        expect($('#turntable').dataset.mode).toBe('playing');
    });

    test('ignora un arrastre que no viene de la galería', async () => {
        await bootPage();

        const event = new Event('dragover', { bubbles: true, cancelable: true });
        $('#turntableDock').dispatchEvent(event);

        expect(event.defaultPrevented).toBe(false);
        expect($('#turntableDock').classList.contains('is-drag-over')).toBe(false);
    });
});
