/**
 * @jest-environment jsdom
 */
const fs = require('fs');
const path = require('path');

jest.mock('./frontend/js/api.js', () => ({
    api: {
        comprobarAccesoAdmin: jest.fn(),
        listarUsuarios: jest.fn(),
        eliminarUsuario: jest.fn(),
        listarPistasVelo: jest.fn(),
        crearPistaVelo: jest.fn(),
        actualizarPistaVelo: jest.fn(),
        reordenarPistasVelo: jest.fn()
    }
}));

jest.mock('./frontend/js/vinylPicker.js', () => ({
    createVinylPicker: jest.fn(() => ({
        clear: jest.fn(),
        setValue: jest.fn(),
        getVinyl: jest.fn(() => null),
        getValue: jest.fn(() => null)
    }))
}));

const PAGE_HTML = fs.readFileSync(path.join(__dirname, 'frontend', 'admin.html'), 'utf8');
const PAGE_BODY = (() => {
    const body = PAGE_HTML.slice(PAGE_HTML.indexOf('<body'), PAGE_HTML.lastIndexOf('</body>'));
    return body
        .replace(/^<body[^>]*>/, '')
        .replace(/<script[\s\S]*?<\/script>/g, '');
})();

const ADMIN = { email: 'admin@querencia.es', role: 'admin' };
const USERS = [
    { email: 'admin@querencia.es', role: 'admin', status: 'activo' },
    { email: 'lucia@uclm.es', role: 'usuario', status: 'activo' },
    { email: 'mateo@uclm.es', role: 'usuario', status: 'pendiente' }
];
const TRACKS = [
    { _id: 't1', releaseDate: '2026-12-01T00:00:00.000Z', title: 'Pasada', artist: 'A', status: 'past', reflectionCount: 4 },
    { _id: 't2', releaseDate: '2026-12-05T00:00:00.000Z', title: 'Hoy', artist: 'B', status: 'today', reflectionCount: 1 },
    { _id: 't3', releaseDate: '2026-12-09T00:00:00.000Z', title: 'Futura', artist: 'C', status: 'future', reflectionCount: 0 }
];

const flush = async (rounds = 5) => {
    for (let index = 0; index < rounds; index += 1) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
};

const $ = (selector) => document.querySelector(selector);
const text = (selector) => $(selector).textContent.trim();
const rows = () => Array.from(document.querySelectorAll('#usersList .user-row'));
const apiError = (status, message) => Object.assign(new Error(message), { status });

let api;

const bootPage = async ({
    access = { message: 'ok' },
    users = USERS,
    tracks = TRACKS,
    user = ADMIN
} = {}) => {
    jest.resetModules();
    localStorage.clear();
    if (user) {
        localStorage.setItem('token', 'token-de-prueba');
        localStorage.setItem('querencia_user', JSON.stringify(user));
    }
    document.body.innerHTML = PAGE_BODY;

    ({ api } = require('./frontend/js/api.js'));
    const mockResult = (fn, value) => (value instanceof Error ? fn.mockRejectedValue(value) : fn.mockResolvedValue(value));
    mockResult(api.comprobarAccesoAdmin, access);
    mockResult(api.listarUsuarios, users);
    mockResult(api.listarPistasVelo, tracks);

    require('./frontend/js/admin.js');
    await flush();
};

beforeAll(() => {
    Element.prototype.scrollIntoView = jest.fn();
});

afterEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
});

describe('Panel de administración: estructura', () => {
    test('no conserva restos de la versión anterior', () => {
        expect(PAGE_HTML).not.toMatch(/alert\(|confirm\(/);
        expect(PAGE_HTML).not.toMatch(/MutationObserver/);
        expect(PAGE_HTML).not.toMatch(/Seguro|tiempo real|admin@querencia\.es/);
        expect(PAGE_HTML).not.toMatch(/role-select|role-editor|usersTable/);
    });

    test('la regla [hidden] prevalece sobre los botones en línea flexible', () => {
        expect(PAGE_HTML).toMatch(/\[hidden\]\s*\{\s*display:\s*none\s*!important;\s*\}/);
    });

    test('la navegación es la misma que en el resto de vistas', () => {
        document.body.innerHTML = PAGE_BODY;
        const links = Array.from(document.querySelectorAll('.nav-links .nav-link')).map((link) => link.getAttribute('href'));
        expect(links).toEqual(['muro.html', 'diario.html', 'velo.html', 'archivo.html']);
        expect($('[data-auth-header]').children).toHaveLength(0);
    });
});

describe('Panel de administración: acceso', () => {
    test('sin sesión redirige al inicio y no pide datos', async () => {
        // jsdom no implementa la navegación y lo anota en consola; basta con que no se pidan datos.
        const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
        await bootPage({ user: null });
        consoleSpy.mockRestore();

        expect(api.comprobarAccesoAdmin).not.toHaveBeenCalled();
        expect(api.listarUsuarios).not.toHaveBeenCalled();
    });

    test('con 403 muestra el aviso de acceso reservado y oculta el panel', async () => {
        await bootPage({ access: apiError(403, 'Acceso denegado'), user: { email: 'ana@uclm.es', role: 'usuario' } });

        expect($('#adminGate').hidden).toBe(false);
        expect($('#adminContent').hidden).toBe(true);
        expect(text('#adminGateTitle')).toBe('Acceso reservado.');
        expect(api.listarUsuarios).not.toHaveBeenCalled();
        expect(api.listarPistasVelo).not.toHaveBeenCalled();
    });

    test('si la comprobación falla por otro motivo lo explica sin hablar de permisos', async () => {
        await bootPage({ access: apiError(500, 'Error interno del servidor') });

        expect($('#adminGate').hidden).toBe(false);
        expect(text('#adminGateTitle')).toBe('No se pudo abrir el panel.');
        expect(text('#adminGateText')).toBe('Error interno del servidor');
    });
});

describe('Panel de administración: oyentes', () => {
    test('pinta cada cuenta con su rol, su estado y las métricas reales', async () => {
        await bootPage();

        expect(rows()).toHaveLength(3);
        expect(rows()[2].textContent).toContain('mateo@uclm.es');
        expect(Array.from(rows()[2].querySelectorAll('.tag')).map((tag) => tag.textContent))
            .toEqual(['Oyente', 'Sin verificar']);
        expect(text('#metricUsers')).toBe('3');
        expect(text('#metricAdmins')).toBe('1');
        expect(text('#metricPending')).toBe('1');
        expect(text('#metricQueue')).toBe('2');
        expect(text('#usersCount')).toBe('3 cuentas');
        expect($('#usersState').hidden).toBe(true);
    });

    test('la cuenta propia se marca y no ofrece el botón de eliminar', async () => {
        await bootPage();

        const own = rows()[0];
        expect(own.textContent).toContain('Tu cuenta');
        expect(own.querySelector('button')).toBeNull();
        expect(rows()[1].querySelector('button.is-danger').textContent).toBe('Eliminar');
    });

    test('la búsqueda filtra por correo, rol o estado y avisa si no hay coincidencias', async () => {
        await bootPage();
        const search = $('#userSearchInput');

        search.value = 'sin verificar';
        search.dispatchEvent(new Event('input'));
        expect(rows().map((row) => row.dataset.email)).toEqual(['mateo@uclm.es']);
        expect(text('#usersCount')).toBe('1 de 3 cuentas');

        search.value = 'nadie';
        search.dispatchEvent(new Event('input'));
        expect(rows()).toHaveLength(0);
        expect($('#usersState').hidden).toBe(false);
        expect(text('#usersStateText')).toBe('Ningún oyente coincide con la búsqueda.');
    });

    test('sin cuentas muestra un estado vacío', async () => {
        await bootPage({ users: [] });

        expect(text('#usersStateText')).toBe('Todavía no hay oyentes registrados.');
        expect($('#usersRetryBtn').hidden).toBe(true);
    });

    test('un error de carga se muestra con un botón para reintentar', async () => {
        await bootPage({ users: apiError(500, 'No se pudo obtener la lista de usuarios.') });

        expect($('#usersState').classList.contains('is-error')).toBe(true);
        expect(text('#usersStateText')).toBe('No se pudo obtener la lista de usuarios.');
        expect($('#usersRetryBtn').hidden).toBe(false);

        api.listarUsuarios.mockResolvedValue(USERS);
        $('#usersRetryBtn').click();
        await flush();

        expect(rows()).toHaveLength(3);
        expect($('#usersState').hidden).toBe(true);
    });
});

describe('Panel de administración: borrado con confirmación integrada', () => {
    const openConfirm = async (setup = () => {}) => {
        await bootPage();
        setup();
        rows()[1].querySelector('button').click();
        await flush();
    };

    test('pide confirmación en un diálogo propio y cancelar no borra nada', async () => {
        await openConfirm();

        expect($('#confirmModal').hidden).toBe(false);
        expect(text('#confirmText')).toContain('lucia@uclm.es');
        expect(document.activeElement).toBe($('#confirmCancelBtn'));

        $('#confirmCancelBtn').click();
        await flush();

        expect($('#confirmModal').hidden).toBe(true);
        expect(api.eliminarUsuario).not.toHaveBeenCalled();
        expect(rows()).toHaveLength(3);
    });

    test('avisa de forma explícita cuando la cuenta es de otro administrador', async () => {
        await bootPage({ users: [...USERS, { email: 'otro@querencia.es', role: 'admin', status: 'activo' }] });
        rows()[3].querySelector('button').click();
        await flush();

        expect(text('#confirmTitle')).toBe('Eliminar administrador.');
        expect(text('#confirmText')).toContain('otro@querencia.es');
        expect(text('#confirmAcceptBtn')).toBe('Eliminar administrador');
    });

    test('Escape cierra el diálogo sin borrar', async () => {
        await openConfirm();

        $('#confirmModal').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await flush();

        expect($('#confirmModal').hidden).toBe(true);
        expect(api.eliminarUsuario).not.toHaveBeenCalled();
    });

    test('al confirmar borra la cuenta, actualiza la lista y lo avisa', async () => {
        await openConfirm(() => api.eliminarUsuario.mockResolvedValue({ message: 'ok' }));

        $('#confirmAcceptBtn').click();
        await flush();

        expect(api.eliminarUsuario).toHaveBeenCalledWith('lucia@uclm.es');
        expect(rows().map((row) => row.dataset.email)).toEqual(['admin@querencia.es', 'mateo@uclm.es']);
        expect(text('#metricUsers')).toBe('2');
        expect($('#adminToast').hidden).toBe(false);
        expect(text('#adminToast')).toBe('La cuenta lucia@uclm.es se ha eliminado.');
    });

    test('si el borrado falla, la fila se conserva y el error se avisa sin ventanas nativas', async () => {
        const alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => {});
        await openConfirm(() => api.eliminarUsuario.mockRejectedValue(apiError(500, 'No se pudo eliminar el usuario.')));

        $('#confirmAcceptBtn').click();
        await flush();

        expect(rows()).toHaveLength(3);
        expect(rows()[1].querySelector('button').disabled).toBe(false);
        expect($('#adminToast').classList.contains('is-error')).toBe(true);
        expect(text('#adminToast')).toBe('No se pudo eliminar el usuario.');
        expect(alertSpy).not.toHaveBeenCalled();
        alertSpy.mockRestore();
    });
});

describe('Panel de administración: cola del Velo', () => {
    test('cada pista expone sus celdas etiquetadas y solo se editan las que nadie ha escuchado', async () => {
        await bootPage();

        const trackRows = Array.from(document.querySelectorAll('#veloTracksBody tr'));
        expect(trackRows).toHaveLength(3);
        expect(trackRows[0].querySelector('.status-cell').textContent).toBe('Pasada');
        expect(trackRows[0].querySelector('.actions-cell button')).toBeNull();
        expect(trackRows[1].querySelector('.actions-cell button')).toBeNull();
        expect(trackRows[1].querySelector('.actions-cell').textContent).toBe('Ya escuchada');
        expect(trackRows[2].querySelector('.reflections-cell').dataset.label).toBe('Reflexiones');
        expect(trackRows[2].querySelector('.actions-cell button').textContent).toBe('Editar');
        expect(text('#veloQueueStatus')).toBe('3 pistas en la cola');
        expect($('#veloCancelEditBtn').hidden).toBe(true);
    });

    test('sin pistas invita a programar la primera', async () => {
        await bootPage({ tracks: [] });

        expect(text('#veloTracksBody')).toBe('No hay pistas programadas. Usa el formulario para programar la primera.');
        expect(text('#metricQueue')).toBe('0');
    });

    test('un error de la cola se puede reintentar', async () => {
        await bootPage({ tracks: apiError(500, 'Fallo de red') });

        expect(text('#veloQueueStatus')).toBe('Error de sincronización');
        expect($('#veloRetryBtn').hidden).toBe(false);

        api.listarPistasVelo.mockResolvedValue(TRACKS);
        $('#veloRetryBtn').click();
        await flush();

        expect(document.querySelectorAll('#veloTracksBody tr')).toHaveLength(3);
        expect($('#veloRetryBtn').hidden).toBe(true);
    });

    test('editar muestra el botón de cancelar y guardar avisa con un mensaje integrado', async () => {
        await bootPage();
        api.actualizarPistaVelo.mockResolvedValue({});

        document.querySelector('#veloTracksBody tr[data-track-id="t3"] .actions-cell button').click();
        expect($('#veloCancelEditBtn').hidden).toBe(false);
        expect($('#veloTitle').value).toBe('Futura');

        $('#veloAudioUrl').value = 'https://example.com/futura.mp3';
        $('#veloTrackForm').dispatchEvent(new Event('submit', { cancelable: true }));
        await flush();

        expect(api.actualizarPistaVelo).toHaveBeenCalledWith('t3', expect.objectContaining({ title: 'Futura' }));
        expect(text('#adminToast')).toBe('Pista actualizada.');
        expect($('#veloCancelEditBtn').hidden).toBe(true);
    });
});

describe('Cabecera: entrada al panel para administradores', () => {
    const renderOn = (pathname, user) => {
        jest.resetModules();
        localStorage.clear();
        localStorage.setItem('token', 'token-de-prueba');
        localStorage.setItem('querencia_user', JSON.stringify(user));
        window.history.pushState({}, '', pathname);
        document.body.innerHTML = '<div class="nav-actions" data-auth-header></div>';
        const { renderHeader } = require('./frontend/js/auth.js');
        renderHeader();
        return $('#userProfileBadge');
    };

    afterAll(() => {
        window.history.pushState({}, '', '/');
    });

    test('para un administrador, la insignia enlaza con admin.html', () => {
        const badge = renderOn('/muro.html', ADMIN);

        expect(badge.tagName).toBe('A');
        expect(badge.getAttribute('href')).toBe('admin.html');
        expect(badge.textContent).toContain('admin@querencia.es');
    });

    test('para un oyente, o ya dentro del panel, la insignia no es un enlace', () => {
        expect(renderOn('/muro.html', { email: 'ana@uclm.es', role: 'usuario' }).tagName).toBe('DIV');
        expect(renderOn('/admin.html', ADMIN).tagName).toBe('DIV');
    });
});
