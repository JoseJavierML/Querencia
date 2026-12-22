// Necesita MongoDB: comprueba que de varias revisiones a la vez solo empieza una.
const os = require('os');
const mongoose = require('mongoose');
require('dotenv').config({ quiet: true });
const { LinkAudit, LinkAuditRepository } = require('./linkAuditModel');

const TEST_URI = (process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/querencia_test')
    .replace('/querencia?', '/querencia_test?');
const NOW = new Date('2026-12-23T10:00:00.000Z');
const minutes = (count) => new Date(NOW.getTime() + count * 60 * 1000);
const REPORT = {
    startedAt: NOW, finishedAt: minutes(1), total: 2, videos: 2, covers: 1, failures: 1, warnings: 0, unchecked: 0,
    issues: [{ vinylId: 'd1', title: 'La Marca', artist: 'Rocío Márquez', link: 'video', level: 'fallo', reason: 'video_no_existe', detail: null }]
};

beforeAll(async () => { await mongoose.connect(TEST_URI, { dbName: 'querencia_test', runtimeAdapters: { os } }); });
// Esta colección solo la usa esta prueba: guarda un único documento.
beforeEach(async () => { await LinkAudit.deleteMany({}); });
afterAll(async () => {
    await LinkAudit.deleteMany({});
    await mongoose.disconnect();
});

const start = (from = 0) => LinkAuditRepository.tryStart({ now: minutes(from), until: minutes(from + 3) });

test('de diez peticiones simultáneas solo empieza una', async () => {
    const started = await Promise.all(Array.from({ length: 10 }, () => start()));

    expect(started.filter(Boolean)).toHaveLength(1);
    expect(await LinkAudit.countDocuments()).toBe(1);
});

test('se puede empezar otra al terminar, al cancelar o al vencer el plazo', async () => {
    expect(await start()).toBe(true);
    expect(await start(1)).toBe(false);
    expect(await start(3)).toBe(true);
    await LinkAuditRepository.cancel();
    expect(await start(4)).toBe(true);
    await LinkAuditRepository.finish(REPORT);
    expect(await start(5)).toBe(true);
});

test('guarda un solo informe y el nuevo sustituye al anterior', async () => {
    await LinkAuditRepository.finish(REPORT);
    await LinkAuditRepository.finish({ ...REPORT, failures: 0, issues: [] });

    expect(await LinkAudit.countDocuments()).toBe(1);
    expect(await LinkAuditRepository.findLast()).toMatchObject({ runningUntil: null, report: { failures: 0, issues: [] } });
});
