const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const express = require('express');
const { createFrontendAssets } = require('./frontendAssets');

const FRONTEND = path.join(__dirname, 'frontend');
const PAGES = ['index.html', 'muro.html', 'diario.html', 'velo.html', 'archivo.html', 'admin.html', 'offline.html'];
const read = (file) => fs.readFileSync(path.join(FRONTEND, file), 'utf8');
const manifest = JSON.parse(read('manifest.webmanifest'));

let server;
let url;
const serve = async (root) => {
    const app = express();
    app.use(createFrontendAssets({ root }).router);
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    url = `http://127.0.0.1:${server.address().port}`;
};
afterEach(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    server = null;
});

describe('Manifest', () => {
    test('describe la aplicación con los nombres y colores del proyecto', () => {
        const [, background] = read('index.html').match(/--bg-base:\s*(#\w+)/);

        expect(manifest).toMatchObject({
            name: 'Querencia.', short_name: 'Querencia.', display: 'standalone', start_url: '/muro.html', scope: '/',
            theme_color: background, background_color: background
        });
        expect(fs.existsSync(path.join(FRONTEND, manifest.start_url))).toBe(true);
    });

    test('los iconos existen, miden lo que dicen y los hay para recortar', () => {
        const sizes = [...manifest.icons, { src: '/icons/apple-touch-icon.png', sizes: '180x180' }].map(({ src, sizes: declared }) => {
            const png = fs.readFileSync(path.join(FRONTEND, src));
            expect(png.subarray(1, 4).toString()).toBe('PNG');
            // Ancho y alto, en la cabecera del PNG.
            expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(declared);
            return declared;
        });

        expect(sizes).toHaveLength(5);
        expect(manifest.icons.map(({ purpose, sizes: size }) => `${purpose} ${size}`))
            .toEqual(['any 192x192', 'any 512x512', 'maskable 192x192', 'maskable 512x512']);
    });

    test.each(PAGES)('%s enlaza el manifest y los iconos', (page) => {
        const html = read(page);

        expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest">');
        expect(html).toContain('<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">');
        expect(html).toContain(`<meta name="theme-color" content="${manifest.theme_color}">`);
        // La página sin conexión no puede depender de ningún script.
        expect(html.includes('js/pwa.js')).toBe(page !== 'offline.html');
    });
});

describe('Cómo se sirven', () => {
    test('el Service Worker y el manifest llevan su tipo, y el primero nunca queda en caché', async () => {
        await serve(FRONTEND);
        const worker = await fetch(`${url}/sw.js`);
        const webManifest = await fetch(`${url}/manifest.webmanifest`);

        expect([worker.status, worker.headers.get('content-type'), worker.headers.get('cache-control')])
            .toEqual([200, 'text/javascript; charset=utf-8', 'no-cache']);
        expect(await worker.text()).toMatch(/^const APP_SHELL = \{"version":"[0-9a-f]{16}","files":\["\//);
        expect([webManifest.status, webManifest.headers.get('content-type')]).toEqual([200, 'application/manifest+json; charset=utf-8']);
    });

    test('un cambio que ocupa lo mismo cambia el ETag y la versión, aunque la fecha no varíe', async () => {
        // App Engine publica todos los archivos con la fecha de 1980.
        const deploy = (content) => {
            const root = fs.mkdtempSync(path.join(os.tmpdir(), 'frontend-'));
            fs.writeFileSync(path.join(root, 'sw.js'), '');
            fs.writeFileSync(path.join(root, 'app.js'), content);
            ['sw.js', 'app.js'].forEach((name) => fs.utimesSync(path.join(root, name), 315532801, 315532801));
            return root;
        };
        const roots = [deploy('const a = 1;'), deploy('const a = 2;')];
        try {
            // Sin esta cabecera, `fetch` añade `no-cache` y el servidor no llega a comparar el ETag.
            const revalidate = (etag) => fetch(`${url}/app.js`, { headers: { 'If-None-Match': etag, 'Cache-Control': 'max-age=0' } });
            await serve(roots[0]);
            const etag = (await fetch(`${url}/app.js`)).headers.get('etag');
            expect((await revalidate(etag)).status).toBe(304);
            await new Promise((resolve) => server.close(resolve));

            await serve(roots[1]);
            const updated = await revalidate(etag);
            expect([updated.status, await updated.text()]).toEqual([200, 'const a = 2;']);
            const [before, after] = roots.map((root) => createFrontendAssets({ root }).getShell());
            expect(before.files).toEqual(after.files);
            expect(before.version).not.toBe(after.version);
        } finally {
            roots.forEach((root) => fs.rmSync(root, { recursive: true, force: true }));
        }
    });

    test('se guardan todas las vistas y sus scripts, pero nada del panel de administración', () => {
        const { files } = createFrontendAssets({ root: FRONTEND }).getShell();

        PAGES.filter((page) => page !== 'admin.html').forEach((page) => expect(files).toContain(`/${page}`));
        expect(files).toEqual(expect.arrayContaining(['/js/diario.js', '/js/diaryOutbox.js', '/css/vinilos.css', '/css/mapa.css', '/js/archiveMap.js', '/js/spainMap.js', '/css/relacionados.css', '/js/relatedDiscs.js', '/manifest.webmanifest', '/icons/icon-192.png']));
        expect(files.filter((file) => file.includes('admin') || file === '/sw.js')).toEqual([]);
    });
});

describe('Registro en la página', () => {
    const visit = async ({ active = {}, onLine = true, register, update = jest.fn(async () => {}) } = {}) => {
        const serviceWorker = { register: jest.fn(register || (async () => ({ active, update }))) };
        const warn = jest.fn();
        vm.runInNewContext(read('js/pwa.js'), {
            navigator: { serviceWorker, onLine }, document: { readyState: 'complete' }, console: { warn }
        });
        await new Promise((resolve) => setImmediate(resolve));
        return { serviceWorker, update, warn };
    };

    test('registra el Service Worker y busca su versión nueva en cada visita', async () => {
        const { serviceWorker, update } = await visit();

        expect(serviceWorker.register).toHaveBeenCalledWith('/sw.js', { updateViaCache: 'none' });
        expect(update).toHaveBeenCalledTimes(1);
    });

    test('no la busca en la primera instalación ni sin conexión', async () => {
        expect((await visit({ active: null })).update).not.toHaveBeenCalled();
        expect((await visit({ onLine: false })).update).not.toHaveBeenCalled();
    });

    test('un fallo no llega a la página, y un navegador sin soporte no hace nada', async () => {
        expect((await visit({ update: jest.fn(async () => { throw new Error('Sin red'); }) })).warn).not.toHaveBeenCalled();
        expect((await visit({ register: async () => { throw new Error('No permitido'); } })).warn).toHaveBeenCalled();
        expect(() => vm.runInNewContext(read('js/pwa.js'), { navigator: {} })).not.toThrow();
    });
});

describe('Service Worker', () => {
    const ORIGIN = 'https://querencia.example';
    const SHELL = { version: 'nueva', files: ['/index.html', '/diario.html', '/offline.html', '/js/diario.js'] };
    let stored;
    let worker;

    class FakeRequest {
        constructor(target, options = {}) {
            Object.assign(this, { method: 'GET', mode: 'cors', cache: 'default' }, options, { url: String(new URL(target, ORIGIN)) });
        }
    }

    const loadWorker = ({ network = async () => 'red', windows = [] } = {}) => {
        const listeners = {};
        const open = async (name) => {
            const files = stored[name] = stored[name] || {};
            return {
                addAll: async (requests) => requests.forEach((request) => { files[new URL(request.url).pathname] = request; }),
                match: async (file) => files[file] && `guardado ${file}`
            };
        };
        const context = {
            URL,
            Request: FakeRequest,
            fetch: jest.fn(network),
            caches: { open, keys: async () => Object.keys(stored), delete: async (name) => delete stored[name] },
            self: {
                location: { origin: ORIGIN },
                skipWaiting: jest.fn(),
                clients: { claim: jest.fn(), openWindow: jest.fn(), matchAll: async () => windows },
                registration: { showNotification: jest.fn() },
                addEventListener: (type, listener) => { listeners[type] = listener; }
            }
        };
        vm.runInNewContext(`const APP_SHELL = ${JSON.stringify(SHELL)};\n${read('sw.js')}`, context);
        const lifecycle = async (type, event = {}) => { let task; listeners[type]({ ...event, waitUntil: (promise) => { task = promise; } }); await task; };
        // Devuelve `undefined` si el Service Worker deja pasar la petición sin tocarla.
        const request = (target, options) => {
            let answer;
            listeners.fetch({ request: new FakeRequest(target, options), respondWith: (promise) => { answer = promise; } });
            return answer;
        };
        return { ...context, lifecycle, request };
    };

    const offline = async () => { throw new TypeError('Failed to fetch'); };

    beforeEach(() => { stored = { 'querencia-anterior': {}, 'otra-aplicacion': {} }; });

    test('al instalarse guarda el conjunto completo sin pasar por la caché HTTP', async () => {
        worker = loadWorker();
        await worker.lifecycle('install');

        expect(Object.keys(stored['querencia-nueva'])).toEqual(SHELL.files);
        expect(Object.values(stored['querencia-nueva']).every(({ cache }) => cache === 'reload')).toBe(true);
        expect(worker.self.skipWaiting).toHaveBeenCalled();
    });

    test('al activarse borra las versiones anteriores y no toca las cachés ajenas', async () => {
        worker = loadWorker();
        await worker.lifecycle('install');
        await worker.lifecycle('activate');

        expect(Object.keys(stored)).toEqual(['otra-aplicacion', 'querencia-nueva']);
        expect(worker.self.clients.claim).toHaveBeenCalled();
    });

    test.each([
        ['la API', '/api/diario', {}],
        ['la API abierta como página, como el acceso con Google', '/api/auth/google/callback?code=x', { mode: 'navigate' }],
        ['la salud del panel', '/api/admin/salud', {}],
        ['un envío', '/diario.html', { method: 'POST' }],
        ['otro dominio', 'https://www.youtube.com/iframe_api', {}],
        ['los scripts del panel', '/js/admin.js', {}],
        ['el propio Service Worker', '/sw.js', {}]
    ])('no interviene en %s', async (_name, target, options) => {
        worker = loadWorker();
        await worker.lifecycle('install');

        expect(worker.request(target, options)).toBeUndefined();
    });

    test('con conexión todo sale de la red y no se guarda nada más', async () => {
        worker = loadWorker();
        await worker.lifecycle('install');

        expect(await worker.request('/diario.html', { mode: 'navigate' })).toBe('red');
        expect(await worker.request('/admin.html', { mode: 'navigate' })).toBe('red');
        expect(await worker.request('/js/diario.js')).toBe('red');
        expect(Object.keys(stored['querencia-nueva'])).toEqual(SHELL.files);
    });

    test.each([
        ['/diario.html?origen=icono', { mode: 'navigate' }, 'guardado /diario.html'],
        ['/', { mode: 'navigate' }, 'guardado /index.html'],
        ['/admin.html', { mode: 'navigate' }, 'guardado /offline.html'],
        ['/js/diario.js', {}, 'guardado /js/diario.js']
    ])('sin conexión, %s sale de lo guardado', async (target, options, expected) => {
        worker = loadWorker({ network: offline });
        await worker.lifecycle('install');

        expect(await worker.request(target, options)).toBe(expected);
    });

    describe('avisos', () => {
        const createWindow = (page) => ({ url: `${ORIGIN}${page}`, focus: jest.fn(), postMessage: jest.fn() });
        const click = async (windows) => {
            worker = loadWorker({ windows });
            const notification = { close: jest.fn() };
            await worker.lifecycle('notificationclick', { notification });
            expect(notification.close).toHaveBeenCalled();
            return worker.self.clients.openWindow;
        };

        test('enseña el mensaje con los iconos de la aplicación, que existen', async () => {
            worker = loadWorker();
            await worker.lifecycle('push', { data: { json: () => ({ title: 'El Velo.', body: 'Ya puedes escuchar la pista de hoy.' }) } });

            const [title, options] = worker.self.registration.showNotification.mock.calls[0];
            expect([title, options.body, options.tag]).toEqual(['El Velo.', 'Ya puedes escuchar la pista de hoy.', 'velo']);
            [options.icon, options.badge].forEach((icon) => expect(fs.existsSync(path.join(FRONTEND, icon))).toBe(true));
        });

        test.each([['vacío', null], ['que no es JSON', { json: () => { throw new SyntaxError('Unexpected token'); } }]])('con un mensaje %s enseña uno genérico', async (_name, data) => {
            worker = loadWorker();
            await worker.lifecycle('push', { data });
            expect(worker.self.registration.showNotification).toHaveBeenCalledWith('El Velo.', expect.objectContaining({ body: 'Hay algo nuevo en El Velo.' }));
        });

        test('al pulsarlo abre El Velo en una pestaña nueva, sin tocar las demás', async () => {
            const diary = createWindow('/diario.html');
            expect(await click([diary])).toHaveBeenCalledWith('/velo.html');
            expect(diary.focus).not.toHaveBeenCalled();
        });

        test('si El Velo ya está abierto, va a esa pestaña y le pide la pista de hoy', async () => {
            const velo = createWindow('/velo.html');
            expect(await click([createWindow('/muro.html'), velo])).not.toHaveBeenCalled();
            expect(velo.focus).toHaveBeenCalled();
            expect(velo.postMessage).toHaveBeenCalledWith({ type: 'velo-hoy' });
        });
    });

    test('sin conexión y sin copia, el fallo llega a la página', async () => {
        worker = loadWorker({ network: offline });
        await expect(worker.request('/js/diario.js')).rejects.toThrow('Failed to fetch');
    });
});
