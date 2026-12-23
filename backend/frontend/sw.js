/* global APP_SHELL */
// El servidor añade delante `const APP_SHELL = { version, files }`: los archivos que se guardan y una
// versión calculada con su contenido (frontendAssets.js). Un despliegue que los cambia estrena caché.
//
// Con conexión todo sale de la red, así que nunca se ve una versión antigua. La copia guardada solo se
// usa cuando la red falla. Las respuestas de `/api/` no pasan por aquí: son privadas y no se guardan.
const CACHE_PREFIX = 'querencia-';
const CACHE_NAME = `${CACHE_PREFIX}${APP_SHELL.version}`;
const HOME_PAGE = '/index.html';
const OFFLINE_PAGE = '/offline.html';
const shellFiles = new Set(APP_SHELL.files);

const saveShell = async () => {
    const cache = await caches.open(CACHE_NAME);
    // `reload` se salta la caché HTTP: no puede quedar guardado un archivo de la versión anterior.
    await cache.addAll(APP_SHELL.files.map((file) => new Request(file, { cache: 'reload' })));
    await self.skipWaiting();
};

const removeOldCaches = async () => {
    const names = await caches.keys();
    await Promise.all(names
        .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
        .map((name) => caches.delete(name)));
    await self.clients.claim();
};

const fromNetwork = async (request, fallbacks) => {
    try {
        return await fetch(request);
    } catch (error) {
        const cache = await caches.open(CACHE_NAME);
        for (const file of fallbacks) {
            const saved = await cache.match(file);
            if (saved) return saved;
        }
        throw error;
    }
};

self.addEventListener('install', (event) => event.waitUntil(saveShell()));
self.addEventListener('activate', (event) => event.waitUntil(removeOldCaches()));

self.addEventListener('fetch', (event) => {
    const { request } = event;
    const { origin, pathname } = new URL(request.url);
    if (request.method !== 'GET' || origin !== self.location.origin || pathname.startsWith('/api/')) {
        return;
    }

    if (request.mode === 'navigate') {
        event.respondWith(fromNetwork(request, [pathname === '/' ? HOME_PAGE : pathname, OFFLINE_PAGE]));
    } else if (shellFiles.has(pathname)) {
        event.respondWith(fromNetwork(request, [pathname]));
    }
});

// Avisos de El Velo. El mensaje solo trae el texto: siempre abren El Velo.
const VELO_PAGE = '/velo.html';

const readMessage = (data) => {
    try {
        return (data && data.json()) || {};
    } catch (error) {
        return {};
    }
};

const openVelo = async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const velo = windows.find(({ url }) => new URL(url).pathname === VELO_PAGE);
    if (!velo) {
        // Otra pestaña puede tener un eco a medias: se abre una nueva en lugar de cambiar esa.
        await self.clients.openWindow(VELO_PAGE);
        return;
    }
    await velo.focus();
    velo.postMessage({ type: 'velo-hoy' });
};

self.addEventListener('push', (event) => {
    const { title, body } = readMessage(event.data);
    event.waitUntil(self.registration.showNotification(title || 'El Velo.', {
        body: body || 'Hay algo nuevo en El Velo.',
        icon: '/icons/icon-192.png',
        badge: '/icons/badge-96.png',
        lang: 'es',
        // Un aviso nuevo sustituye al anterior.
        tag: 'velo'
    }));
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    event.waitUntil(openVelo());
});
