// Verifica el servidor real, con la base de datos simulada, y después le provoca averías.
const COMMIT = '4a2d0a2b92da7e393108694cc32c1fa51f395d95';
const VINYL_ID = 'a'.repeat(24);
const OLD_COMMIT = 'c8cd0230000000000000000000000000000000ab';
process.env.COMMIT_SHA = COMMIT;
process.env.BACKEND_URL = 'https://querencia.example';

jest.mock('../database.js', () => ({ connectDB: jest.fn(), pingDatabase: jest.fn(async () => ({ ok: 1 })) }));

const { DebateRepository } = require('../debateModel');
const { VinylRepository } = require('../vinylModel');
const { app } = require('../server');
const { verifyDeployment } = require('./verificarDespliegue');

let server;
let localUrl;

// Lleva al servidor local las peticiones a la URL pública y pasa a https las que llegan por http,
// como haría App Engine.
const toLocalServer = (url, options) => (
    url.protocol === 'http:' && url.origin !== localUrl
        ? new Response(null, { status: 301, headers: { Location: `https://${url.host}${url.pathname}` } })
        : fetch(new URL(url.pathname, localUrl), options)
);

const verify = async (options = {}) => {
    const lines = [];
    const failures = await verifyDeployment({
        baseUrl: process.env.BACKEND_URL,
        commit: COMMIT,
        fetch: toLocalServer,
        versionAttempts: 3,
        versionDelayMs: 1,
        requestDelayMs: 1,
        log: (line) => lines.push(line),
        ...options
    });
    return { failures, lines };
};

// Sustituye la respuesta de una ruta y deja pasar las demás.
const withBroken = (path, respond) => (url, options) => (
    url.pathname === path ? respond(options) : toLocalServer(url, options)
);

const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), { status });

beforeAll(async () => {
    jest.spyOn(DebateRepository, 'findPublished').mockResolvedValue([]);
    jest.spyOn(VinylRepository, 'findAll').mockResolvedValue([
        { _id: VINYL_ID, artist: 'Triana', title: 'Abre la puerta', lastFmInfo: { published: '1975-04-14' } }
    ]);
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    localUrl = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
});

describe('Verificación tras el despliegue', () => {
    test('da por buena la aplicación real y recorre todos sus scripts', async () => {
        const visited = new Set();
        const { failures, lines } = await verify({
            fetch: (url, options) => {
                visited.add(url.pathname);
                return toLocalServer(url, options);
            }
        });

        expect(failures).toEqual([]);
        expect(lines).toHaveLength(10);
        expect(lines).toContain('✓ Mapa (1 en España, 0 fuera y 0 sin ubicar, de 1)');
        expect(lines).toContain('✓ Discos relacionados (0 para el primer disco)');
        const scripts = require('fs').readdirSync(require('path').join(__dirname, '../frontend/js'));
        expect(scripts.filter((name) => !visited.has(`/js/${name}`))).toEqual([]);
        expect(visited).toContain('/css/vinilos.css');
    });

    test('espera a que la versión nueva sustituya a la anterior', async () => {
        const responses = [
            jsonResponse({ status: 'ok', commit: OLD_COMMIT, db: 'ok' }),
            jsonResponse({ message: 'Ruta no encontrada' }, 404)
        ];
        const { failures, lines } = await verify({
            fetch: withBroken('/api/health', (options) => (
                responses.shift() || toLocalServer(new URL('/api/health', localUrl), options)
            ))
        });

        expect(failures).toEqual([]);
        expect(lines[0]).toContain(OLD_COMMIT);
    });

    test('falla y no sigue si la versión publicada no es la esperada', async () => {
        const { failures } = await verify({
            fetch: withBroken('/api/health', () => jsonResponse({ status: 'ok', commit: OLD_COMMIT, db: 'ok' }))
        });

        expect(failures).toHaveLength(1);
        expect(failures[0]).toContain(OLD_COMMIT);
    });

    test('reintenta un corte puntual', async () => {
        let cuts = 0;
        const { failures } = await verify({
            fetch: withBroken('/api/debates', (options) => {
                cuts += 1;
                if (cuts === 1) throw new TypeError('fetch failed');
                if (cuts === 2) return jsonResponse({}, 502);
                return toLocalServer(new URL('/api/debates', localUrl), options);
            })
        });

        expect(failures).toEqual([]);
        expect(cuts).toBe(3);
    });

    test('un módulo importado que falta rompe la página y también el modo sin conexión', async () => {
        const { failures } = await verify({
            fetch: withBroken('/js/turntableMotion.js', () => new Response('No encontrado', { status: 404 }))
        });

        expect(failures).toEqual([
            expect.stringContaining('/js/turntableMotion.js responde 404'),
            expect.stringContaining('faltan /js/turntableMotion.js')
        ]);
    });

    test.each([
        ['la base de datos no responde', '/api/health', () => jsonResponse({ status: 'error', commit: COMMIT, db: 'error' }, 503), 'base de datos error'],
        ['un script llega como HTML', '/js/muro.js', () => new Response('<html>', { headers: { 'Content-Type': 'text/html' } }), '/js/muro.js llega como'],
        ['falta el Service Worker', '/sw.js', () => new Response('No encontrado', { status: 404 }), '/sw.js responde 404'],
        ['el Service Worker se queda en caché', '/sw.js', () => new Response('', {
            headers: { 'Content-Type': 'text/javascript', 'Cache-Control': 'public, max-age=0' }
        }), '/sw.js se puede quedar en caché'],
        ['falta un icono de la aplicación', '/icons/icon-512.png', () => new Response('No encontrado', { status: 404 }), 'faltan /icons/icon-512.png'],
        ['el manifest llega como texto', '/manifest.webmanifest', () => new Response('{}', { headers: { 'Content-Type': 'text/plain' } }), 'el manifest no llega con su tipo'],
        ['una ruta privada se abre sin sesión', '/api/users', () => jsonResponse([]), '/api/users responde 200'],
        ['el Muro no devuelve JSON', '/api/debates', () => new Response('<html>'), 'no devuelve un JSON válido'],
        ['el Muro no devuelve una lista', '/api/debates', () => jsonResponse({}), 'no devuelve una lista'],
        ['el Mapa no trae discos', '/api/mapa', () => jsonResponse({}), 'no devuelve sus discos'],
        ['el Mapa no cuadra', '/api/mapa', () => jsonResponse({ total: 1, ubicados: 1, fueraDeEspana: 0, sinUbicar: 1, discos: [{ _id: VINYL_ID }] }), 'no cuadra el recuento'],
        ['el Mapa enseña un correo', '/api/mapa', () => jsonResponse({
            total: 1, ubicados: 1, fueraDeEspana: 0, sinUbicar: 0, discos: [{ _id: VINYL_ID, title: 'persona@example.com' }]
        }), 'enseña un correo'],
        ['los relacionados no son una lista', `/api/archivo/${VINYL_ID}/relacionados`, () => jsonResponse({}), 'no devuelve una lista'],
        ['los relacionados enseñan un correo', `/api/archivo/${VINYL_ID}/relacionados`, () => jsonResponse({
            relacionados: [{ disco: { artist: 'persona@example.com' } }]
        }), 'enseña un correo'],
        ['los relacionados aceptan cualquier identificador', '/api/archivo/no-es-un-id/relacionados', () => jsonResponse({}), 'responde 200 en lugar de 400'],
        ['una ruta inexistente responde 200', '/api/ruta-que-no-existe', () => jsonResponse({}), 'responde 200 en lugar de 404'],
        ['CORS admite cualquier origen', '/api/session', ({ headers }) => new Response('', {
            status: 401, headers: { 'Access-Control-Allow-Origin': headers.Origin || '*' }
        }), 'un origen ajeno recibe'],
        ['CORS no admite el origen propio', '/api/session', () => new Response('', { status: 401 }), 'el origen propio recibe']
    ])('detecta que %s', async (name, path, respond, expected) => {
        const { failures } = await verify({ fetch: withBroken(path, respond) });

        expect(failures).toHaveLength(1);
        expect(failures[0]).toContain(expected);
    });

    test('detecta que por http se puede usar la aplicación', async () => {
        const { failures } = await verify({
            fetch: (url, options) => toLocalServer(new URL(url.pathname, process.env.BACKEND_URL), options)
        });

        expect(failures).toEqual([expect.stringContaining('por http responde 200 en lugar de pasar a https')]);
    });

    test.each([
        ['content-security-policy', 'sin su política de contenido'],
        ['strict-transport-security', 'falta Strict-Transport-Security'],
        ['x-content-type-options', 'falta X-Content-Type-Options']
    ])('detecta que falta %s', async (name, expected) => {
        const { failures } = await verify({
            fetch: async (url, options) => {
                const response = await toLocalServer(url, options);
                if (response.status !== 200) return response;
                const headers = new Headers(response.headers);
                headers.delete(name);
                return new Response(await response.text(), { status: 200, headers });
            }
        });

        expect(failures).toEqual([expect.stringContaining(expected)]);
    });
});
