const crypto = require('crypto');
const { HttpError } = require('./httpErrors');
const { getDateKeyInTimeZone, normalizeReleaseDate } = require('./veloService');
const { VELO_TIME_ZONE } = require('./veloConstants');

const MAX_ENDPOINT_LENGTH = 2048;
const MAX_DEVICES_PER_USER = 10;
const SEND_CONCURRENCY = 10;
const SEND_TIMEOUT_MS = 10000;
const RETRY_DELAY_MS = 2000;
// Si el dispositivo está apagado, el proveedor guarda el aviso medio día. Después ya no interesa.
const TIME_TO_LIVE_SECONDS = 12 * 60 * 60;

// El servidor escribe a la dirección que le da el navegador. Solo se admiten las de los proveedores
// push conocidos: así nadie puede usarlo para llegar a otra máquina (SSRF).
const PUSH_HOSTS = [
    'fcm.googleapis.com', // Chrome, Edge en Android, Opera, Samsung Internet
    'updates.push.services.mozilla.com', // Firefox
    'web.push.apple.com' // Safari
];
const PUSH_HOST_SUFFIXES = ['.notify.windows.com']; // Edge en Windows

const MESSAGES = {
    today: { title: 'El Velo.', body: 'Ya puedes escuchar la pista de hoy. Sin título, sin artista y sin portada.' },
    test: { title: 'El Velo.', body: 'Aviso de prueba. Las notificaciones funcionan en este dispositivo.' }
};

const invalidSubscription = () => new HttpError(400, 'La suscripción del navegador no es válida', { code: 'INVALID_SUBSCRIPTION' });

const normalizeEndpoint = (value) => {
    if (typeof value !== 'string' || value.length > MAX_ENDPOINT_LENGTH || !URL.canParse(value)) {
        throw invalidSubscription();
    }
    const url = new URL(value);
    const isKnownHost = PUSH_HOSTS.includes(url.hostname)
        || PUSH_HOST_SUFFIXES.some((suffix) => url.hostname.endsWith(suffix));
    if (url.protocol !== 'https:' || url.port || url.username || url.password || !isKnownHost || url.pathname === '/') {
        throw invalidSubscription();
    }
    // Se guarda la dirección ya interpretada: es la misma que se usará al enviar.
    return url.href;
};

const decodeKey = (value, length) => {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+={0,2}$/.test(value)) {
        throw invalidSubscription();
    }
    const bytes = Buffer.from(value, 'base64url');
    if (bytes.length !== length) {
        throw invalidSubscription();
    }
    return bytes;
};

const normalizeSubscription = (subscription) => {
    const { endpoint, keys } = subscription && typeof subscription === 'object' ? subscription : {};
    const url = normalizeEndpoint(endpoint);
    const p256dh = decodeKey(keys && keys.p256dh, 65);
    const auth = decodeKey(keys && keys.auth, 16);
    try {
        // Un punto que no está en la curva haría fallar todos los envíos.
        crypto.ECDH.convertKey(p256dh, 'prime256v1');
    } catch (error) {
        throw invalidSubscription();
    }
    return { endpoint: url, keys: { p256dh: p256dh.toString('base64url'), auth: auth.toString('base64url') } };
};

const isGone = (status) => status === 404 || status === 410;
const isTemporary = (status) => !status || status === 429 || status >= 500;

const inBatches = async (items, size, task) => {
    for (let index = 0; index < items.length; index += size) {
        await Promise.all(items.slice(index, index + size).map(task));
    }
};

/**
 * Avisos de El Velo por Web Push. `config` es la de pushConfig.js y `loadWebPush` carga la biblioteca,
 * que solo hace falta si hay algo que enviar.
 */
const createPushService = ({
    config,
    subscriptionRepository,
    userRepository,
    veloRepository,
    loadWebPush = () => import('web-push'),
    logger,
    now = () => new Date(),
    wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); })
}) => {
    if (!config || !subscriptionRepository || !userRepository || !veloRepository || !logger) {
        throw new Error('createPushService necesita config, subscriptionRepository, userRepository, veloRepository y logger');
    }

    const requireEnabled = () => {
        if (!config.enabled) {
            throw new HttpError(503, 'Los avisos no están disponibles ahora mismo', { code: 'PUSH_DISABLED' });
        }
    };

    const requireUserId = async (email) => {
        const user = await userRepository.findByEmail(email);
        if (!user) {
            throw new HttpError(401, 'No existe un usuario asociado a la sesión', { code: 'USER_NOT_FOUND' });
        }
        return user._id;
    };

    /** Envía un mensaje a un navegador. Devuelve `enviado`, `retirado`, `temporal` o `fallido`. */
    const deliver = async (subscription, message) => {
        const { sendNotification } = await loadWebPush();
        try {
            await sendNotification(
                { endpoint: subscription.endpoint, keys: subscription.keys },
                JSON.stringify(message),
                { vapidDetails: config.vapidDetails, TTL: TIME_TO_LIVE_SECONDS, topic: 'velo', timeout: SEND_TIMEOUT_MS }
            );
            return 'enviado';
        } catch (error) {
            const { statusCode } = error;
            if (isGone(statusCode)) {
                await subscriptionRepository.deleteById(subscription._id);
                return 'retirado';
            }
            // Sin la dirección: con ella se podría escribir a ese navegador.
            logger.warn(`No se pudo enviar un aviso a ${new URL(subscription.endpoint).hostname}: ${statusCode || error.code || error.name}`);
            return isTemporary(statusCode) ? 'temporal' : 'fallido';
        }
    };

    const deliverWithRetry = async (subscription, message) => {
        const result = await deliver(subscription, message);
        if (result !== 'temporal') {
            return result;
        }
        await wait(RETRY_DELAY_MS);
        return deliver(subscription, message);
    };

    const summarize = (results) => ({
        sent: results.filter((result) => result === 'enviado').length,
        removed: results.filter((result) => result === 'retirado').length,
        failed: results.filter((result) => result === 'temporal' || result === 'fallido').length
    });

    const getConfig = () => ({ pushEnabled: config.enabled, publicKey: config.publicKey });

    /** Guarda el navegador de una cuenta. Repetirlo no crea otra suscripción. */
    const subscribe = async ({ email, subscription }) => {
        requireEnabled();
        const normalized = normalizeSubscription(subscription);
        const userId = await requireUserId(email);
        const { created } = await subscriptionRepository.save({ userId, ...normalized });
        await subscriptionRepository.trimForUser(userId, MAX_DEVICES_PER_USER);
        return { created };
    };

    /** Borra un navegador de la cuenta o, sin `endpoint`, todos. Funciona aunque los avisos estén apagados. */
    const unsubscribe = async ({ email, endpoint }) => {
        const normalized = endpoint === undefined ? undefined : normalizeEndpoint(endpoint);
        return subscriptionRepository.deleteForUser(await requireUserId(email), normalized);
    };

    /** Borra las suscripciones de una cuenta que se va a eliminar. */
    const removeAllFor = async (email) => {
        const user = await userRepository.findByEmail(email);
        return user ? subscriptionRepository.deleteForUser(user._id) : 0;
    };

    /** Aviso de prueba, solo a los navegadores de quien lo pide. No cuenta como aviso del día. */
    const sendTest = async ({ email, endpoint }) => {
        requireEnabled();
        const normalized = endpoint === undefined ? undefined : normalizeEndpoint(endpoint);
        const subscriptions = await subscriptionRepository.findForUser(await requireUserId(email), normalized);
        if (subscriptions.length === 0) {
            throw new HttpError(404, 'Activa antes los avisos en este dispositivo', { code: 'NO_SUBSCRIPTION' });
        }
        return summarize(await Promise.all(subscriptions.map((subscription) => deliver(subscription, MESSAGES.test))));
    };

    /**
     * Avisa de la pista de hoy, si la hay. Se puede repetir: quien ya recibió el aviso hoy no vuelve a
     * recibirlo. Con `simulate` solo cuenta.
     */
    const notifyToday = async ({ simulate = false } = {}) => {
        const time = now();
        const today = getDateKeyInTimeZone(time, VELO_TIME_ZONE);
        const track = await veloRepository.findByReleaseDate(normalizeReleaseDate(today, VELO_TIME_ZONE));
        const summary = { date: today, pushEnabled: config.enabled, hasTrack: Boolean(track), subscriptions: 0, pending: 0, sent: 0, removed: 0, failed: 0 };
        if (!track || (!config.enabled && !simulate)) {
            return summary;
        }

        const subscriptions = await subscriptionRepository.findAll();
        const pending = subscriptions.filter(({ lastSentAt }) => (
            !lastSentAt || getDateKeyInTimeZone(new Date(lastSentAt), VELO_TIME_ZONE) !== today
        ));
        Object.assign(summary, { subscriptions: subscriptions.length, pending: pending.length });
        if (simulate) {
            return summary;
        }

        const results = [];
        await inBatches(pending, SEND_CONCURRENCY, async (subscription) => {
            const previous = subscription.lastSentAt || null;
            // Se anota antes de enviar: si coinciden dos ejecuciones, solo una avisa.
            if (!await subscriptionRepository.moveLastSentAt(subscription._id, previous, time)) {
                return;
            }
            const result = await deliverWithRetry(subscription, MESSAGES.today);
            if (result === 'temporal' || result === 'fallido') {
                await subscriptionRepository.moveLastSentAt(subscription._id, time, previous);
            }
            results.push(result);
        });
        return { ...summary, ...summarize(results) };
    };

    return { getConfig, subscribe, unsubscribe, removeAllFor, sendTest, notifyToday };
};

module.exports = { createPushService, normalizeSubscription, MAX_DEVICES_PER_USER };
