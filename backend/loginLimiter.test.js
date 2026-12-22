const { toNetwork } = require('./clientIp');
const {
    createLoginLimiter,
    WINDOW_MS,
    MAX_PER_ACCOUNT,
    MAX_PER_NETWORK
} = require('./loginLimiter');

const ANA = { ip: '203.0.113.7', email: 'ana@uclm.es' };

// Cada prueba estrena repositorio y reloj, así que ninguna hereda los intentos de otra.
let attempts;
let clock;
let limiter;

const createRepository = () => ({
    hit: async (key, { now, expiresAt }) => {
        const current = attempts.get(key);
        const next = current && current.expiresAt > now
            ? { ...current, count: current.count + 1 }
            : { count: 1, expiresAt };
        attempts.set(key, next);
        return next;
    },
    release: async (key) => {
        const current = attempts.get(key);
        if (current && current.count > 0) attempts.set(key, { ...current, count: current.count - 1 });
    },
    clear: async (key) => { attempts.delete(key); }
});

const fail = async (times, request = ANA) => {
    for (let i = 0; i < times; i += 1) {
        expect((await limiter.begin(request)).blocked).toBe(false);
    }
};

beforeEach(() => {
    attempts = new Map();
    clock = new Date('2026-12-22T18:00:00.000Z');
    limiter = createLoginLimiter({ attemptRepository: createRepository(), now: () => clock });
});

describe('createLoginLimiter', () => {
    test('exige el repositorio', () => {
        expect(() => createLoginLimiter({})).toThrow(/attemptRepository/);
    });

    test('bloquea la cuenta tras 5 fallos e indica cuánto falta', async () => {
        await fail(MAX_PER_ACCOUNT);
        clock = new Date(clock.getTime() + 60 * 1000);

        await expect(limiter.begin(ANA)).resolves.toEqual({ blocked: true, retryAfterSeconds: 14 * 60 });
    });

    test('insistir durante el bloqueo no lo alarga', async () => {
        await fail(MAX_PER_ACCOUNT);
        clock = new Date(clock.getTime() + WINDOW_MS - 1000);
        await expect(limiter.begin(ANA)).resolves.toEqual({ blocked: true, retryAfterSeconds: 1 });

        clock = new Date(clock.getTime() + 1000);
        await expect(limiter.begin(ANA)).resolves.toMatchObject({ blocked: false });
    });

    test('las mayúsculas y los espacios del correo no dan intentos nuevos', async () => {
        await fail(MAX_PER_ACCOUNT);

        await expect(limiter.begin({ ...ANA, email: ' Ana@UCLM.es ' })).resolves.toMatchObject({ blocked: true });
    });

    test('el bloqueo no afecta a otra cuenta de la misma red ni a la misma cuenta desde otra', async () => {
        await fail(MAX_PER_ACCOUNT);

        await expect(limiter.begin({ ...ANA, email: 'luis@uclm.es' })).resolves.toMatchObject({ blocked: false });
        await expect(limiter.begin({ ...ANA, ip: '198.51.100.4' })).resolves.toMatchObject({ blocked: false });
    });

    test('un acceso correcto pone la cuenta a cero', async () => {
        await fail(MAX_PER_ACCOUNT - 1);
        await (await limiter.begin(ANA)).succeed();

        await fail(MAX_PER_ACCOUNT);
        await expect(limiter.begin(ANA)).resolves.toMatchObject({ blocked: true });
    });

    test('los intentos descartados no cuentan', async () => {
        for (let i = 0; i < MAX_PER_NETWORK * 2; i += 1) {
            const attempt = await limiter.begin(ANA);
            expect(attempt.blocked).toBe(false);
            await attempt.discard();
        }
    });

    test('una ráfaga simultánea no supera el límite', async () => {
        const results = await Promise.all(Array.from({ length: 40 }, () => limiter.begin(ANA)));

        expect(results.filter(({ blocked }) => !blocked)).toHaveLength(MAX_PER_ACCOUNT);
    });

    test('bloquea la red que prueba muchas cuentas distintas', async () => {
        for (let i = 0; i < MAX_PER_NETWORK; i += 1) {
            await fail(1, { ...ANA, email: `cuenta${i}@uclm.es` });
        }

        await expect(limiter.begin({ ...ANA, email: 'nueva@uclm.es' })).resolves.toMatchObject({ blocked: true });
        await expect(limiter.begin({ ip: '198.51.100.4', email: 'nueva@uclm.es' })).resolves.toMatchObject({ blocked: false });
    });

    test('insistir en una cuenta bloqueada no bloquea a toda la red', async () => {
        await fail(MAX_PER_ACCOUNT);
        for (let i = 0; i < MAX_PER_NETWORK * 2; i += 1) {
            await limiter.begin(ANA);
        }

        await expect(limiter.begin({ ...ANA, email: 'luis@uclm.es' })).resolves.toMatchObject({ blocked: false });
    });

    test('no guarda la IP ni el correo', async () => {
        await fail(1);

        expect(attempts.size).toBe(2);
        [...attempts.keys()].forEach((key) => expect(key).toMatch(/^[0-9a-f]{64}$/));
    });
});

describe('toNetwork', () => {
    test.each([
        ['203.0.113.7', '203.0.113.7'],
        ['::ffff:203.0.113.7', '203.0.113.7'],
        ['2001:db8:0:1::5', '2001:db8:0:1::/64'],
        ['2001:0DB8:0000:0001:ffff:1:2:3', '2001:db8:0:1::/64'],
        ['2001:db8::1', '2001:db8:0:0::/64']
    ])('%s pertenece a %s', (ip, network) => {
        expect(toNetwork(ip)).toBe(network);
    });
});
