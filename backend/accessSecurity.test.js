// Arranca el servidor real como en App Engine, con los repositorios en memoria.
process.env.GAE_ENV = 'standard';
process.env.BACKEND_URL = 'https://querencia.example';

const mockAttempts = new Map();
jest.mock('./loginAttemptModel', () => ({
    LoginAttemptRepository: {
        hit: async (key, { expiresAt }) => {
            const next = { count: (mockAttempts.get(key)?.count || 0) + 1, expiresAt };
            mockAttempts.set(key, next);
            return next;
        },
        release: async (key) => { mockAttempts.get(key).count -= 1; },
        clear: async (key) => { mockAttempts.delete(key); }
    }
}));
jest.mock('./sessionModel', () => ({ SessionRepository: { create: jest.fn() } }));
jest.mock('./userModel', () => ({ login: jest.fn() }));

const userModel = require('./userModel');
const { getClientIp } = require('./clientIp');
const { networkKey, MAX_PER_ACCOUNT } = require('./loginLimiter');
const { app } = require('./server');

const codedError = (code) => Object.assign(new Error('Credenciales incorrectas'), { code });

let server;
let url;

const login = (headers = {}, email = 'ana@uclm.es') => fetch(`${url}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Appengine-User-IP': '203.0.113.7', ...headers },
    body: JSON.stringify({ email, password: 'clave' })
});

const failLogins = async (times, headers) => {
    for (let i = 0; i < times; i += 1) {
        expect((await login(headers)).status).toBe(401);
    }
};

beforeAll(async () => {
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    url = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
    mockAttempts.clear();
    userModel.login.mockReset().mockRejectedValue(codedError('INVALID_CREDENTIALS'));
});

describe('Límite de intentos en POST /api/login', () => {
    test('el sexto intento responde 429 sin comprobar la contraseña, aunque sea la correcta', async () => {
        await failLogins(MAX_PER_ACCOUNT);
        userModel.login.mockReset().mockResolvedValue({ email: 'ana@uclm.es', role: 'usuario' });

        const response = await login();

        expect(response.status).toBe(429);
        expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(14 * 60);
        expect(await response.json()).toEqual({
            message: 'Demasiados intentos. Vuelve a probar en 15 minutos.',
            code: 'TOO_MANY_ATTEMPTS'
        });
        expect(userModel.login).not.toHaveBeenCalled();
    });

    test('dos personas con IP distinta no comparten el límite', async () => {
        await failLogins(MAX_PER_ACCOUNT);

        expect((await login({ 'X-Appengine-User-IP': '198.51.100.4' })).status).toBe(401);
    });

    test('cambiar X-Forwarded-For en cada petición no evita el bloqueo', async () => {
        for (let i = 0; i < MAX_PER_ACCOUNT; i += 1) {
            await failLogins(1, { 'X-Forwarded-For': `192.0.2.${i}` });
        }

        expect((await login({ 'X-Forwarded-For': '192.0.2.99' })).status).toBe(429);
    });

    test('sin la cabecera de App Engine usa la IP que añade el balanceador, no la que envía el cliente', async () => {
        await login({ 'X-Appengine-User-IP': '', 'X-Forwarded-For': '192.0.2.1, 203.0.113.7, 198.51.100.1' });

        expect([...mockAttempts.keys()]).toContain(networkKey('203.0.113.7'));
    });

    test('un acceso correcto reinicia la cuenta', async () => {
        await failLogins(MAX_PER_ACCOUNT - 1);
        userModel.login.mockResolvedValueOnce({ email: 'ana@uclm.es', role: 'usuario' });

        expect((await login()).status).toBe(200);
        await failLogins(MAX_PER_ACCOUNT);
    });

    test.each([
        ['una cuenta sin verificar', 'EMAIL_NOT_VERIFIED', 401],
        ['un error interno', undefined, 500]
    ])('%s no gasta intentos', async (_, code, status) => {
        userModel.login.mockRejectedValue(codedError(code));

        for (let i = 0; i <= MAX_PER_ACCOUNT; i += 1) {
            expect((await login()).status).toBe(status);
        }
    });

    test('fuera de App Engine se ignora la cabecera, que podría inventar el cliente', () => {
        const req = { get: () => '192.0.2.1', ip: '203.0.113.7' };

        expect(getClientIp(req)).toBe('192.0.2.1');
        process.env.GAE_ENV = '';
        expect(getClientIp(req)).toBe('203.0.113.7');
        process.env.GAE_ENV = 'standard';
    });
});

describe('CORS', () => {
    const preflight = (origin) => fetch(`${url}/api/diario`, {
        method: 'OPTIONS',
        headers: {
            Origin: origin,
            'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'authorization,content-type'
        }
    });

    test('el origen propio puede enviar la cabecera de autorización', async () => {
        const { headers } = await preflight('https://querencia.example');

        expect(headers.get('access-control-allow-origin')).toBe('https://querencia.example');
        expect(headers.get('access-control-allow-headers')).toMatch(/Authorization/);
    });

    test.each([
        'https://otra.example',
        'http://querencia.example',
        'https://querencia.example.otra.example',
        'null'
    ])('el origen %s no recibe permiso', async (origin) => {
        expect((await preflight(origin)).headers.get('access-control-allow-origin')).toBeNull();
        const response = await login({ Origin: origin });
        expect(response.headers.get('access-control-allow-origin')).toBeNull();
    });

    test('la web sigue funcionando sin cabecera Origin', async () => {
        expect((await fetch(url)).status).toBe(200);
        expect((await fetch(`${url}/api/session`)).status).toBe(401);
    });
});
