const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');

const SERVICE_WORKER = 'sw.js';
// El panel de administración no funciona sin conexión: sus archivos no se guardan en el dispositivo.
const isAdminFile = (file) => path.posix.basename(file).startsWith('admin');

const listFiles = (root, folder = '') => fs.readdirSync(path.join(root, folder), { withFileTypes: true })
    .flatMap((entry) => {
        const file = path.posix.join(folder, entry.name);
        return entry.isDirectory() ? listFiles(root, file) : [file];
    })
    .sort();

/**
 * Sirve el frontend y el Service Worker.
 * App Engine fecha todos los archivos en 1980, así que el ETag habitual (tamaño y fecha) no cambia
 * si una versión nueva ocupa lo mismo. Aquí el ETag y la versión de la caché salen del contenido.
 */
const createFrontendAssets = ({ root }) => {
    const hashes = new Map();

    const hashOf = (fullPath, { size, mtimeMs } = fs.statSync(fullPath)) => {
        const known = hashes.get(fullPath);
        if (known && known.size === size && known.mtimeMs === mtimeMs) {
            return known.hash;
        }
        const hash = crypto.createHash('sha256').update(fs.readFileSync(fullPath)).digest('hex').slice(0, 32);
        hashes.set(fullPath, { size, mtimeMs, hash });
        return hash;
    };

    /** Archivos que se guardan para abrir la aplicación sin conexión, y una versión que cambia con ellos. */
    const getShell = () => {
        const files = listFiles(root).filter((file) => file !== SERVICE_WORKER && !isAdminFile(file));
        const digest = crypto.createHash('sha256');
        [SERVICE_WORKER, ...files].forEach((file) => digest.update(`${file}:${hashOf(path.join(root, file))}\n`));
        return { version: digest.digest('hex').slice(0, 16), files: files.map((file) => `/${file}`) };
    };

    const serveServiceWorker = (req, res) => {
        const source = fs.readFileSync(path.join(root, SERVICE_WORKER), 'utf8');
        // `no-cache` obliga a preguntar siempre, para que una versión nueva se instale enseguida.
        res.set('Cache-Control', 'no-cache')
            .type('text/javascript')
            .send(`const APP_SHELL = ${JSON.stringify(getShell())};\n${source}`);
    };

    const router = express.Router();
    router.get(`/${SERVICE_WORKER}`, serveServiceWorker);
    router.use(express.static(root, {
        lastModified: false,
        setHeaders: (res, fullPath, stat) => res.set('ETag', `"${hashOf(fullPath, stat)}"`)
    }));

    return { router, getShell };
};

module.exports = { createFrontendAssets };
