/**
 * @jest-environment jsdom
 */
// Control de avisos de El Velo: qué se enseña en cada caso y qué pasa al activarlos o quitarlos.
const fs = require('fs');
const path = require('path');

jest.mock('./frontend/js/api.js', () => ({
    api: { configuracionAvisos: jest.fn(), activarAvisos: jest.fn(), desactivarAvisos: jest.fn(), probarAvisos: jest.fn() }
}));
jest.mock('./frontend/js/auth.js', () => ({ obtenerUsuarioActual: jest.fn() }));

const { api } = require('./frontend/js/api.js');
const { obtenerUsuarioActual } = require('./frontend/js/auth.js');
const { ApiError } = require('./frontend/js/apiError.js');
const { initVeloNotices } = require('./frontend/js/veloNotices.js');

const PUBLIC_KEY = 'BAECAwQ';
const SECTION = /<section id="veloNotices"[\s\S]*?<\/section>/.exec(fs.readFileSync(path.join(__dirname, 'frontend', 'velo.html'), 'utf8'))[0];
const $ = (id) => document.getElementById(id);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const click = async (id) => { $(id).click(); await flush(); };

let current;
let pushManager;

const createSubscription = (endpoint = 'https://fcm.googleapis.com/a', key = [4, 1, 2, 3, 4]) => ({
    endpoint,
    options: { applicationServerKey: new Uint8Array(key).buffer },
    toJSON: () => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } }),
    unsubscribe: jest.fn(async () => { current = null; return true; })
});

const open = async ({ enabled = true, permission = 'default', subscription = null, supported = true, role = 'usuario' } = {}) => {
    document.body.innerHTML = SECTION;
    current = subscription;
    pushManager = {
        getSubscription: jest.fn(async () => current),
        subscribe: jest.fn(async () => { current = createSubscription('https://fcm.googleapis.com/nueva'); return current; })
    };
    const registration = supported ? { pushManager } : undefined;
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => registration } });
    window.PushManager = class {};
    window.Notification = { permission, requestPermission: jest.fn(async () => 'granted') };
    obtenerUsuarioActual.mockReturnValue({ email: 'ana@uclm.es', rol: role });
    api.configuracionAvisos.mockResolvedValue({ pushEnabled: enabled, publicKey: enabled ? PUBLIC_KEY : null });
    await initVeloNotices();
};

beforeEach(() => {
    jest.clearAllMocks();
    api.activarAvisos.mockResolvedValue({});
    api.desactivarAvisos.mockResolvedValue({});
    api.probarAvisos.mockResolvedValue({ sent: 1 });
});

describe('Qué se enseña', () => {
    test.each([
        ['el servidor no tiene claves VAPID', { enabled: false }],
        ['el navegador no los admite o aún no hay Service Worker', { supported: false }]
    ])('nada si %s', async (_name, options) => {
        await open(options);
        expect($('veloNotices').hidden).toBe(true);
        expect(window.Notification.requestPermission).not.toHaveBeenCalled();
    });

    test('nada si la configuración falla, y El Velo sigue funcionando', async () => {
        await open();
        api.configuracionAvisos.mockRejectedValue(new Error('Sin red'));
        document.body.innerHTML = SECTION;
        await expect(initVeloNotices()).resolves.toBeUndefined();
        expect($('veloNotices').hidden).toBe(true);
    });

    test('la explicación y el botón, sin pedir permiso hasta que se pulsa', async () => {
        await open();
        expect([$('veloNotices').hidden, $('noticesToggle').textContent, $('noticesTest').hidden]).toEqual([false, 'Activar avisos', true]);
        expect($('noticesHint').textContent).toContain('El navegador te pedirá permiso');
        expect(window.Notification.requestPermission).not.toHaveBeenCalled();
    });

    test('cómo desbloquearlos si se denegó el permiso', async () => {
        await open({ permission: 'denied' });
        expect([$('noticesText').textContent, $('noticesToggle').hidden]).toEqual(['Los avisos están bloqueados en este navegador.', true]);
    });

    test('si ya estaban activados se confirman en el servidor', async () => {
        await open({ permission: 'granted', subscription: createSubscription() });
        expect($('noticesToggle').textContent).toBe('Desactivar avisos');
        expect(api.activarAvisos).toHaveBeenCalledWith({ endpoint: 'https://fcm.googleapis.com/a', keys: { p256dh: 'p', auth: 'a' } });
        expect(pushManager.subscribe).not.toHaveBeenCalled();
    });

    test('si la clave del servidor cambió, la suscripción se renueva', async () => {
        const old = createSubscription('https://fcm.googleapis.com/vieja', [4, 9, 9, 9, 9]);
        await open({ permission: 'granted', subscription: old });

        expect(old.unsubscribe).toHaveBeenCalled();
        expect(pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: PUBLIC_KEY });
        expect($('noticesToggle').textContent).toBe('Desactivar avisos');
    });
});

describe('Activar y desactivar', () => {
    test('activar pide permiso, suscribe el navegador y lo guarda', async () => {
        await open();
        await click('noticesToggle');

        expect(pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: PUBLIC_KEY });
        expect(api.activarAvisos).toHaveBeenCalledWith(current.toJSON());
        expect([$('noticesText').textContent, $('noticesToggle').textContent, $('noticesToggle').disabled])
            .toEqual(['Avisos activados en este dispositivo.', 'Desactivar avisos', false]);
    });

    test.each([
        ['denied', 'Los avisos están bloqueados en este navegador.', ''],
        ['default', 'Un aviso al día cuando haya pista nueva en El Velo.', 'Sin permiso no se pueden enviar avisos.']
    ])('si el permiso queda en %s no se suscribe', async (permission, text, status) => {
        await open();
        window.Notification.requestPermission.mockResolvedValue(permission);
        await click('noticesToggle');

        expect(pushManager.subscribe).not.toHaveBeenCalled();
        expect([$('noticesText').textContent, $('noticesStatus').textContent]).toEqual([text, status]);
    });

    test('si el servidor no la guarda, tampoco queda en el navegador', async () => {
        await open();
        api.activarAvisos.mockRejectedValue(new ApiError(503, 'Los avisos no están disponibles ahora mismo', 'PUSH_DISABLED'));
        await click('noticesToggle');

        expect(current).toBeNull();
        expect([$('noticesToggle').textContent, $('noticesStatus').textContent]).toEqual(['Activar avisos', 'Los avisos no están disponibles ahora mismo']);
    });

    test('un error del navegador se explica en español', async () => {
        await open();
        pushManager.subscribe.mockRejectedValue(new Error('Registration failed - push service error'));
        await click('noticesToggle');
        expect($('noticesStatus').textContent).toBe('No se pudieron activar los avisos en este navegador.');
    });

    test('desactivar los quita del servidor y del navegador', async () => {
        const subscription = createSubscription();
        await open({ permission: 'granted', subscription });
        await click('noticesToggle');

        expect(api.desactivarAvisos).toHaveBeenCalledWith(subscription.endpoint);
        expect(subscription.unsubscribe).toHaveBeenCalled();
        expect($('noticesToggle').textContent).toBe('Activar avisos');
    });
});

describe('Aviso de prueba', () => {
    test('solo lo ve un administrador con los avisos activados', async () => {
        await open({ permission: 'granted', subscription: createSubscription() });
        expect($('noticesTest').hidden).toBe(true);
        await open({ role: 'admin' });
        expect($('noticesTest').hidden).toBe(true);
        await open({ role: 'admin', permission: 'granted', subscription: createSubscription() });
        expect($('noticesTest').hidden).toBe(false);
    });

    test.each([[1, 'Aviso de prueba enviado.'], [0, 'El aviso de prueba no se pudo entregar.']])('con %i envíos dice el resultado', async (sent, text) => {
        await open({ role: 'admin', permission: 'granted', subscription: createSubscription() });
        api.probarAvisos.mockResolvedValue({ sent });
        await click('noticesTest');
        expect(api.probarAvisos).toHaveBeenCalledWith('https://fcm.googleapis.com/a');
        expect($('noticesStatus').textContent).toBe(text);
    });
});
