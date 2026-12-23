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
        obtenerMapa: jest.fn(),
        obtenerRelacionados: jest.fn()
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

const MAP = {
    total: 3,
    ubicados: 2,
    fueraDeEspana: 0,
    sinUbicar: 1,
    anios: { desde: 1959, hasta: 1979, sinFecha: 1 },
    territorios: [{
        id: 'cadiz', nombre: 'Cádiz', comunidad: 'Andalucía', extranjero: false, lat: 36.5, lon: -5.75, total: 2, desde: 1979, hasta: 1979,
        artistas: [
            { nombre: 'Camarón de la Isla', municipio: 'San Fernando', vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Camar%C3%B3n_de_la_Isla' },
            { nombre: 'Paco de Lucía', municipio: null, vinculo: 'nacimiento', fuente: 'https://es.wikipedia.org/wiki/Paco_de_Luc%C3%ADa' }
        ]
    }],
    discos: [
        { _id: 'v1', territorios: ['cadiz'] },
        { _id: 'v2', territorios: [] },
        { _id: 'v3', territorios: ['cadiz'] }
    ]
};

const RELATED = {
    v1: {
        disco: CATALOG.discos[0],
        relacionados: [
            {
                disco: CATALOG.discos[2],
                tipo: 'documentado',
                motivos: [
                    { tipo: 'documentado', clase: 'colaboracion', texto: 'Grabaron nueve discos juntos entre 1969 y 1977.', fuente: 'https://es.wikipedia.org/wiki/Camar%C3%B3n_de_la_Isla' },
                    { tipo: 'afinidad', clase: 'genero', texto: 'género (Flamenco)', fuente: null },
                    { tipo: 'afinidad', clase: 'procedencia', texto: 'procedencia (Cádiz)', fuente: null }
                ]
            },
            {
                disco: CATALOG.discos[1],
                tipo: 'afinidad',
                motivos: [
                    { tipo: 'afinidad', clase: 'estilo', texto: 'estilo (Fusión)', fuente: null },
                    { tipo: 'afinidad', clase: 'epoca', texto: 'época (1979 y 1975)', fuente: null }
                ]
            }
        ]
    },
    v2: { disco: CATALOG.discos[1], relacionados: [] },
    v3: {
        disco: CATALOG.discos[2],
        relacionados: [{
            disco: CATALOG.discos[0],
            tipo: 'artista',
            motivos: [{ tipo: 'artista', clase: 'artista', texto: 'También es de <b>Paco</b>.', fuente: null }]
        }]
    }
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

const bootPage = async ({ catalog = CATALOG, catalogError = null, keepShelf = false, hash = '' } = {}) => {
    window.history.replaceState(null, '', `/archivo.html${hash}`);
    jest.resetModules();
    if (!keepShelf) {
        window.localStorage.clear();
    }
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
    api.obtenerMapa.mockResolvedValue(MAP);
    api.obtenerRelacionados.mockImplementation((id) => Promise.resolve(RELATED[id]));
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
        expect($('#archiveSummary').textContent).toBe('3 discos en El Archivo.');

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
        expect($('#archiveSummary').textContent).toBe('1 disco de Jazz, de 3 en El Archivo.');

        $('#genreFilters .genre-chip[data-genre=""]').click();
        expect(document.querySelectorAll('#archiveGallery .sleeve-item')).toHaveLength(3);
    });

    test('muestra el estado vacío cuando el archivo no tiene discos', async () => {
        await bootPage({ catalog: { total: 0, generos: [], discos: [] } });

        expect($('#emptyState').hidden).toBe(false);
        expect($('#archiveGallery').hidden).toBe(true);
        expect($('#genreFilters').hidden).toBe(true);
        expect($('#archiveSummary').textContent).toBe('El Archivo todavía está vacío.');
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

describe('Vista de El Archivo: El Mapa', () => {
    const shown = () => [...document.querySelectorAll('#archiveGallery .sleeve-item')].map((item) => item.dataset.vinylId);
    const pin = () => $('.map-pin[data-territory="cadiz"]');
    const decade = (value) => $(`.timeline-decade[data-decade="${value}"]`);
    const openMap = async () => {
        $('#mapToggle').click();
        await flush();
    };
    const chooseTerritory = (value) => {
        $('#mapTerritory').value = value;
        $('#mapTerritory').dispatchEvent(new Event('change', { bubbles: true }));
    };

    test('no pide nada hasta que se abre, y la dirección recuerda que está abierto', async () => {
        await bootPage();
        expect($('#archiveMap').hidden).toBe(true);
        expect(api.obtenerMapa).not.toHaveBeenCalled();

        await openMap();
        expect($('#archiveMap').hidden).toBe(false);
        expect($('#mapToggle').getAttribute('aria-expanded')).toBe('true');
        expect($('#mapToggleText').textContent).toBe('Cerrar El Mapa');
        expect(window.location.hash).toBe('#mapa');

        $('#mapToggle').click();
        await openMap();
        expect(api.obtenerMapa).toHaveBeenCalledTimes(1);
    });

    test('con #mapa en la dirección se abre al entrar', async () => {
        await bootPage({ hash: '#mapa' });

        expect($('#mapBody').hidden).toBe(false);
        expect(pin()).not.toBeNull();
    });

    test('cuenta en voz alta lo situado y lo que no tiene dato', async () => {
        await bootPage();
        await openMap();

        expect($('#mapNote').textContent).toBe('3 discos: 2 con artistas de España, 0 de fuera y 1 sin ubicar.');
        expect(pin().getAttribute('aria-label')).toBe('Cádiz: 2 discos');
        expect([...$('#mapTerritory').options].map((option) => option.textContent))
            .toEqual(['Todas (3)', 'Cádiz (2)', 'Sin ubicar (1)']);
        expect([...document.querySelectorAll('.timeline-decade')].map((button) => button.getAttribute('aria-label'))).toEqual([
            'Década de 1950: 1 disco', 'Década de 1960: 0 discos', 'Década de 1970: 1 disco', 'Sin fecha: 1 disco'
        ]);
        expect(document.querySelectorAll('.timeline-year')).toHaveLength(21);
    });

    test('un punto del mapa filtra la galería, enseña las fuentes y al repetirlo se quita', async () => {
        await bootPage();
        await openMap();

        pin().click();
        expect(shown()).toEqual(['v1', 'v3']);
        expect(pin().getAttribute('aria-pressed')).toBe('true');
        expect($('#mapTerritory').value).toBe('cadiz');
        expect($('#archiveSummary').textContent).toBe('2 discos · Cádiz, de 3 en El Archivo.');
        expect($('#mapDetail').textContent).toContain('nació en San Fernando');
        expect($('#mapDetail').textContent).toContain('nació en la provincia de Cádiz');
        const [source] = document.querySelectorAll('.map-artists a');
        expect(source.href).toBe('https://es.wikipedia.org/wiki/Camar%C3%B3n_de_la_Isla');
        expect(source.rel).toBe('noopener noreferrer');

        pin().click();
        expect(shown()).toHaveLength(3);
        expect($('#mapDetail').hidden).toBe(true);
    });

    test('la línea temporal se combina con el género y la procedencia', async () => {
        await bootPage();
        await openMap();

        decade(1970).click();
        expect(shown()).toEqual(['v1']);
        expect(pin().getAttribute('aria-label')).toBe('Cádiz: 1 disco');
        expect($('#genreFilters .genre-chip[data-genre="Jazz"] .genre-count').textContent).toBe('0');

        $('#genreFilters .genre-chip[data-genre="Jazz"]').click();
        expect(shown()).toEqual([]);
        expect($('#filterEmptyMessage').textContent).toBe('Ningún disco de El Archivo cumple esos filtros.');
        // Lo elegido se puede quitar aunque su recuento sea cero.
        expect(decade(1970).disabled).toBe(false);

        $('#showAllBtn').click();
        expect(shown()).toHaveLength(3);
        expect(decade(1970).getAttribute('aria-pressed')).toBe('false');
    });

    test('«Sin ubicar» y «Sin fecha» también se pueden elegir', async () => {
        await bootPage();
        await openMap();

        chooseTerritory('sin-ubicar');
        expect(shown()).toEqual(['v2']);
        expect($('#mapDetail').textContent).toContain('no consta con claridad');

        chooseTerritory('');
        decade('sin-fecha').click();
        expect(shown()).toEqual(['v3']);
    });

    test('al cerrar El Mapa no queda ningún filtro escondido', async () => {
        await bootPage();
        await openMap();
        pin().click();
        decade(1970).click();

        $('#mapToggle').click();

        expect(shown()).toHaveLength(3);
        expect($('#archiveSummary').textContent).toBe('3 discos en El Archivo.');
        expect(window.location.hash).toBe('');
    });

    test('si El Mapa no responde, lo dice, deja reintentar y la galería sigue en pie', async () => {
        await bootPage();
        api.obtenerMapa.mockRejectedValueOnce(new Error('No se pudo abrir El Mapa. Inténtalo de nuevo.'));
        await openMap();

        expect($('#mapMessage').textContent).toBe('No se pudo abrir El Mapa. Inténtalo de nuevo.');
        expect($('#mapBody').hidden).toBe(true);
        expect(shown()).toHaveLength(3);

        $('#mapRetry').click();
        await flush();
        expect($('#mapState').hidden).toBe(true);
        expect(pin()).not.toBeNull();
    });

    test('un disco nuevo del buscador vuelve a pedir El Mapa; uno conocido, no', async () => {
        await bootPage();
        await openMap();
        const search = async (disco) => {
            api.buscarArchivo.mockResolvedValue({ disco, created: true });
            $('#archiveSearchInput').value = disco.title;
            $('#archiveSearchForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
            await flush();
        };

        chooseTerritory('cadiz');
        await search(CATALOG.discos[0]);
        expect(api.obtenerMapa).toHaveBeenCalledTimes(1);
        expect(shown()).toEqual(['v1', 'v3']);

        await search({ _id: 'v9', title: 'Tu mirá', artist: 'Lole y Manuel', genre: 'Flamenco', playable: false });
        expect(api.obtenerMapa).toHaveBeenCalledTimes(2);
        expect(shown()).toContain('v9');
        expect(document.activeElement).toBe(card('v9').querySelector('.sleeve'));
    });

    test('los nombres de artistas y las fuentes entran como texto, nunca como HTML', async () => {
        await bootPage();
        const name = '<img src=x onerror=alert(1)>';
        api.obtenerMapa.mockResolvedValue({
            ...MAP,
            territorios: [{ ...MAP.territorios[0], nombre: name, artistas: [{ ...MAP.territorios[0].artistas[0], nombre: name }] }]
        });
        await openMap();
        pin().click();

        expect(document.querySelector('#archiveMap img')).toBeNull();
        expect($('.map-artists strong').textContent).toBe(name);
    });
});

describe('Vista de El Archivo: discos relacionados', () => {
    const nodes = () => [...document.querySelectorAll('#relatedGraph .related-node')];
    const items = () => [...document.querySelectorAll('#relatedList .related-item')];
    const chip = (type) => $(`#relatedFilters [data-type="${type}"]`);
    const openCard = async (id) => {
        card(id).querySelector('.sleeve').click();
        await flush();
    };

    test('la ficha enseña las mismas relaciones en el grafo y en la lista', async () => {
        await bootPage();
        await openCard('v1');

        expect(api.obtenerRelacionados).toHaveBeenCalledWith('v1');
        expect($('#relatedHeading').textContent).toBe('Si te gustó este disco...');
        expect($('#relatedBody').hidden).toBe(false);
        expect($('#discoRelated').getAttribute('aria-busy')).toBe('false');
        expect(nodes().map((node) => node.dataset.vinylId)).toEqual(['v3', 'v2']);
        expect(items().map((item) => item.querySelector('.related-title').textContent)).toEqual(['Soleá', 'Kind of Blue']);
        expect(document.querySelectorAll('#relatedGraph line')).toHaveLength(2);
        expect($('#relatedGraph svg').getAttribute('aria-hidden')).toBe('true');
    });

    test('el vínculo documentado lleva su fuente y la afinidad se rotula como calculada', async () => {
        await bootPage();
        await openCard('v1');
        const [documented, affinity] = items();

        expect(documented.querySelector('.related-kind').textContent).toBe('Vínculo documentado');
        expect(documented.querySelector('.related-reason').textContent)
            .toBe('Colaboración. Grabaron nueve discos juntos entre 1969 y 1977. Fuente');
        expect(documented.querySelector('.related-reason a').rel).toBe('noopener noreferrer');
        expect(documented.querySelector('.related-affinity').textContent)
            .toBe('Coinciden en género (Flamenco) y procedencia (Cádiz).');

        expect(affinity.querySelector('.related-kind').textContent).toBe('Afinidad calculada');
        expect(affinity.querySelector('.related-reason')).toBeNull();
        expect(affinity.querySelector('a')).toBeNull();
        expect(nodes()[1].getAttribute('aria-label'))
            .toBe('Miles Davis, «Kind of Blue». Afinidad calculada. Coinciden en estilo (Fusión) y época (1979 y 1975).');
        expect($('.related-lede').textContent).toContain('no es una influencia');
    });

    test('se filtra por tipo de vínculo, y el tipo que no hay queda desactivado', async () => {
        await bootPage();
        await openCard('v1');

        expect(chip('').textContent).toBe('Todos2');
        expect(chip('artista').disabled).toBe(true);

        chip('afinidad').click();
        expect(nodes().map((node) => node.dataset.vinylId)).toEqual(['v2']);
        expect(items()).toHaveLength(1);
        expect(chip('afinidad').getAttribute('aria-pressed')).toBe('true');
        expect(chip('').getAttribute('aria-pressed')).toBe('false');

        chip('').click();
        expect(items()).toHaveLength(2);
    });

    test('las flechas recorren el grafo con una sola parada de tabulador', async () => {
        await bootPage();
        await openCard('v1');
        const press = (key) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

        expect(nodes().map((node) => node.tabIndex)).toEqual([0, -1]);
        nodes()[0].focus();
        expect($('#relatedCaption').textContent).toContain('«Soleá»');

        press('ArrowRight');
        expect(document.activeElement).toBe(nodes()[1]);
        expect(nodes().map((node) => node.tabIndex)).toEqual([-1, 0]);
        expect($('#relatedCaption').textContent).toContain('«Kind of Blue»');

        press('ArrowRight');
        expect(document.activeElement).toBe(nodes()[0]);
        press('End');
        expect(document.activeElement).toBe(nodes()[1]);
    });

    test('se salta de un disco a otro y al cerrar el foco vuelve a la portada del principio', async () => {
        await bootPage();
        const opener = card('v1').querySelector('.sleeve');
        opener.focus();
        await openCard('v1');

        nodes()[0].click();
        await flush();
        expect($('#discoModalTitle').textContent).toBe('Soleá');
        expect(api.obtenerRelacionados).toHaveBeenLastCalledWith('v3');
        expect($('#discoDialog').contains(document.activeElement)).toBe(true);
        // El texto de una relación nunca se interpreta como HTML.
        expect(items()[0].querySelector('b')).toBeNull();
        expect(items()[0].textContent).toContain('<b>Paco</b>');

        items()[0].querySelector('.related-open').click();
        await flush();
        expect($('#discoModalTitle').textContent).toBe('La leyenda del tiempo');

        $('#discoClose').click();
        expect(document.activeElement).toBe(opener);
    });

    test('sin relaciones lo dice, y no deja un grafo vacío', async () => {
        await bootPage();
        await openCard('v2');

        expect($('#relatedState').textContent).toBe('No hay datos suficientes para relacionar este disco con otros.');
        expect($('#relatedBody').hidden).toBe(true);
        expect($('#relatedRetry').hidden).toBe(true);
    });

    test('un fallo no estropea la ficha y se puede volver a intentar', async () => {
        await bootPage();
        api.obtenerRelacionados.mockRejectedValueOnce(new Error('No se pudieron buscar los discos relacionados. Inténtalo de nuevo.'));
        await openCard('v1');

        expect($('#discoModalTitle').textContent).toBe('La leyenda del tiempo');
        expect($('#relatedState').textContent).toContain('No se pudieron buscar');
        expect($('#relatedBody').hidden).toBe(true);

        $('#relatedRetry').click();
        await flush();
        expect($('#relatedRetry').hidden).toBe(true);
        expect(items()).toHaveLength(2);
    });

    test('una respuesta que llega tarde no pisa el disco que está abierto', async () => {
        await bootPage();
        let answerLate;
        api.obtenerRelacionados.mockImplementationOnce(() => new Promise((resolve) => { answerLate = resolve; }));
        await openCard('v1');
        $('#discoClose').click();
        await openCard('v3');

        answerLate(RELATED.v1);
        await flush();
        expect(items().map((item) => item.querySelector('.related-title').textContent)).toEqual(['La leyenda del tiempo']);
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
            .toBe('El disco entra en El Archivo. Lo tienes resaltado en la galería.');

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
        expect($('#archiveSearchHeading').textContent).toBe('Escribe qué disco quieres encontrar.');
        expect($('#archiveSearchInput').getAttribute('aria-invalid')).toBe('true');
    });

    test('ante un fallo de configuración del servidor muestra un texto genérico, sin nombres internos', async () => {
        await bootPage();
        api.buscarArchivo.mockRejectedValueOnce(
            Object.assign(new Error('LASTFM_API_KEY no está configurada'), { status: 503 })
        );

        await submit('Volver');

        expect($('#archiveSearchHeading').textContent).toBe('El Archivo no puede consultar ahora.');
        expect($('#archiveSearchMessage').textContent)
            .toBe('La búsqueda externa no está disponible. Puedes intentarlo más tarde.');
        expect($('#archiveSearchLive').textContent).not.toMatch(/LASTFM|API_KEY/);
        expect($('#archiveSearchRetry').hidden).toBe(false);
    });

    test('explica el fallo del catálogo musical y permite reintentar la misma búsqueda', async () => {
        await bootPage();
        api.buscarArchivo.mockRejectedValueOnce(Object.assign(new Error('El proveedor no respondió'), { status: 502 }));

        await submit('Volver');

        expect($('#archiveSearchHeading').textContent).toBe('El catálogo musical no respondió.');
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

    describe('elegir otra vez el disco que ya está en el plato (Issue #76)', () => {
        const put = (id) => card(id).querySelector('.sleeve-put').click();
        const dropOnDeck = (id) => {
            const store = {};
            const send = (target, type) => {
                const event = new Event(type, { bubbles: true, cancelable: true });
                event.dataTransfer = {
                    setData: (format, value) => { store[format] = value; },
                    getData: (format) => store[format] || ''
                };
                target.dispatchEvent(event);
            };
            send(card(id), 'dragstart');
            send($('#turntableDock'), 'dragover');
            send($('#turntableDock'), 'drop');
        };
        const playFirst = async () => {
            await bootPage();
            put('v1');
            await flush();
            return youtube.players[0];
        };

        test.each([
            ['la portada', () => put('v1')],
            ['la ficha', () => { card('v1').querySelector('.sleeve').click(); $('#discoPlay').click(); }],
            ['el arrastre', () => dropOnDeck('v1')]
        ])('si está sonando, elegirlo desde %s no lo corta', async (_origen, elegir) => {
            const player = await playFirst();

            elegir();
            await flush();

            expect(player.loadVideoById).toHaveBeenCalledTimes(1);
            expect(player.playVideo).toHaveBeenCalledTimes(1);
            expect(player.pauseVideo).not.toHaveBeenCalled();
            expect(player.seekTo).not.toHaveBeenCalled();
            expect($('#turntable').dataset.mode).toBe('playing');
            expect($('#turntableStatus').textContent).toBe('Sonando en el tocadiscos.');
        });

        test('si está cargando audio a mitad de la canción, tampoco lo corta', async () => {
            const player = await playFirst();
            $('#playToggle').click();
            player.emit(youtube.YT.PlayerState.BUFFERING);

            put('v1');
            await flush();

            expect(player.loadVideoById).toHaveBeenCalledTimes(1);
            expect(player.playVideo).toHaveBeenCalledTimes(1);
        });

        test('si está en pausa, continúa donde iba', async () => {
            const player = await playFirst();
            $('#playToggle').click();
            expect($('#turntable').dataset.mode).toBe('paused');

            put('v1');
            await flush();

            expect(player.playVideo).toHaveBeenCalledTimes(2);
            expect(player.loadVideoById).toHaveBeenCalledTimes(1);
            expect(player.seekTo).not.toHaveBeenCalled();
            expect($('#turntable').dataset.mode).toBe('playing');
        });

        test('si ha terminado, vuelve a empezar desde el principio', async () => {
            const player = await playFirst();
            player.emit(youtube.YT.PlayerState.ENDED);
            expect($('#turntable').dataset.mode).toBe('ended');

            put('v1');
            await flush();

            expect(player.loadVideoById).toHaveBeenCalledTimes(2);
            expect(player.loadVideoById).toHaveBeenLastCalledWith(VIDEO_A);
            expect($('#turntable').dataset.mode).toBe('playing');
        });

        test.each([['sonando', false], ['en pausa', true]])(
            'con un disco %s, elegir otro distinto lo cambia',
            async (_estado, pausado) => {
                const player = await playFirst();
                if (pausado) $('#playToggle').click();

                put('v2');
                await flush();

                expect(player.loadVideoById).toHaveBeenCalledTimes(2);
                expect(player.loadVideoById).toHaveBeenLastCalledWith(VIDEO_B);
                expect($('#turntableTitle').textContent).toBe('Kind of Blue');
                expect($('#turntable').dataset.mode).toBe('playing');
            }
        );

        test('si YouTube dio un error, elegirlo otra vez lo intenta de nuevo', async () => {
            const player = await playFirst();
            player.state = youtube.YT.PlayerState.BUFFERING;
            player.options.events.onError({ data: 5 });

            put('v1');
            await flush();

            expect(player.loadVideoById).toHaveBeenCalledTimes(2);
        });

        test('si además espera en el estante, conserva su turno y suena una vez más al terminar', async () => {
            const player = await playFirst();
            const waiting = () => document.querySelectorAll('#shelfList .shelf-item').length;
            card('v1').querySelector('.sleeve-queue').click();

            $('#shelfList [data-shelf-action="play"]').click();
            await flush();
            expect(player.loadVideoById).toHaveBeenCalledTimes(1);
            expect(waiting()).toBe(1);

            // YouTube puede avisar del final antes de actualizar getPlayerState.
            player.getPlayerState = () => youtube.YT.PlayerState.PLAYING;
            player.emit(youtube.YT.PlayerState.ENDED);
            await flush();
            expect(player.loadVideoById).toHaveBeenCalledTimes(2);
            expect(waiting()).toBe(0);

            player.emit(youtube.YT.PlayerState.ENDED);
            await flush();
            expect(player.loadVideoById).toHaveBeenCalledTimes(2);
            expect($('#turntable').dataset.mode).toBe('ended');
        });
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

describe('Vista de El Archivo: estante de escucha', () => {
    const shelfIds = () => Array.from(document.querySelectorAll('#shelfList .shelf-item'))
        .map((item) => item.dataset.vinylId);
    const shelfAction = (id, action) => document
        .querySelector(`#shelfList .shelf-item[data-vinyl-id="${id}"] [data-shelf-action="${action}"]`);
    const queueButton = (id) => card(id).querySelector('.sleeve-queue');

    const dragKit = () => {
        const store = {};
        const dataTransfer = {
            setData: jest.fn((type, value) => { store[type] = value; }),
            getData: jest.fn((type) => store[type] || ''),
            setDragImage: jest.fn()
        };
        const dragEvent = (type, init = {}) => {
            const event = new Event(type, { bubbles: true, cancelable: true });
            event.dataTransfer = dataTransfer;
            Object.assign(event, init);
            return event;
        };
        return { dataTransfer, dragEvent };
    };

    test('arranca vacío con una indicación y solo ofrece «Añadir al estante» en discos con audio', async () => {
        await bootPage();

        expect(shelfIds()).toEqual([]);
        expect($('#shelfCount').textContent).toBe('Vacío');
        expect($('#shelfEmpty').textContent).toBe('Arrastra aquí las portadas que quieras escuchar después.');
        expect(queueButton('v1').getAttribute('aria-label')).toBe('Añadir La leyenda del tiempo al estante');
        expect(queueButton('v3')).toBeNull();
    });

    test('añade discos con el botón de la funda, numera el orden y avisa de los duplicados', async () => {
        await bootPage();

        queueButton('v1').click();
        queueButton('v2').click();

        expect(shelfIds()).toEqual(['v1', 'v2']);
        expect($('#shelfCount').textContent).toBe('2 discos en espera');
        expect(Array.from(document.querySelectorAll('.shelf-order')).map((node) => node.textContent))
            .toEqual(['1.º', '2.º']);
        expect($('#shelfStatus').textContent).toBe('«Kind of Blue» espera en el estante, 2.º.');
        expect(queueButton('v1').classList.contains('is-queued')).toBe(true);
        expect(queueButton('v1').getAttribute('aria-label')).toBe('La leyenda del tiempo ya está en el estante');

        queueButton('v1').click();
        expect(shelfIds()).toEqual(['v1', 'v2']);
        expect($('#shelfStatus').textContent).toBe('«La leyenda del tiempo» ya está en el estante.');
        expect($('#shelfStatus').classList.contains('is-alert')).toBe(true);
    });

    test('la ficha del disco también lo deja en el estante', async () => {
        await bootPage();

        card('v2').querySelector('.sleeve').click();
        await flush();

        expect($('#discoQueue').hidden).toBe(false);
        $('#discoQueue').click();

        expect(shelfIds()).toEqual(['v2']);
        expect($('#discoQueue').disabled).toBe(true);
        expect($('#discoQueue').textContent).toBe('Ya está en el estante');
    });

    test('arrastrar una portada de la galería al estante la añade, y repetirla no la duplica', async () => {
        await bootPage();
        const { dragEvent } = dragKit();

        card('v2').dispatchEvent(dragEvent('dragstart'));
        $('#listeningShelf').dispatchEvent(dragEvent('dragover'));
        expect($('#listeningShelf').classList.contains('is-drag-over')).toBe(true);
        expect($('#turntableDock').classList.contains('is-drag-over')).toBe(false);

        $('#listeningShelf').dispatchEvent(dragEvent('drop'));
        expect(shelfIds()).toEqual(['v2']);
        expect($('#listeningShelf').classList.contains('is-drag-over')).toBe(false);
        // El plato no recibe el disco soltado en el estante.
        expect(youtube.players).toHaveLength(0);

        const second = dragKit();
        card('v2').dispatchEvent(second.dragEvent('dragstart'));
        $('#listeningShelf').dispatchEvent(second.dragEvent('dragover'));
        $('#listeningShelf').dispatchEvent(second.dragEvent('drop'));
        expect(shelfIds()).toEqual(['v2']);
        expect($('#shelfStatus').textContent).toBe('«Kind of Blue» ya está en el estante.');
    });

    test('reordena con los controles y arrastrando una funda dentro del estante', async () => {
        await bootPage();
        queueButton('v1').click();
        queueButton('v2').click();

        shelfAction('v2', 'left').click();
        expect(shelfIds()).toEqual(['v2', 'v1']);
        expect($('#shelfStatus').textContent).toBe('«Kind of Blue» pasa a ser el 1.º.');
        expect(document.activeElement).toBe(shelfAction('v2', 'right'));

        shelfAction('v2', 'right').click();
        expect(shelfIds()).toEqual(['v1', 'v2']);

        // Arrastre: «v2» se suelta antes de la primera funda.
        const items = document.querySelectorAll('#shelfList .shelf-item');
        items.forEach((item, index) => {
            item.getBoundingClientRect = () => ({
                left: index * 100, width: 80, top: 0, height: 80, right: index * 100 + 80, bottom: 80
            });
        });
        const { dragEvent } = dragKit();
        items[1].dispatchEvent(dragEvent('dragstart'));
        $('#listeningShelf').dispatchEvent(dragEvent('dragover', { clientX: 10 }));
        expect(items[0].classList.contains('is-drop-before')).toBe(true);

        $('#listeningShelf').dispatchEvent(dragEvent('drop', { clientX: 10 }));
        expect(shelfIds()).toEqual(['v2', 'v1']);
        expect(document.querySelectorAll('.shelf-item.is-drop-before')).toHaveLength(0);
    });

    test('retira un disco del estante', async () => {
        await bootPage();
        queueButton('v1').click();
        queueButton('v2').click();

        shelfAction('v1', 'remove').click();

        expect(shelfIds()).toEqual(['v2']);
        expect($('#shelfStatus').textContent).toBe('«La leyenda del tiempo» sale del estante.');
        expect(queueButton('v1').classList.contains('is-queued')).toBe(false);
    });

    test('pulsar una funda del estante la pone en el plato y deja su hueco', async () => {
        await bootPage();
        queueButton('v1').click();
        queueButton('v2').click();

        shelfAction('v2', 'play').click();
        await flush();

        expect(youtube.players[0].loadVideoById).toHaveBeenCalledWith(VIDEO_B);
        expect($('#turntableTitle').textContent).toBe('Kind of Blue');
        expect(shelfIds()).toEqual(['v1']);
    });

    test('arrastrar una funda del estante al plato la reproduce', async () => {
        await bootPage();
        queueButton('v1').click();
        const { dragEvent } = dragKit();

        document.querySelector('#shelfList .shelf-item').dispatchEvent(dragEvent('dragstart'));
        $('#turntableDock').dispatchEvent(dragEvent('dragover'));
        expect($('#turntableDock').classList.contains('is-drag-over')).toBe(true);
        $('#turntableDock').dispatchEvent(dragEvent('drop'));
        await flush();

        expect(youtube.players[0].loadVideoById).toHaveBeenCalledWith(VIDEO_A);
        expect(shelfIds()).toEqual([]);
        expect($('#shelfCount').textContent).toBe('Vacío');
    });

    test('al terminar el disco sube y suena el primero del estante', async () => {
        await bootPage();
        card('v1').querySelector('.sleeve-put').click();
        await flush();
        queueButton('v2').click();

        const player = youtube.players[0];
        player.emit(youtube.YT.PlayerState.ENDED);
        await flush();

        expect(player.loadVideoById).toHaveBeenLastCalledWith(VIDEO_B);
        expect($('#turntableTitle').textContent).toBe('Kind of Blue');
        expect($('#turntable').dataset.mode).toBe('playing');
        expect(shelfIds()).toEqual([]);

        // Sin nada en espera, el disco se queda al final.
        player.emit(youtube.YT.PlayerState.ENDED);
        await flush();
        expect(player.loadVideoById).toHaveBeenCalledTimes(2);
        expect($('#turntable').dataset.mode).toBe('ended');
    });

    test('la cola se conserva en localStorage al volver a la página', async () => {
        await bootPage();
        queueButton('v2').click();
        queueButton('v1').click();

        await bootPage({ keepShelf: true });

        expect(shelfIds()).toEqual(['v2', 'v1']);
        expect($('#shelfCount').textContent).toBe('2 discos en espera');
        expect(queueButton('v2').classList.contains('is-queued')).toBe(true);
    });
});
