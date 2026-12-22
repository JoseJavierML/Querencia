const express = require('express');
const logger = require('./logger');
const { createHealthRouter } = require('./healthRouter');

const COMMIT = '4a2d0a2b92da7e393108694cc32c1fa51f395d95';

let server;

const getHealth = async (options) => {
    const app = express();
    app.use('/api/health', createHealthRouter({ commit: COMMIT, ...options }));
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });

    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
    return { status: response.status, headers: response.headers, body: await response.json() };
};

beforeEach(() => {
    jest.spyOn(logger, 'error').mockImplementation(() => logger);
});

afterEach(async () => {
    jest.restoreAllMocks();
    await new Promise((resolve) => server.close(resolve));
});

describe('GET /api/health', () => {
    test('responde 200 con el commit desplegado si la base de datos contesta', async () => {
        const { status, headers, body } = await getHealth({ pingDatabase: async () => ({ ok: 1 }) });

        expect(status).toBe(200);
        expect(body).toEqual({ status: 'ok', commit: COMMIT, db: 'ok' });
        expect(headers.get('cache-control')).toBe('no-store');
    });

    test('responde 503 sin contar el motivo si la base de datos falla', async () => {
        const { status, body } = await getHealth({
            pingDatabase: async () => { throw new Error('mongodb://usuario:clave@servidor no responde'); }
        });

        expect(status).toBe(503);
        expect(body).toEqual({ status: 'error', commit: COMMIT, db: 'error' });
    });

    test('responde 503 si la base de datos no contesta a tiempo', async () => {
        const { status, body } = await getHealth({
            pingDatabase: () => new Promise(() => {}),
            timeoutMs: 20
        });

        expect(status).toBe(503);
        expect(body.db).toBe('error');
    });

    test.each([undefined, '', 'main', `${COMMIT}\n`, '${{ github.sha }}'])(
        'usa «local» si COMMIT_SHA no es un commit completo: %j',
        async (commit) => {
            const { body } = await getHealth({ pingDatabase: async () => ({ ok: 1 }), commit });

            expect(body.commit).toBe('local');
        }
    );
});
