/**
 * @jest-environment jsdom
 */
// Cerrar sesión en un equipo compartido: nada de El Diario se queda en el dispositivo.
jest.mock('./frontend/js/diaryOutbox.js', () => ({ diaryOutbox: { count: jest.fn(), clear: jest.fn() } }));
jest.mock('./frontend/js/pushDevice.js', () => ({ pushDevice: { getSubscription: jest.fn() } }));

const { diaryOutbox } = require('./frontend/js/diaryOutbox.js');
const { pushDevice } = require('./frontend/js/pushDevice.js');
const { renderHeader, solicitarCierreSesion } = require('./frontend/js/auth.js');

const flush = async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve(); };

beforeEach(() => {
    localStorage.setItem('token', 'token-de-prueba');
    localStorage.setItem('querencia_token', 'token-de-prueba');
    localStorage.setItem('querencia_user', JSON.stringify({ email: 'ana@uclm.es', role: 'admin' }));
    diaryOutbox.count.mockReset().mockResolvedValue({ pending: 0, drafts: 0 });
    diaryOutbox.clear.mockReset().mockResolvedValue();
    pushDevice.getSubscription.mockReset().mockResolvedValue(null);
    global.fetch = jest.fn(async () => ({ status: 200 }));
    window.confirm = jest.fn(() => true);
    // jsdom no navega: la redirección a index.html solo deja un aviso en la consola.
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => { jest.restoreAllMocks(); delete window.ejecutarLogout; });

test('cierra la sesión en el servidor, vacía el dispositivo y borra la sesión local', async () => {
    expect(await solicitarCierreSesion()).toBe(true);

    expect(fetch).toHaveBeenCalledWith('/api/logout', { method: 'POST', headers: { Authorization: 'Bearer token-de-prueba' } });
    expect(diaryOutbox.clear).toHaveBeenCalled();
    expect(localStorage).toHaveLength(0);
    expect(window.confirm).not.toHaveBeenCalled();
});

test.each([
    [{ pending: 1, drafts: 0 }, '1 eco sin sincronizar en El Diario'],
    [{ pending: 2, drafts: 1 }, '2 ecos sin sincronizar y 1 borrador sin guardar en El Diario']
])('con %j avisa antes, y si se cancela no toca nada', async (count, expected) => {
    diaryOutbox.count.mockResolvedValue(count);
    window.confirm.mockReturnValue(false);

    expect(await solicitarCierreSesion()).toBe(false);
    expect(window.confirm.mock.calls[0][0]).toContain(expected);
    expect(fetch).not.toHaveBeenCalled();
    expect(diaryOutbox.clear).not.toHaveBeenCalled();
    expect(localStorage.getItem('token')).toBe('token-de-prueba');

    window.confirm.mockReturnValue(true);
    expect(await solicitarCierreSesion()).toBe(true);
    expect(diaryOutbox.clear).toHaveBeenCalled();
});

test('sin conexión o sin IndexedDB también se sale de la cuenta', async () => {
    fetch.mockRejectedValue(new TypeError('Failed to fetch'));
    diaryOutbox.count.mockRejectedValue(new Error('No disponible'));
    diaryOutbox.clear.mockRejectedValue(new Error('No disponible'));

    expect(await solicitarCierreSesion()).toBe(true);
    expect(localStorage).toHaveLength(0);
});

describe('Avisos de El Velo', () => {
    const subscription = () => ({ endpoint: 'https://fcm.googleapis.com/a', unsubscribe: jest.fn(async () => true) });

    test('se quitan del servidor antes de cerrar la sesión, y también del navegador', async () => {
        const current = subscription();
        pushDevice.getSubscription.mockResolvedValue(current);
        await solicitarCierreSesion();

        expect(fetch.mock.calls.map(([url, { method }]) => `${method} ${url}`)).toEqual(['DELETE /api/push/unsubscribe', 'POST /api/logout']);
        expect(fetch.mock.calls[0][1]).toMatchObject({ headers: { Authorization: 'Bearer token-de-prueba' }, body: JSON.stringify({ endpoint: current.endpoint }) });
        expect(current.unsubscribe).toHaveBeenCalled();
    });

    test('si se cancela el cierre, siguen activados', async () => {
        diaryOutbox.count.mockResolvedValue({ pending: 1, drafts: 0 });
        window.confirm.mockReturnValue(false);
        await solicitarCierreSesion();
        expect(pushDevice.getSubscription).not.toHaveBeenCalled();
    });

    test.each([
        ['falla', async () => { throw new Error('Bloqueado'); }],
        ['no responde', () => new Promise(() => {})]
    ])('si el navegador %s, se sale igual', async (_name, getSubscription) => {
        jest.useFakeTimers();
        pushDevice.getSubscription.mockImplementation(getSubscription);
        const closing = solicitarCierreSesion();
        await jest.advanceTimersByTimeAsync(3000);
        jest.useRealTimers();

        expect(await closing).toBe(true);
        expect(localStorage).toHaveLength(0);
    });
});

test('una sesión ya caducada no impide salir', async () => {
    fetch.mockResolvedValue({ status: 401 });
    expect(await solicitarCierreSesion()).toBe(true);
});

test.each(['muro', 'velo', 'archivo', 'admin'])('el botón de %s.html, que no tiene cierre propio, también cierra la sesión en el servidor', async (page) => {
    document.body.innerHTML = '<div data-auth-header></div>';
    window.history.pushState({}, '', `/${page}.html`);
    renderHeader();
    document.getElementById('logoutBtn').click();
    await flush();

    expect(fetch).toHaveBeenCalledWith('/api/logout', expect.objectContaining({ method: 'POST' }));
    expect(localStorage).toHaveLength(0);
});
