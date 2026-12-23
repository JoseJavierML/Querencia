const crypto = require('crypto');
const express = require('express');
const { HttpError } = require('./httpErrors');
const logger = require('./logger');

const CRON_SECRET_HEADER = 'X-Push-Cron-Secret';
// Un secreto corto se podría adivinar probando: se trata como si no hubiera ninguno.
const MIN_CRON_SECRET_LENGTH = 32;

const digest = (value) => crypto.createHash('sha256').update(String(value)).digest();

/** Compara en tiempo constante. Los hashes miden siempre lo mismo, así que tampoco revela la longitud. */
const isSameSecret = (received, expected) => crypto.timingSafeEqual(digest(received), digest(expected));

const handle = (action) => async (req, res) => {
    try {
        await action(req, res);
    } catch (error) {
        if (error instanceof HttpError) {
            res.status(error.status).json({ message: error.message, code: error.code });
            return;
        }
        logger.error(`Avisos de El Velo: ${error.stack || error.message}`);
        res.status(500).json({ message: 'No se pudo completar la operación. Inténtalo de nuevo.' });
    }
};

/** Avisos de El Velo. Todo exige sesión salvo el envío diario, que usa su propio secreto. */
const createPushRouter = ({ pushService, authMiddleware, adminMiddleware, cronSecret }) => {
    if (!pushService || !authMiddleware || !adminMiddleware) {
        throw new Error('createPushRouter necesita pushService, authMiddleware y adminMiddleware');
    }

    const secret = String(cronSecret || '').trim();
    const router = express.Router();

    const requireCronSecret = (req, res, next) => {
        if (secret.length < MIN_CRON_SECRET_LENGTH) {
            return res.status(503).json({ message: 'El envío diario no está configurado', code: 'PUSH_CRON_DISABLED' });
        }
        if (!isSameSecret(req.get(CRON_SECRET_HEADER) || '', secret)) {
            return res.status(401).json({ message: 'Secreto no válido', code: 'INVALID_CRON_SECRET' });
        }
        return next();
    };

    router.get('/config', authMiddleware, (req, res) => {
        res.status(200).json(pushService.getConfig());
    });

    router.post('/subscribe', authMiddleware, handle(async (req, res) => {
        const { created } = await pushService.subscribe({ email: req.user.email, subscription: req.body });
        res.status(created ? 201 : 200).json({ message: 'Avisos activados en este dispositivo' });
    }));

    router.delete('/unsubscribe', authMiddleware, handle(async (req, res) => {
        await pushService.unsubscribe({ email: req.user.email, endpoint: (req.body || {}).endpoint });
        res.status(200).json({ message: 'Avisos desactivados' });
    }));

    router.post('/test', authMiddleware, adminMiddleware, handle(async (req, res) => {
        res.status(200).json(await pushService.sendTest({ email: req.user.email, endpoint: (req.body || {}).endpoint }));
    }));

    router.post('/cron/velo', requireCronSecret, handle(async (req, res) => {
        const summary = await pushService.notifyToday();
        logger.info(`Aviso diario de El Velo: ${JSON.stringify(summary)}`);
        res.status(200).json(summary);
    }));

    return router;
};

module.exports = { createPushRouter, CRON_SECRET_HEADER, MIN_CRON_SECRET_LENGTH };
