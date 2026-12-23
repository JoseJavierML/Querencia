const express = require('express');
const { createArchivoRouter } = require('./archivoRouter');
const { createRelacionadosRouter } = require('./relacionadosRouter');
const { createRelacionadosService } = require('./relacionadosService');

const ID = 'a'.repeat(24);
const VINYLS = [
    {
        _id: ID,
        artist: 'Enrique Morente',
        title: 'Omega',
        genre: 'Flamenco',
        createdBy: { email: 'admin@example.com' },
        lastFmInfo: { published: '1996-01-01', summary: 'Contacto: persona@example.com' }
    },
    { _id: 'b'.repeat(24), artist: 'Estrella Morente', title: 'Volver', genre: 'Pop', lastFmInfo: { published: '2006-01-01' } }
];

let server;

const request = async (path, { findAll = async () => VINYLS, logger = { error: jest.fn() }, method = 'GET' } = {}) => {
    const app = express();
    // Como en server.js: esta ruta va delante del router que exige sesión.
    app.use('/api/archivo', createRelacionadosRouter({
        relacionadosService: createRelacionadosService({ vinylRepository: { findAll } }), logger
    }));
    app.use('/api/archivo', createArchivoRouter({
        archivoService: {}, authMiddleware: (req, res) => res.status(401).json({ message: 'Sin sesión' })
    }));
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });

    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/archivo${path}`, { method });
    return { status: response.status, text: await response.text(), logger };
};

afterEach(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    server = null;
});

describe('GET /api/archivo/:id/relacionados', () => {
    test('exige el servicio', () => {
        expect(() => createRelacionadosRouter({})).toThrow('relacionadosService es obligatorio');
    });

    test('responde sin sesión y sin ningún dato de usuarios, aunque el documento lo traiga', async () => {
        const { status, text } = await request(`/${ID}/relacionados`);
        const body = JSON.parse(text);

        expect(status).toBe(200);
        expect(text).not.toContain('@');
        expect(Object.keys(body.disco).sort()).toEqual([
            '_id', 'album', 'artist', 'coverUrl', 'genre', 'playable', 'title', 'year', 'youtubeVideoId'
        ]);
        expect(body.relacionados[0]).toMatchObject({ tipo: 'documentado', disco: { title: 'Volver' } });
    });

    test.each([
        ['un identificador mal escrito', '/no-es-un-id/relacionados', 400, 'El identificador del disco no es válido'],
        ['un disco que no existe', `/${'c'.repeat(24)}/relacionados`, 404, 'No se encontró el disco solicitado']
    ])('%s responde con su error', async (name, path, expected, message) => {
        const { status, text, logger } = await request(path);

        expect(status).toBe(expected);
        expect(JSON.parse(text)).toEqual({ message });
        expect(logger.error).not.toHaveBeenCalled();
    });

    test('si falla la base de datos responde 500 sin contar el motivo', async () => {
        const { status, text, logger } = await request(`/${ID}/relacionados`, {
            findAll: async () => { throw new Error('mongodb://usuario:clave@servidor no responde'); }
        });

        expect(status).toBe(500);
        expect(JSON.parse(text)).toEqual({ message: 'No se pudieron buscar los discos relacionados. Inténtalo de nuevo.' });
        expect(logger.error).toHaveBeenCalledTimes(1);
    });

    test.each(['/discos', `/disco/${ID}`])('el resto de El Archivo sigue pidiendo sesión: %s', async (path) => {
        expect((await request(path)).status).toBe(401);
    });

    test('es de solo lectura', async () => {
        expect((await request(`/${ID}/relacionados`, { method: 'POST' })).status).toBe(401);
    });
});
