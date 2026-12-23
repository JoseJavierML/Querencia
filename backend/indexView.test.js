/**
 * @jest-environment jsdom
 */
// La portada: entrar y registrarse no deja en la consola ni el token ni la respuesta del servidor.
const fs = require('fs');
const path = require('path');

const PAGE = fs.readFileSync(path.join(__dirname, 'frontend', 'index.html'), 'utf8');
const SCRIPT = PAGE.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/^\s*import .*$/m, '');
const flush = async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve(); };

let api;
let output;

beforeEach(() => {
    document.body.innerHTML = PAGE.slice(PAGE.indexOf('<body'), PAGE.lastIndexOf('</body>'))
        .replace(/^<body[^>]*>/, '').replace(/<script[\s\S]*?<\/script>/g, '');
    const session = { token: 'token-de-prueba', user: { email: 'ana@querencia.es' } };
    api = { login: jest.fn(async () => session), registro: jest.fn(async () => ({ user: session.user })) };
    window.alert = jest.fn();
    // jsdom no navega: la entrada a El Muro solo deja un aviso en la consola.
    output = ['log', 'info', 'warn', 'error'].map((level) => jest.spyOn(console, level).mockImplementation(() => {}));
    new Function('api', SCRIPT)(api);
});

afterEach(() => jest.restoreAllMocks());

const submit = async (form, fields) => {
    Object.entries(fields).forEach(([id, value]) => { document.getElementById(id).value = value; });
    document.getElementById(form).dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
};
const printed = () => output.flatMap((spy) => spy.mock.calls).flat().map((value) => JSON.stringify(value) + String(value)).join(' ');

test('iniciar sesión no escribe el token en la consola', async () => {
    await submit('login-form', { 'login-email': 'ana@querencia.es', 'login-password': 'clave-de-prueba' });

    expect(api.login).toHaveBeenCalledWith('ana@querencia.es', 'clave-de-prueba');
    expect(printed()).not.toMatch(/token-de-prueba|ana@querencia/);
});

test('registrarse pide verificar el correo si la cuenta aún no puede entrar', async () => {
    api.login.mockRejectedValue(new Error('Debes verificar tu correo'));
    await submit('register-form', { 'reg-email': 'eva@querencia.es', 'reg-password': 'clave-de-prueba' });

    expect(api.registro).toHaveBeenCalledWith('eva@querencia.es', 'clave-de-prueba');
    expect(window.alert.mock.calls[0][0]).toContain('Revisa tu correo');
    expect(printed()).not.toMatch(/token-de-prueba|eva@querencia/);
});

test('la contraseña nueva pide el mismo mínimo que el servidor y la de entrar no pide ninguno', () => {
    expect(document.getElementById('reg-password').getAttribute('minlength')).toBe('8');
    expect(document.getElementById('login-password').hasAttribute('minlength')).toBe(false);
});

test('el acceso con Google es un enlace normal y ningún enlace lleva a ninguna parte', () => {
    expect(document.getElementById('google-auth-btn').getAttribute('href')).toBe('/api/auth/google');
    expect(document.querySelectorAll('a[href="#"]')).toHaveLength(0);
});
