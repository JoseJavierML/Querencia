const express = require('express');
const logger = require('./logger');

const DATABASE_TIMEOUT_MS = 3000;

// En App Engine no hay repositorio Git: el workflow de despliegue pasa el commit en COMMIT_SHA.
const readCommit = (value) => (/^[0-9a-f]{40}$/.test(value || '') ? value : 'local');

const withTimeout = (promise, timeoutMs) => {
    let timer;
    const timeout = new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`sin respuesta en ${timeoutMs} ms`)), timeoutMs);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

const createHealthRouter = ({ pingDatabase, commit, timeoutMs = DATABASE_TIMEOUT_MS }) => {
    if (typeof pingDatabase !== 'function') {
        throw new Error('pingDatabase es obligatorio');
    }

    const router = express.Router();
    const version = readCommit(commit);

    // Ruta pública: el motivo del fallo se queda en el registro del servidor.
    router.get('/', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            await withTimeout(pingDatabase(), timeoutMs);
            return res.status(200).json({ status: 'ok', commit: version, db: 'ok' });
        } catch (error) {
            logger.error(`La base de datos no responde: ${error.message}`);
            return res.status(503).json({ status: 'error', commit: version, db: 'error' });
        }
    });

    return router;
};

module.exports = { createHealthRouter };
