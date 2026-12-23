const express = require('express');
const { createMapaRouter } = require('./mapaRouter');
const { createMapaService } = require('./mapaService');

let server;

const request = async ({ findAll, logger = { error: jest.fn() }, method = 'GET' }) => {
    const app = express();
    app.use('/api/mapa', createMapaRouter({ mapaService: createMapaService({ vinylRepository: { findAll } }), logger }));
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });

    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/mapa`, { method });
    return { status: response.status, text: await response.text(), logger };
};

afterEach(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    server = null;
});

describe('GET /api/mapa', () => {
    test('exige el servicio', () => {
        expect(() => createMapaRouter({})).toThrow('mapaService es obligatorio');
    });

    test('responde sin sesión y solo con datos del catálogo, aunque el documento traiga más', async () => {
        const { status, text } = await request({
            findAll: async () => [{
                _id: '1',
                artist: 'Triana',
                title: 'Abre la puerta',
                genre: 'Rock',
                lastFmInfo: { published: '1975-04-14', summary: 'Contacto: persona@example.com' },
                createdBy: { email: 'admin@example.com' },
                catalogKey: 'triana::abre-la-puerta',
                lastAccessedAt: new Date()
            }]
        });
        const body = JSON.parse(text);

        expect(status).toBe(200);
        expect(text).not.toContain('@');
        expect(Object.keys(body.discos[0]).sort()).toEqual([
            '_id', 'album', 'artist', 'coverUrl', 'genre', 'playable', 'territorios', 'title', 'year', 'youtubeVideoId'
        ]);
        expect(body.discos[0].territorios).toEqual(['sevilla']);
    });

    test('si falla la base de datos responde 500 sin contar el motivo', async () => {
        const { status, text, logger } = await request({
            findAll: async () => { throw new Error('mongodb://usuario:clave@servidor no responde'); }
        });

        expect(status).toBe(500);
        expect(JSON.parse(text)).toEqual({ message: 'No se pudo abrir El Mapa. Inténtalo de nuevo.' });
        expect(logger.error).toHaveBeenCalledTimes(1);
    });

    test('es de solo lectura', async () => {
        const findAll = jest.fn();
        const { status } = await request({ findAll, method: 'POST' });

        expect(status).toBe(404);
        expect(findAll).not.toHaveBeenCalled();
    });
});
