const { networkKey } = require('./loginLimiter');
const {
    createSignupLimiter,
    signupKey,
    SIGNUP_WINDOW_MS,
    MAX_SIGNUPS_PER_NETWORK
} = require('./signupLimiter');

const IP = '203.0.113.7';

// Cada prueba estrena contadores y reloj, así que ninguna hereda las altas de otra.
let signups;
let clock;
let limiter;

const createRepository = () => ({
    hit: async (key, { now, expiresAt }) => {
        const current = signups.get(key);
        const next = current && current.expiresAt > now
            ? { ...current, count: current.count + 1 }
            : { count: 1, expiresAt };
        signups.set(key, next);
        return next;
    },
    release: async (key) => { signups.get(key).count -= 1; }
});

const signUp = async (times, ip = IP) => {
    for (let i = 0; i < times; i += 1) {
        expect((await limiter.begin({ ip })).blocked).toBe(false);
    }
};

beforeEach(() => {
    signups = new Map();
    clock = new Date('2026-12-22T18:00:00.000Z');
    limiter = createSignupLimiter({ attemptRepository: createRepository(), now: () => clock });
});

describe('createSignupLimiter', () => {
    test('exige el repositorio', () => {
        expect(() => createSignupLimiter({})).toThrow(/attemptRepository/);
    });

    test('admite 50 altas por red y bloquea la siguiente indicando cuánto falta', async () => {
        await signUp(50);
        clock = new Date(clock.getTime() + 60 * 60 * 1000);

        await expect(limiter.begin({ ip: IP })).resolves.toEqual({ blocked: true, retryAfterSeconds: 23 * 60 * 60 });
    });

    test('el plazo termina a las 24 horas de la primera alta, aunque se insista durante el bloqueo', async () => {
        await signUp(MAX_SIGNUPS_PER_NETWORK);
        clock = new Date(clock.getTime() + SIGNUP_WINDOW_MS - 1000);
        await expect(limiter.begin({ ip: IP })).resolves.toEqual({ blocked: true, retryAfterSeconds: 1 });

        clock = new Date(clock.getTime() + 1000);
        await signUp(MAX_SIGNUPS_PER_NETWORK);
    });

    test('una ráfaga simultánea no supera el límite', async () => {
        const results = await Promise.all(Array.from({ length: 120 }, () => limiter.begin({ ip: IP })));

        expect(results.filter(({ blocked }) => !blocked)).toHaveLength(MAX_SIGNUPS_PER_NETWORK);
    });

    test('un alta descartada deja su hueco, también después de intentos bloqueados', async () => {
        await signUp(MAX_SIGNUPS_PER_NETWORK - 1);
        const last = await limiter.begin({ ip: IP });
        await limiter.begin({ ip: IP });
        await last.discard();

        await signUp(1);
        await expect(limiter.begin({ ip: IP })).resolves.toMatchObject({ blocked: true });
    });

    test('cambiar de dirección dentro del mismo prefijo IPv6 no da altas nuevas', async () => {
        await signUp(MAX_SIGNUPS_PER_NETWORK, '2001:db8:0:1::5');

        await expect(limiter.begin({ ip: '2001:db8:0:1::6' })).resolves.toMatchObject({ blocked: true });
        await expect(limiter.begin({ ip: '2001:db8:0:2::5' })).resolves.toMatchObject({ blocked: false });
    });

    test('no guarda la IP ni comparte contador con el inicio de sesión', () => {
        expect(signupKey(IP)).toMatch(/^[0-9a-f]{64}$/);
        expect(signupKey(IP)).not.toBe(networkKey(IP));
    });
});
