// Arranca el servidor real contra una MongoDB real y recorre el panel de contenidos: índices
// únicos, debates guardados antes de poder programarlos y cambios que llegan a El Velo.
const crypto = require('crypto');
const os = require('os');
const mongoose = require('mongoose');
require('dotenv').config({ quiet: true });

// Los usuarios van a su propia colección: userModel.test.js vacía la suya y se ejecuta a la vez.
jest.mock('./userModel', () => {
    const { model, Schema } = require('mongoose');
    const User = model('User', new Schema({ email: String, role: String }), 'cms_pruebas_usuarios');
    return { User, findByEmail: (email) => User.findOne({ email }).lean() };
});
// Las sesiones tienen su propia prueba, que también vacía la colección: aquí van en memoria.
jest.mock('./sessionModel', () => {
    const sessions = new Map();
    return {
        SessionRepository: {
            create: async (session) => { sessions.set(session.tokenHash, session); return session; },
            findActive: async (tokenHash) => sessions.get(tokenHash) || null
        }
    };
});
jest.mock('./logger', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));

const { User } = require('./userModel');
const { SessionRepository } = require('./sessionModel');
const { createSessionService } = require('./sessionService');
const { Vinyl } = require('./vinylModel');
const { Debate } = require('./debateModel');
const { VeloTrack } = require('./veloTrackModel');
const { DiaryEntry } = require('./diaryModel');
const { app } = require('./server');

const TEST_URI = (process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/querencia_test')
    .replace('/querencia?', '/querencia_test?');

// Todo lo que se crea lleva esta marca o un año propio, para borrar solo lo de esta ejecución.
const RUN = crypto.randomUUID().slice(0, 8);
const ADMIN = `direccion-${RUN}@querencia.es`;
const LISTENER = `oyente-${RUN}@querencia.es`;
const YEAR = 3000 + crypto.randomInt(5000);
const PAST_YEAR = 1000 + crypto.randomInt(800);
const YEAR_RANGE = { $gte: new Date(Date.UTC(YEAR, 0, 1)), $lt: new Date(Date.UTC(YEAR + 1, 0, 1)) };

let server;
let adminToken;
let listenerToken;
let authorId;

const request = async (method, path, { token = adminToken, body } = {}) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body && JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() };
};

const createVinyl = async (title, overrides = {}) => {
    const { status, body } = await request('POST', '/admin/discos', {
        body: { title, artist: `Artista ${RUN}`, album: 'Prueba', genre: 'Flamenco', year: 2020, youtube: 'aaaaaaaaaaa', coverUrl: 'https://example.com/a.jpg', ...overrides }
    });
    expect(status).toBe(201);
    return body.disco;
};

beforeAll(async () => {
    await mongoose.connect(TEST_URI, { dbName: 'querencia_test', runtimeAdapters: { os } });
    await Promise.all([Vinyl, Debate, VeloTrack, DiaryEntry].map((model) => model.init()));
    const [admin] = await User.create([{ email: ADMIN, role: 'admin' }, { email: LISTENER, role: 'usuario' }]);
    authorId = admin._id;
    const sessions = createSessionService({ sessionRepository: SessionRepository });
    adminToken = await sessions.create({ email: ADMIN, role: 'admin' });
    listenerToken = await sessions.create({ email: LISTENER, role: 'usuario' });
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
});

afterAll(async () => {
    await new Promise((resolve) => { server.close(resolve); });
    await Promise.all([
        Vinyl.deleteMany({ artist: `Artista ${RUN}` }),
        VeloTrack.deleteMany({ $or: [{ releaseDate: YEAR_RANGE }, { title: `Pasada ${RUN}` }] }),
        Debate.deleteMany({ authorId }),
        DiaryEntry.deleteMany({ userId: authorId }),
        User.deleteMany({ email: { $in: [ADMIN, LISTENER] } })
    ]);
    await mongoose.disconnect();
});

describe('El Muro con borradores y programados', () => {
    const PAST = new Date('2026-11-01T10:00:00.000Z');
    const wallIds = async (token = null) => (await request('GET', '/debates', { token })).body.map(({ _id }) => _id);
    let ids;

    beforeAll(async () => {
        // Se insertan sin pasar por el modelo: así están guardados los debates anteriores.
        const base = { title: `Debate ${RUN}`, content: 'Texto', authorId, createdAt: PAST, reactions: { profundo: [], melancolico: [], rompeEsquemas: [] } };
        const { insertedIds } = await Debate.collection.insertMany([
            { ...base },
            { ...base, status: 'publicado', publishedAt: new Date('2026-12-01T10:00:00.000Z') },
            { ...base, status: 'borrador', publishedAt: null },
            { ...base, status: 'publicado', publishedAt: new Date(Date.now() + 3600000) },
            { ...base, status: 'otro' }
        ]);
        const [legacy, published, draft, scheduled, unknown] = Object.values(insertedIds).map(String);
        ids = { legacy, published, draft, scheduled, unknown };
    });

    test('los debates antiguos y los publicados se ven; el resto, no', async () => {
        for (const token of [null, listenerToken, adminToken]) {
            const visible = await wallIds(token);

            expect(visible).toEqual(expect.arrayContaining([ids.legacy, ids.published]));
            [ids.draft, ids.scheduled, ids.unknown].forEach((id) => expect(visible).not.toContain(id));
        }
    });

    test('la respuesta pública no contiene ninguna arroba ni el estado interno', async () => {
        const own = (await request('GET', '/debates', { token: null })).body.filter(({ _id }) => Object.values(ids).includes(_id));

        expect(own).toHaveLength(2);
        expect(own[0]).toMatchObject({ authorName: `direccion-${RUN}`, publishedAt: '2026-12-01T10:00:00.000Z' });
        expect(own[1].publishedAt).toBe(PAST.toISOString());
        expect(JSON.stringify(own)).not.toMatch(/@|status|state/);
    });

    test('no se puede reaccionar a lo que todavía no se ve', async () => {
        const react = (id) => request('POST', `/debates/${id}/react`, { token: listenerToken, body: { reaction: 'profundo' } });

        expect((await react(ids.legacy)).status).toBe(200);
        expect((await react(ids.draft)).status).toBe(404);
        expect((await react(ids.scheduled)).status).toBe(404);
        expect((await Debate.findById(ids.draft).lean()).reactions.profundo).toEqual([]);
    });

    test('un borrador se programa y después se publica desde el panel', async () => {
        const data = { title: `Nuevo ${RUN}`, content: 'Texto', status: 'borrador' };
        const { status, body: created } = await request('POST', '/admin/debates', { body: data });
        expect([status, created.state]).toEqual([201, 'borrador']);
        expect(await wallIds()).not.toContain(created._id);

        const publishedAt = new Date(Date.now() + 86400000).toISOString();
        const { body: scheduled } = await request('PUT', `/admin/debates/${created._id}`, { body: { ...data, status: 'publicado', publishedAt } });
        expect(scheduled).toMatchObject({ state: 'programado', publishedAt, authorName: `direccion-${RUN}` });
        expect(await wallIds()).not.toContain(created._id);

        await request('PUT', `/admin/debates/${created._id}`, { body: { ...data, status: 'publicado' } });
        expect((await wallIds())[0]).toBe(created._id);
        expect((await request('GET', '/admin/debates')).body.map(({ _id }) => _id)).toEqual(expect.arrayContaining([ids.draft, ids.scheduled]));
    });
});

describe('El Archivo desde el panel', () => {
    test('el índice único deja una sola alta de dos simultáneas', async () => {
        const body = { title: 'Repetido', artist: `Artista ${RUN}`, genre: 'Jazz' };
        const responses = await Promise.all([1, 2, 3].map(() => request('POST', '/admin/discos', { body })));

        expect(responses.map(({ status }) => status).sort()).toEqual([201, 409, 409]);
        expect(await Vinyl.countDocuments({ artist: `Artista ${RUN}`, title: 'Repetido' })).toBe(1);
    });

    test('corregir un disco cambia sus pistas futuras de El Velo y respeta las pasadas', async () => {
        const vinyl = await createVinyl('Con vídeo equivocado');
        const past = await VeloTrack.create({ releaseDate: new Date(Date.UTC(PAST_YEAR, 5, 1)), title: `Pasada ${RUN}`, artist: 'X', audioUrl: 'https://youtu.be/aaaaaaaaaaa', vinylId: vinyl._id });
        await request('PUT', `/admin/velo/calendario/${YEAR}-01-10`, { body: { vinylId: vinyl._id } });

        const { body } = await request('PUT', `/admin/discos/${vinyl._id}`, {
            body: { title: 'Con vídeo equivocado', artist: `Artista ${RUN}`, genre: 'Flamenco', year: 2020, youtube: 'https://youtu.be/bbbbbbbbbbb' }
        });
        expect(body.pistasActualizadas).toBe(1);
        const { body: calendar } = await request('GET', `/admin/velo/calendario?mes=${YEAR}-01`);
        expect(calendar.days[9].track).toMatchObject({ audioUrl: 'https://www.youtube.com/watch?v=bbbbbbbbbbb', coverUrl: null });
        expect((await VeloTrack.findById(past._id).lean()).audioUrl).toBe('https://youtu.be/aaaaaaaaaaa');
    });

    test('avisa de dónde se usa un disco antes de borrarlo, y borrarlo no rompe nada', async () => {
        const vinyl = await createVinyl('En uso');
        await request('PUT', `/admin/velo/calendario/${YEAR}-02-01`, { body: { vinylId: vinyl._id } });
        await DiaryEntry.create({ text: 'Un eco privado', userId: authorId, vinylId: vinyl._id });
        const { body: debate } = await request('POST', '/admin/debates', {
            body: { title: `Con disco ${RUN}`, content: 'Texto', status: 'publicado', vinylId: vinyl._id }
        });

        const rejected = await request('DELETE', `/admin/discos/${vinyl._id}`);
        expect(rejected).toMatchObject({ status: 409, body: { code: 'VINYL_IN_USE', referencias: { velo: 1, diario: 1, muro: 1 } } });
        expect(JSON.stringify(rejected.body)).not.toContain('eco privado');

        expect((await request('DELETE', `/admin/discos/${vinyl._id}?confirmar=1`)).status).toBe(200);
        const shown = (await request('GET', '/debates', { token: null })).body.find(({ _id }) => _id === debate._id);
        expect(shown).toMatchObject({ title: `Con disco ${RUN}` });
        expect(shown.vinyl).toBeUndefined();
        const { body: calendar } = await request('GET', `/admin/velo/calendario?mes=${YEAR}-02`);
        expect(calendar.days[0].track).toMatchObject({ title: 'En uso' });
    });
});

describe('El calendario de El Velo', () => {
    const put = (date, vinyl, extra) => request('PUT', `/admin/velo/calendario/${YEAR}-${date}`, { body: { vinylId: vinyl._id, ...extra } });
    const titles = async () => (await request('GET', `/admin/velo/calendario?mes=${YEAR}-03`)).body.days
        .filter(({ track }) => track).map(({ date, track }) => `${date.slice(8)} ${track.title}`);

    test('programa, avisa del día ocupado, intercambia, sustituye y quita', async () => {
        const [one, two] = [await createVinyl('Uno'), await createVinyl('Dos')];
        await put('03-01', one);
        expect((await put('03-01', two)).body).toMatchObject({ code: 'DATE_OCCUPIED', pista: { title: 'Uno' } });
        await put('03-02', two);

        const move = (extra) => request('POST', `/admin/velo/calendario/${YEAR}-03-01/mover`, { body: { to: `${YEAR}-03-02`, ...extra } });
        expect((await move()).status).toBe(409);
        expect((await move({ swap: true })).status).toBe(200);
        expect(await titles()).toEqual(['01 Dos', '02 Uno']);

        expect((await put('03-02', two, { replace: true })).status).toBe(200);
        expect((await request('DELETE', `/admin/velo/calendario/${YEAR}-03-01`)).status).toBe(200);
        expect(await titles()).toEqual(['02 Dos']);
    });

    test('dos altas a la vez en el mismo día dejan una pista', async () => {
        const vinyl = await createVinyl('Tres');
        const statuses = (await Promise.all([put('04-01', vinyl), put('04-01', vinyl)])).map(({ status }) => status);

        expect(statuses.sort()).toEqual([200, 409]);
    });

    test('una pista con reflexiones no se toca', async () => {
        const vinyl = await createVinyl('Escuchada');
        await put('05-01', vinyl);
        await VeloTrack.updateOne({ releaseDate: new Date(Date.UTC(YEAR, 4, 1)) }, { $push: { reflections: { userId: authorId, text: 'Me ha gustado' } } });

        expect((await put('05-01', vinyl, { replace: true })).body.code).toBe('TRACK_HEARD');
        expect((await request('DELETE', `/admin/velo/calendario/${YEAR}-05-01`)).body.code).toBe('TRACK_HEARD');
    });

    test('tampoco se cambia desde la cola ni al corregir su disco, y las demás sí', async () => {
        const vinyl = await createVinyl('En la cola');
        await put('06-01', vinyl);
        await put('06-02', vinyl);
        const at = (day) => VeloTrack.findOne({ releaseDate: new Date(Date.UTC(YEAR, 5, day)) }).lean();
        const [heard, unheard] = [await at(1), await at(2)];
        await VeloTrack.updateOne({ _id: heard._id }, { $push: { reflections: { userId: authorId, text: 'Me ha gustado' } } });

        const edit = (track) => request('PUT', `/velo/tracks/${track._id}`, { body: { title: 'Otra canción' } });
        expect(await edit(heard)).toMatchObject({ status: 409, body: { code: 'TRACK_HEARD' } });
        expect(await edit(unheard)).toMatchObject({ status: 200, body: { title: 'Otra canción' } });

        const { body } = await request('PUT', `/admin/discos/${vinyl._id}`, {
            body: { title: 'En la cola', artist: `Artista ${RUN}`, genre: 'Flamenco', year: 2020, youtube: 'https://youtu.be/bbbbbbbbbbb' }
        });
        expect(body.pistasActualizadas).toBe(1);
        expect(await at(1)).toMatchObject({ title: 'En la cola', audioUrl: heard.audioUrl, reflections: [{ text: 'Me ha gustado' }] });
        expect(await at(2)).toMatchObject({ title: 'En la cola', audioUrl: 'https://www.youtube.com/watch?v=bbbbbbbbbbb' });
    });
});

describe('El Diario sin conexión', () => {
    const send = (body, token = adminToken) => request('POST', '/diario', { token, body });

    test('de diez envíos simultáneos del mismo eco solo se guarda uno', async () => {
        const eco = { text: 'Escrito sin red', clientRequestId: crypto.randomUUID(), writtenAt: '2026-12-20T08:30:00.000Z' };
        const responses = await Promise.all(Array.from({ length: 10 }, () => send(eco)));

        expect(responses.map(({ status }) => status).sort()).toEqual([...Array(9).fill(200), 201]);
        expect(new Set(responses.map(({ body }) => body._id)).size).toBe(1);
        expect(responses[0].body.createdAt).toBe(eco.writtenAt);
        expect(await DiaryEntry.countDocuments({ clientRequestId: eco.clientRequestId })).toBe(1);
    });

    test('el mismo identificador en dos cuentas son dos ecos, y ninguna ve el de la otra', async () => {
        const clientRequestId = crypto.randomUUID();
        const listener = await User.findOne({ email: LISTENER });
        try {
            const mine = await send({ text: 'De dirección', clientRequestId });
            const theirs = await send({ text: 'Del oyente', clientRequestId }, listenerToken);

            expect([mine.status, theirs.status, theirs.body.text]).toEqual([201, 201, 'Del oyente']);
        } finally {
            await DiaryEntry.deleteMany({ userId: listener._id });
        }
    });

    test('sin identificador se guardan todos, como hasta ahora', async () => {
        const responses = await Promise.all([send({ text: 'Igual' }), send({ text: 'Igual' })]);
        expect(responses.map(({ status }) => status)).toEqual([201, 201]);
    });
});
