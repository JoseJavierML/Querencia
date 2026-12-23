// Suscripciones contra una MongoDB real: altas repetidas, cambio de cuenta y dos envíos a la vez.
const crypto = require('crypto');
const os = require('os');
const mongoose = require('mongoose');
require('dotenv').config({ quiet: true });

const { PushSubscription, PushSubscriptionRepository: repository } = require('./pushSubscriptionModel');
const { createPushService } = require('./pushService');

const TEST_URI = (process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/querencia_test')
    .replace('/querencia?', '/querencia_test?');
const RUN = crypto.randomUUID();
const ANA = new mongoose.Types.ObjectId();
const BRUNO = new mongoose.Types.ObjectId();
const KEYS = { p256dh: 'p', auth: 'a' };
const endpoint = (name) => `https://fcm.googleapis.com/fcm/send/${RUN}-${name}`;
const mine = () => PushSubscription.find({ userId: { $in: [ANA, BRUNO] } }).sort({ endpoint: 1 }).lean();

beforeAll(async () => {
    await mongoose.connect(TEST_URI, { dbName: 'querencia_test', runtimeAdapters: { os } });
    await PushSubscription.init();
}, 30000);
// Solo se borra lo de esta ejecución.
afterEach(() => PushSubscription.deleteMany({ userId: { $in: [ANA, BRUNO] } }));
afterAll(() => mongoose.disconnect());

test('diez altas simultáneas del mismo navegador dejan una sola suscripción', async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => repository.save({ userId: ANA, endpoint: endpoint('a'), keys: KEYS })));

    expect(results.filter(({ created }) => created)).toHaveLength(1);
    expect(await mine()).toMatchObject([{ userId: ANA, endpoint: endpoint('a'), keys: KEYS, lastSentAt: null, createdAt: expect.any(Date) }]);
});

test('un navegador que cambia de cuenta deja de ser de la anterior', async () => {
    await repository.save({ userId: ANA, endpoint: endpoint('a'), keys: KEYS });
    expect(await repository.save({ userId: BRUNO, endpoint: endpoint('a'), keys: { p256dh: 'p2', auth: 'a2' } })).toEqual({ created: false });

    expect(await repository.findForUser(ANA)).toEqual([]);
    expect(await repository.findForUser(BRUNO, endpoint('a'))).toMatchObject([{ keys: { p256dh: 'p2', auth: 'a2' } }]);
});

test('nadie puede dar de baja el navegador de otra cuenta', async () => {
    await repository.save({ userId: ANA, endpoint: endpoint('a'), keys: KEYS });
    expect(await repository.deleteForUser(BRUNO, endpoint('a'))).toBe(0);
    expect(await repository.deleteForUser(ANA, endpoint('a'))).toBe(1);
});

test('al pasar del máximo se quedan los más recientes', async () => {
    for (const name of ['1', '2', '3']) await repository.save({ userId: ANA, endpoint: endpoint(name), keys: KEYS });
    await repository.save({ userId: BRUNO, endpoint: endpoint('otra'), keys: KEYS });

    expect(await repository.trimForUser(ANA, 2)).toBe(1);
    expect((await mine()).map((item) => item.endpoint)).toEqual([endpoint('2'), endpoint('3'), endpoint('otra')]);
});

test('dos envíos diarios a la vez avisan una sola vez a cada navegador', async () => {
    for (const name of ['1', '2', '3']) await repository.save({ userId: ANA, endpoint: endpoint(name), keys: KEYS });
    const sendNotification = jest.fn(async () => {});
    const createSender = () => createPushService({
        config: { enabled: true, publicKey: 'p', vapidDetails: {} },
        // Otras pruebas pueden compartir la colección: aquí solo cuentan las de esta ejecución.
        subscriptionRepository: { ...repository, findAll: mine },
        userRepository: {},
        veloRepository: { findByReleaseDate: async () => ({}) },
        loadWebPush: async () => ({ sendNotification }),
        logger: { warn: jest.fn() }
    });

    const summaries = await Promise.all([createSender().notifyToday(), createSender().notifyToday()]);
    expect(summaries[0].sent + summaries[1].sent).toBe(3);
    expect(sendNotification).toHaveBeenCalledTimes(3);
    expect((await mine()).every(({ lastSentAt }) => lastSentAt instanceof Date)).toBe(true);
    expect(await createSender().notifyToday()).toMatchObject({ subscriptions: 3, pending: 0, sent: 0 });
});
