/**
 * @jest-environment jsdom
 */
const fs = require('fs');
const path = require('path');

const NAMES = [
    'comprobarAccesoAdmin', 'listarUsuarios', 'listarPistasVelo', 'listarCatalogoArchivo', 'listarDiscosAdmin',
    'obtenerDiscoAdmin', 'crearDiscoAdmin', 'actualizarDiscoAdmin', 'eliminarDiscoAdmin', 'buscarEnItunes',
    'obtenerCalendarioVelo', 'programarDiaVelo', 'moverDiaVelo', 'quitarDiaVelo', 'listarDebatesAdmin',
    'crearDebateAdmin', 'actualizarDebateAdmin', 'eliminarDebateAdmin', 'obtenerSaludAdmin', 'cerrarSesionesAdmin',
    'obtenerEnlacesAdmin', 'revisarEnlacesAdmin'
];
jest.mock('./frontend/js/api.js', () => ({ api: {} }));
jest.mock('./frontend/js/youtubeApi.js', () => ({ loadYouTubeApi: jest.fn() }));

const PAGE_HTML = fs.readFileSync(path.join(__dirname, 'frontend', 'admin.html'), 'utf8');
const PAGE_BODY = PAGE_HTML.slice(PAGE_HTML.indexOf('<body'), PAGE_HTML.lastIndexOf('</body>'))
    .replace(/^<body[^>]*>/, '')
    .replace(/<script[\s\S]*?<\/script>/g, '');

const disc = (overrides = {}) => ({
    _id: 'd1', title: 'Volando voy', artist: 'Camarón de la Isla', album: 'La leyenda del tiempo', coverUrl: 'https://example.com/a.jpg',
    genre: 'Flamenco', year: 1979, youtubeVideoId: '185796I1VWk', playable: true, issues: [], ...overrides
});
const LA_MARCA = disc({ _id: 'd2', title: 'La Marca', artist: 'Rocío Márquez', genre: 'Iberia', issues: ['genero'] });
const day = (date, status, track = null) => ({ date, status, track });
const COVERAGE = { todayCovered: true, futureDays: 8, consecutiveDays: 8, firstEmptyDate: '2027-01-01', minimumDays: 7, isLow: false };
const CALENDAR = {
    month: '2026-12',
    today: '2026-12-23',
    coverage: COVERAGE,
    days: [
        day('2026-12-22', 'past', { title: 'Pasada', artist: 'A', reflectionCount: 2 }),
        day('2026-12-23', 'today', { title: 'De hoy', artist: 'B', reflectionCount: 1 }),
        day('2026-12-24', 'future', { title: 'Futura', artist: 'C', reflectionCount: 0 }),
        day('2026-12-25', 'future')
    ]
};
const DEBATES = [
    { _id: 'b1', title: 'A medias', content: 'Texto', state: 'borrador', createdAt: '2026-12-20T10:00:00.000Z', publishedAt: null, authorName: 'direccion', isAnonymous: false },
    { _id: 'b2', title: 'De Nochebuena', content: 'Texto', state: 'programado', createdAt: '2026-12-20T10:00:00.000Z', publishedAt: '2030-12-24T18:00:00.000Z', authorName: 'direccion', isAnonymous: false },
    { _id: 'b3', title: '<b>Antiguo</b>', content: 'Texto', state: 'publicado', createdAt: '2026-11-01T10:00:00.000Z', publishedAt: null, authorName: 'direccion', isAnonymous: false }
];

const flush = async (rounds = 6) => {
    for (let index = 0; index < rounds; index += 1) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
};
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
const text = (selector) => $(selector).textContent.trim();
const click = async (target) => { (typeof target === 'string' ? $(target) : target).click(); await flush(); };
const type = (selector, value, event = 'change') => {
    $(selector).value = value;
    $(selector).dispatchEvent(new Event(event, { bubbles: true }));
};
const submit = async (selector) => { $(selector).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await flush(); };
const drag = async (from, to) => {
    $(from).dispatchEvent(new Event('dragstart', { bubbles: true }));
    const over = new Event('dragover', { bubbles: true, cancelable: true });
    $(to).dispatchEvent(over);
    $(to).dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    document.dispatchEvent(new Event('dragend'));
    await flush();
    return over.defaultPrevented;
};
const failure = (status, code, details = {}) => Object.assign(new Error(details.message || 'No se puede'), { status, code, details });

const HEALTH = {
    checkedAt: '2026-12-23T10:00:00.000Z',
    sessions: { active: 5, byRole: [{ role: 'admin', sessions: 2, accounts: 1 }, { role: 'usuario', sessions: 3, accounts: 2 }], expired: 0 },
    limits: { open: 7, blocked: 1, near: 0, counters: [{ kind: 'cuenta', count: 5, max: 5, blocked: true, expiresAt: '2030-01-01T00:00:00.000Z' }] },
    content: { vinyls: 151, incompleteVinyls: 2, velo: { consecutiveDays: 3, isLow: true, minimumDays: 7 }, debates: { published: 12, scheduled: 1, drafts: 1, nextAt: '2026-12-24T18:00:00.000Z' } },
    links: null
};
const issue = (overrides = {}) => ({
    vinylId: 'd2', title: 'La Marca', artist: 'Rocío Márquez', link: 'video', level: 'fallo', reason: 'video_no_existe',
    message: 'El vídeo no existe o se ha borrado', detail: null, edited: false, removed: false, ...overrides
});
const auditWith = (issues) => ({
    running: false,
    report: { finishedAt: '2026-12-23T10:00:00.000Z', total: 151, videos: 151, covers: 150, failures: issues.length, warnings: 0, unchecked: 0, issues }
});
let audit = { running: false, report: null };

let api;

const bootPage = async (hash = '') => {
    jest.resetModules();
    window.history.replaceState(null, '', `/admin.html${hash}`);
    localStorage.setItem('token', 'token-de-prueba');
    localStorage.setItem('querencia_user', JSON.stringify({ email: 'direccion@querencia.es', role: 'admin' }));
    document.body.innerHTML = PAGE_BODY;
    ({ api } = require('./frontend/js/api.js'));
    NAMES.forEach((name) => { api[name] = jest.fn(async () => []); });
    api.listarDiscosAdmin.mockResolvedValue({ total: 151, porCompletar: 1, generos: ['Flamenco', 'Jazz', 'Músicas del mundo'], discos: [LA_MARCA, disc()] });
    api.obtenerDiscoAdmin.mockImplementation(async (id) => ({ disco: id === 'd2' ? LA_MARCA : disc(), referencias: { velo: 2, diario: 1, muro: 0 } }));
    api.listarCatalogoArchivo.mockResolvedValue({ discos: [disc()] });
    api.obtenerCalendarioVelo.mockResolvedValue(CALENDAR);
    api.listarDebatesAdmin.mockResolvedValue(DEBATES);
    api.listarUsuarios.mockResolvedValue([{ email: 'ana@uclm.es', role: 'usuario', status: 'activo' }, { email: 'direccion@querencia.es', role: 'admin', status: 'activo' }]);
    api.obtenerSaludAdmin.mockResolvedValue(HEALTH);
    api.obtenerEnlacesAdmin.mockResolvedValue(audit);
    require('./frontend/js/admin.js');
    await flush();
};

beforeAll(() => { Element.prototype.scrollIntoView = jest.fn(); });

describe('Pestañas del panel', () => {
    test('abre los oyentes y no pide el catálogo ni los debates hasta que hacen falta', async () => {
        await bootPage();

        expect($$('[role="tabpanel"]').filter(({ hidden }) => !hidden).map(({ id }) => id)).toEqual(['panelOyentes']);
        expect(api.listarDebatesAdmin).not.toHaveBeenCalled();
        await click('#tabMuro');
        await click('#tabOyentes');
        await click('#tabMuro');

        expect(api.listarDebatesAdmin).toHaveBeenCalledTimes(1);
        expect([$('#panelMuro').hidden, window.location.hash]).toEqual([false, '#muro']);
    });

    test('la dirección abre una sección y las flechas cambian de pestaña', async () => {
        await bootPage('#archivo');
        expect($('#tabArchivo').getAttribute('aria-selected')).toBe('true');

        $('#tabArchivo').focus();
        $('#tabArchivo').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));

        expect(document.activeElement.id).toBe('tabVelo');
        expect($('#panelVelo').hidden).toBe(false);
    });
});

describe('Discos', () => {
    const openMarca = async () => { await bootPage('#archivo'); await click($$('#catalogList button')[0]); };

    test('lista los discos con lo que le falta a cada uno', async () => {
        await bootPage('#archivo');

        expect(text('#catalogCount')).toBe('151 discos');
        expect(text('#catalogIncompleteBtn')).toBe('Por completar (1)');
        expect($$('#catalogList .content-row')[0].textContent).toContain('Género sin filtro: Iberia');
        await click('#catalogIncompleteBtn');
        expect(api.listarDiscosAdmin).toHaveBeenLastCalledWith({ search: '', onlyIncomplete: true });
    });

    test('al editar conserva el género suelto, enseña dónde se usa y guarda los cambios', async () => {
        await openMarca();

        expect([$('#discGenre').value, $('#discYoutube').value]).toEqual(['Iberia', 'https://www.youtube.com/watch?v=185796I1VWk']);
        expect(text('#discReferences')).toBe('En uso: 2 pistas de El Velo y 1 entrada de El Diario.');
        api.actualizarDiscoAdmin.mockResolvedValue({ disco: LA_MARCA, pistasActualizadas: 2 });
        $('#discGenre').value = 'Músicas del mundo';
        type('#discYoutube', 'https://youtu.be/bbbbbbbbbbb', 'input');
        api.obtenerCalendarioVelo.mockClear();
        await submit('#discForm');

        expect(api.actualizarDiscoAdmin).toHaveBeenCalledWith('d2', expect.objectContaining({ genre: 'Músicas del mundo', youtube: 'bbbbbbbbbbb', source: null }));
        expect(text('#adminToast')).toContain('2 pistas programadas');
        expect($('#discEditor').hidden).toBe(true);
        expect(api.obtenerCalendarioVelo).toHaveBeenCalled();
    });

    test('iTunes rellena los campos sin guardar nada', async () => {
        await bootPage('#archivo');
        await click('#catalogNewBtn');
        const source = { id: 'itunes:song:1', url: null, duration: 1, tags: ['Iberia'] };
        api.buscarEnItunes.mockResolvedValue({ resultados: [{ title: 'La Marca', artist: 'Rocío Márquez & BRONQUIO', album: 'Tercer Cielo', year: 2022, coverUrl: 'https://example.com/m.jpg', genre: 'Músicas del mundo', storeGenre: 'Iberia', source, inCatalog: false }] });
        type('#storeTerm', 'la marca');
        await submit('#storeForm');
        expect(text('.store-result .tag')).toBe('Iberia → Músicas del mundo');
        await click('.store-result');

        expect(['#discTitle', '#discAlbum', '#discGenre', '#discYear'].map((id) => $(id).value)).toEqual(['La Marca', 'Tercer Cielo', 'Músicas del mundo', '2022']);
        expect(text('#discDuplicate')).toContain('Puede que ya esté en El Archivo: «La Marca», de Rocío Márquez');
        expect(api.crearDiscoAdmin).not.toHaveBeenCalled();
        api.crearDiscoAdmin.mockResolvedValue({ disco: disc(), pistasActualizadas: 0 });
        await submit('#discForm');
        expect(api.crearDiscoAdmin).toHaveBeenCalledWith(expect.objectContaining({ source }));
    });

    test('avisa de un disco repetido al escribirlo y al guardarlo, y permite abrirlo', async () => {
        await bootPage('#archivo');
        await click('#catalogNewBtn');
        type('#discTitle', 'volando VOY');
        type('#discArtist', 'camaron de la isla');
        await flush();
        expect(text('#discDuplicate')).toContain('ya está en El Archivo');

        api.crearDiscoAdmin.mockRejectedValue(failure(409, 'VINYL_DUPLICATED', { message: 'Repetido', disco: disc() }));
        await submit('#discForm');
        expect(text('#discMessage')).toBe('Repetido');
        await click('#discDuplicate button');
        expect(text('#discEditorTitle')).toBe('Editar «Volando voy».');
    });

    test('pregunta antes de guardar un vídeo cuya prueba ha fallado', async () => {
        await openMarca();
        type('#discYoutube', 'no es un vídeo', 'input');
        const { loadYouTubeApi } = require('./frontend/js/youtubeApi.js');
        let events;
        loadYouTubeApi.mockResolvedValue({ Player: class { constructor(_host, options) { events = options.events; } } });
        type('#discYoutube', 'bbbbbbbbbbb', 'input');
        await click('#discTestBtn');
        events.onError({ data: 100 });
        await submit('#discForm');

        expect(text('#confirmTitle')).toBe('El vídeo no se reproduce.');
        await click('#confirmCancelBtn');
        expect(api.actualizarDiscoAdmin).not.toHaveBeenCalled();
    });

    test('borrar exige confirmación, dice dónde está en uso y vuelve a preguntar si eso cambia', async () => {
        await openMarca();
        await click('#discDeleteBtn');
        expect(text('#confirmText')).toContain('2 pistas de El Velo y 1 entrada de El Diario');
        await click('#confirmCancelBtn');
        expect(api.eliminarDiscoAdmin).not.toHaveBeenCalled();

        api.eliminarDiscoAdmin.mockRejectedValueOnce(failure(409, 'VINYL_IN_USE', { referencias: { velo: 0, diario: 0, muro: 3 } })).mockResolvedValue({});
        await click('#discDeleteBtn');
        await click('#confirmAcceptBtn');
        expect(text('#confirmText')).toContain('3 debates de El Muro');
        await click('#confirmAcceptBtn');
        expect(api.eliminarDiscoAdmin).toHaveBeenLastCalledWith('d2', { acceptReferences: true });
        expect($('#discEditor').hidden).toBe(true);
    });
});

describe('Calendario', () => {
    const cell = (number) => `.calendar-day[data-date="2026-12-${number}"]`;

    test('distingue los días pasados, el de hoy y los vacíos, y solo deja arrastrar lo que se puede mover', async () => {
        await bootPage('#velo');

        expect(text('#calendarMonth')).toBe('Diciembre de 2026.');
        expect($(cell(22)).disabled).toBe(true);
        expect($(cell(23)).getAttribute('aria-current')).toBe('date');
        expect($(cell(25)).getAttribute('aria-label')).toBe('Viernes, 25 de diciembre, sin pista');
        expect($$('.calendar-day[draggable="true"]').map(({ dataset }) => dataset.date)).toEqual(['2026-12-24']);
        expect([$('#coverageAlert').hidden, $('#veloTabBadge').hidden]).toEqual([true, true]);
    });

    test('con menos de 7 días seguidos avisa también desde la pestaña y lleva al primer hueco', async () => {
        await bootPage();
        api.obtenerCalendarioVelo.mockResolvedValue({ ...CALENDAR, coverage: { ...COVERAGE, consecutiveDays: 1, firstEmptyDate: '2026-12-25', isLow: true } });
        await click('#calendarTodayBtn');

        expect($('#veloTabBadge').hidden).toBe(false);
        expect(text('#coverageAlert')).toContain('Solo hay 1 día seguido programado. Conviene tener al menos 7.');
        await click('#coverageAlert button');
        expect(text('#dayTitle')).toBe('Viernes, 25 de diciembre.');
    });

    test('arrastrar un disco a un día vacío lo programa', async () => {
        await bootPage('#velo');

        expect(await drag('.palette-item[data-id="d1"]', cell(25))).toBe(true);
        expect(api.programarDiaVelo).toHaveBeenCalledWith('2026-12-25', { vinylId: 'd1', replace: false });
        expect(await drag('.palette-item[data-id="d1"]', cell(22))).toBe(false);
        expect(api.programarDiaVelo).toHaveBeenCalledTimes(1);
    });

    test('sobre un día ocupado solo sustituye si se confirma', async () => {
        await bootPage('#velo');
        api.programarDiaVelo.mockImplementation(async (_date, { replace }) => {
            if (!replace) throw failure(409, 'DATE_OCCUPIED', { pista: { title: 'Futura', artist: 'C' } });
        });
        await drag('.palette-item[data-id="d1"]', cell(24));
        expect(text('#confirmText')).toContain('«Futura», de C');
        await click('#confirmCancelBtn');
        expect(api.programarDiaVelo).toHaveBeenCalledTimes(1);

        await drag('.palette-item[data-id="d1"]', cell(24));
        await click('#confirmAcceptBtn');
        expect(api.programarDiaVelo).toHaveBeenLastCalledWith('2026-12-24', { vinylId: 'd1', replace: true });
    });

    test('arrastrar un día a otro lo mueve', async () => {
        await bootPage('#velo');
        await drag(cell(24), cell(25));

        expect(api.moverDiaVelo).toHaveBeenCalledWith('2026-12-24', { to: '2026-12-25', swap: false });
    });

    test('sin arrastrar: se pulsa el día, se elige el disco y se programa', async () => {
        await bootPage('#velo');
        await click(cell(25));
        expect($('#dayAssignBtn').disabled).toBe(true);
        $('#dayPicker input').focus();
        await flush();
        await click('.qv-picker__result');
        await click('#dayAssignBtn');

        expect(api.programarDiaVelo).toHaveBeenCalledWith('2026-12-25', { vinylId: 'd1', replace: false });
        expect($('#dayModal').hidden).toBe(true);
    });

    test('desde el diálogo también se mueve y se quita, y una pista con reflexiones queda bloqueada', async () => {
        await bootPage('#velo');
        await click(cell(24));
        $('#dayMoveDate').value = '2027-01-05';
        await submit('#dayMoveForm');
        expect(api.moverDiaVelo).toHaveBeenCalledWith('2026-12-24', { to: '2027-01-05', swap: false });

        await click(cell(24));
        await click('#dayRemoveBtn');
        await click('#confirmAcceptBtn');
        expect(api.quitarDiaVelo).toHaveBeenCalledWith('2026-12-24');

        await click(cell(23));
        expect(text('#dayLocked')).toContain('1 reflexión');
        expect(['#dayAssignBtn', '#dayRemoveBtn', '#dayMoveForm', '#dayPicker'].map((id) => $(id).hidden)).toEqual([true, true, true, true]);
    });
});

describe('Debates', () => {
    const setMode = (mode) => { $(`input[name="debateMode"][value="${mode}"]`).click(); };

    test('separa borradores, programados y publicados, y no interpreta HTML', async () => {
        await bootPage('#muro');

        expect(text('#debatesCount')).toBe('1 publicado · 1 programado · 1 borrador');
        expect($$('#debatesList .tag').map(({ textContent }) => textContent)).toEqual(['Borrador', 'Programado', 'Publicado']);
        expect($('#debatesList b')).toBeNull();
    });

    test('un debate nuevo empieza como borrador y la vista previa lleva el alias de la sesión', async () => {
        await bootPage('#muro');
        await click('#debateNewBtn');
        type('#debateTitle', 'Nuevo', 'input');
        type('#debateContent', 'Primera línea', 'input');

        expect(text('#debatePreview')).toContain('Abierto por direccion • Sin publicar');
        expect(text('#debatePreview')).not.toMatch(/null|@/);
        $('#debateAnonymous').click();
        expect(text('#debatePreview')).toContain('Publicado por Anónimo');
        api.crearDebateAdmin.mockResolvedValue({ state: 'borrador' });
        await submit('#debateForm');
        expect(api.crearDebateAdmin).toHaveBeenCalledWith({ title: 'Nuevo', content: 'Primera línea', coverImageUrl: '', isAnonymous: true, vinylId: null, status: 'borrador' });
    });

    test('programa con la hora de Madrid y rechaza una hora que no existe', async () => {
        await bootPage('#muro');
        await click($$('#debatesList button')[0]);
        setMode('programar');
        expect($('#debateDateField').hidden).toBe(false);
        type('#debateDate', '2027-03-28T02:30', 'input');
        await submit('#debateForm');
        expect(text('#debateMessage')).toContain('no existen en Madrid');
        expect(api.actualizarDebateAdmin).not.toHaveBeenCalled();

        type('#debateDate', '2027-07-01T19:00', 'input');
        api.actualizarDebateAdmin.mockResolvedValue({ state: 'programado', publishedAt: '2027-07-01T17:00:00.000Z' });
        await submit('#debateForm');
        expect(api.actualizarDebateAdmin).toHaveBeenCalledWith('b1', expect.objectContaining({ status: 'publicado', publishedAt: '2027-07-01T17:00:00.000Z' }));
    });

    test('corregir un debate publicado no toca su fecha; retirarlo pide confirmación', async () => {
        await bootPage('#muro');
        const editPublished = () => click($$('#debatesList [data-state="publicado"] button')[0]);
        api.actualizarDebateAdmin.mockResolvedValue({ state: 'publicado' });
        await editPublished();
        await submit('#debateForm');
        expect(api.actualizarDebateAdmin.mock.calls[0][1]).toMatchObject({ status: 'publicado' });
        expect(api.actualizarDebateAdmin.mock.calls[0][1]).not.toHaveProperty('publishedAt');

        await editPublished();
        setMode('borrador');
        await submit('#debateForm');
        expect(text('#confirmTitle')).toBe('Retirar de El Muro.');
        await click('#confirmCancelBtn');
        expect(api.actualizarDebateAdmin).toHaveBeenCalledTimes(1);
    });

    test('elimina un debate solo tras confirmarlo', async () => {
        await bootPage('#muro');
        await click('#debatesList .is-danger');
        expect(api.eliminarDebateAdmin).not.toHaveBeenCalled();
        await click('#confirmAcceptBtn');

        expect(api.eliminarDebateAdmin).toHaveBeenCalledWith('b1');
    });
});

describe('Salud', () => {
    afterEach(() => { audit = { running: false, report: null }; });

    test('enseña los recuentos y solo los pide al abrir la sección', async () => {
        await bootPage();
        expect(api.obtenerSaludAdmin).not.toHaveBeenCalled();
        await click('#tabSalud');

        expect(text('#sessionFacts')).toBe('5sesiones abiertas2de 1 administrador3de 2 oyentes0caducadas por borrar');
        expect(text('#limitList')).toContain('Inicio de sesión en una cuenta: 5 de 5. Se libera en');
        expect(text('#contentFacts')).toContain('Conviene tener al menos 7');
        expect(text('#linksState')).toBe('Todavía no se ha hecho ninguna revisión.');
    });

    test('si falla una parte, las demás se ven', async () => {
        await bootPage();
        api.obtenerSaludAdmin.mockResolvedValue({ ...HEALTH, sessions: null });
        await click('#tabSalud');

        expect(text('#sessionFacts')).toBe('No se ha podido consultar.');
        expect(text('#contentFacts')).toContain('151');
    });

    test('la pestaña avisa de los enlaces que fallan y «Editar disco» abre su ficha', async () => {
        audit = auditWith([issue(), issue({ vinylId: 'd1', title: '<b>Otro</b>', level: 'aviso', reason: 'video_otro_titulo', message: 'El vídeo tiene otro título', detail: 'Luz De Luna' }), issue({ vinylId: 'd9', removed: true })]);
        await bootPage();
        expect($('#saludTabBadge').hidden).toBe(false);
        await click('#tabSalud');

        const rows = $$('#linksList .content-row');
        expect(rows.map((row) => row.querySelector('.tag').textContent)).toEqual(['Falla', 'Por revisar', 'Falla']);
        expect(rows[1].textContent).toContain('<b>Otro</b>');
        expect(rows[1].textContent).toContain('El vídeo tiene otro título: «Luz De Luna».');
        expect(rows[2].querySelector('button')).toBeNull();
        await click(rows[0].querySelector('button'));

        expect([$('#panelArchivo').hidden, $('#discEditor').hidden, $('#discTitle').value]).toEqual([false, false, 'La Marca']);
    });

    test('un disco corregido después de la revisión no mantiene el aviso', async () => {
        audit = auditWith([issue({ edited: true })]);
        await bootPage('#salud');

        expect($('#saludTabBadge').hidden).toBe(true);
        expect(text('#linksList')).toContain('Editado después de esta revisión.');
    });

    test('lanza la revisión y muestra el resultado o el motivo del error', async () => {
        await bootPage('#salud');
        api.revisarEnlacesAdmin.mockResolvedValue(auditWith([issue()]));
        await click('#linksReviewBtn');
        expect([text('#adminToast'), $$('#linksList .content-row').length, $('#linksReviewBtn').disabled]).toEqual(['1 enlace falla.', 1, false]);

        api.revisarEnlacesAdmin.mockRejectedValue(failure(409, 'AUDIT_RUNNING', { message: 'Ya hay una revisión en marcha' }));
        await click('#linksReviewBtn');
        expect([text('#linksState'), $('#linksState').hidden, $$('#linksList .content-row').length]).toEqual(['Ya hay una revisión en marcha', false, 1]);
    });

    test('cerrar las sesiones de una cuenta pide confirmación', async () => {
        await bootPage('#salud');
        api.cerrarSesionesAdmin.mockResolvedValue({ cerradas: 3 });
        $('#sessionAccount').value = 'ana@uclm.es';
        await submit('#sessionForm');

        expect(text('#confirmText')).toContain('ana@uclm.es');
        expect(api.cerrarSesionesAdmin).not.toHaveBeenCalled();
        await click('#confirmAcceptBtn');

        expect(api.cerrarSesionesAdmin).toHaveBeenCalledWith({ alcance: 'cuenta', email: 'ana@uclm.es' });
        expect(text('#adminToast')).toBe('3 sesiones cerradas.');
        expect(api.obtenerSaludAdmin).toHaveBeenCalledTimes(2);
    });

    test.each([['2026-12-23T10:00:30.000Z', '1 min'], ['2026-12-23T10:12:00.000Z', '12 min'], ['2026-12-23T13:05:00.000Z', '3 h 5 min'], ['2026-12-23T12:00:00.000Z', '2 h']])(
        'hasta %s faltan %s',
        (date, expected) => {
            const { formatRemaining } = require('./frontend/js/adminHealth.js');
            expect(formatRemaining(date, Date.parse('2026-12-23T10:00:00.000Z'))).toBe(expected);
        }
    );
});
