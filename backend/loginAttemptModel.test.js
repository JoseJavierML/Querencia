// Necesita MongoDB: comprueba que contar y caducar ocurre en una sola operación atómica.
const crypto = require('crypto');
const os = require('os');
const mongoose = require('mongoose');
require('dotenv').config({ quiet: true });
const { LoginAttempt, LoginAttemptRepository } = require('./loginAttemptModel');

const TEST_URI = (process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/querencia_test')
    .replace('/querencia?', '/querencia_test?');

const now = new Date();
const inMinutes = (minutes) => new Date(now.getTime() + minutes * 60 * 1000);

// Claves propias de cada prueba: otras suites usan la misma colección a la vez.
let key;
const keys = [];

beforeAll(async () => {
    await mongoose.connect(TEST_URI, { dbName: 'querencia_test', runtimeAdapters: { os } });
    await LoginAttempt.init();
});

beforeEach(() => {
    key = `prueba-${crypto.randomUUID()}`;
    keys.push(key);
});

afterAll(async () => {
    await LoginAttempt.deleteMany({ _id: { $in: keys } });
    await mongoose.disconnect();
});

describe('LoginAttemptRepository', () => {
    test('cuenta todos los intentos simultáneos sin perder ninguno', async () => {
        const results = await Promise.all(Array.from({ length: 20 }, () => (
            LoginAttemptRepository.hit(key, { now, expiresAt: inMinutes(15) })
        )));

        expect(results.map(({ count }) => count).sort((a, b) => a - b))
            .toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    });

    test('conserva el plazo mientras está abierto y empieza de cero cuando vence', async () => {
        await LoginAttemptRepository.hit(key, { now, expiresAt: inMinutes(15) });

        const second = await LoginAttemptRepository.hit(key, { now: inMinutes(5), expiresAt: inMinutes(20) });
        expect(second).toMatchObject({ count: 2, expiresAt: inMinutes(15) });

        const third = await LoginAttemptRepository.hit(key, { now: inMinutes(15), expiresAt: inMinutes(30) });
        expect(third).toMatchObject({ count: 1, expiresAt: inMinutes(30) });
    });

    test('devolver un intento nunca deja el contador en negativo', async () => {
        await LoginAttemptRepository.hit(key, { now, expiresAt: inMinutes(15) });
        await LoginAttemptRepository.release(key);
        await LoginAttemptRepository.release(key);

        expect(await LoginAttempt.findById(key).lean()).toMatchObject({ count: 0 });

        await LoginAttemptRepository.clear(key);
        expect(await LoginAttempt.findById(key).lean()).toBeNull();
    });

    test('cuenta los contadores que llegan a su límite, sin devolver la clave', async () => {
        // Un tipo propio de esta ejecución: otras suites usan la colección a la vez.
        const kind = key;
        const hit = (name, times, expiresAt = inMinutes(15)) => {
            keys.push(name);
            return Promise.all(Array.from({ length: times }, () => LoginAttemptRepository.hit(name, { now, expiresAt, kind })));
        };
        await Promise.all([hit(`${key}-a`, 6), hit(`${key}-b`, 4), hit(`${key}-c`, 1), hit(`${key}-d`, 6, inMinutes(1))]);
        const later = inMinutes(2);

        expect(await LoginAttemptRepository.countReached([{ kind, count: 5 }], later)).toBe(1);
        expect(await LoginAttemptRepository.countReached([{ kind, count: 4 }, { kind: 'otro-tipo', count: 1 }], later)).toBe(2);
        expect(await LoginAttemptRepository.findReached([{ kind, count: 4 }], later, 10)).toEqual([
            { kind, count: 6, expiresAt: inMinutes(15) },
            { kind, count: 4, expiresAt: inMinutes(15) }
        ]);
        expect(await LoginAttemptRepository.findReached([{ kind, count: 4 }], later, 1)).toHaveLength(1);
        expect(await LoginAttemptRepository.countOpen(later)).toBeGreaterThanOrEqual(3);
    });

    test('la colección tiene el índice TTL sobre la fecha de caducidad', async () => {
        expect(await LoginAttempt.collection.indexes()).toContainEqual(expect.objectContaining({
            key: { expiresAt: 1 },
            expireAfterSeconds: 0
        }));
    });
});
