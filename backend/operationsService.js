const { MAX_PER_ACCOUNT, MAX_PER_NETWORK } = require('./loginLimiter');
const { MAX_SIGNUPS_PER_NETWORK } = require('./signupLimiter');
const defaultLogger = require('./logger');

// Tipos de contador, con el número de intentos a partir del cual se rechaza el siguiente.
const LIMITS = Object.freeze({
    cuenta: MAX_PER_ACCOUNT,
    red: MAX_PER_NETWORK,
    registro: MAX_SIGNUPS_PER_NETWORK
});
// Desde el 80 % del límite, el contador aparece como cercano.
const NEAR_RATIO = 0.8;
const MAX_LISTED_COUNTERS = 50;
const SESSION_SCOPES = Object.freeze(['caducadas', 'propias', 'cuenta']);

class OperationsValidationError extends Error {
    constructor(message) {
        super(message);
        this.name = 'OperationsValidationError';
    }
}

/**
 * Estado de la aplicación para el panel. Solo devuelve recuentos: ni correos, ni direcciones IP, ni
 * hashes. Si falla una parte, esa llega como `null` y las demás se muestran igual.
 */
const createOperationsService = ({
    sessionService,
    attemptRepository,
    catalogAdminService,
    veloCalendarService,
    debateService,
    linkAuditService,
    now = () => new Date(),
    logger = defaultLogger
}) => {
    if (!sessionService || !attemptRepository || !catalogAdminService || !veloCalendarService
        || !debateService || !linkAuditService) {
        throw new Error('createOperationsService necesita los servicios de sesiones, contenidos y enlaces, y los contadores');
    }

    const getLimits = async () => {
        const time = now();
        const from = (ratio) => Object.entries(LIMITS).map(([kind, max]) => ({ kind, count: Math.ceil(max * ratio) }));
        const [open, blocked, reached, counters] = await Promise.all([
            attemptRepository.countOpen(time),
            attemptRepository.countReached(from(1), time),
            attemptRepository.countReached(from(NEAR_RATIO), time),
            attemptRepository.findReached(from(NEAR_RATIO), time, MAX_LISTED_COUNTERS)
        ]);

        return {
            open,
            blocked,
            near: Math.max(0, reached - blocked),
            counters: counters.map(({ kind, count, expiresAt }) => ({
                kind,
                // Los intentos rechazados también suman: no aportan nada por encima del límite.
                count: Math.min(count, LIMITS[kind]),
                max: LIMITS[kind],
                blocked: count >= LIMITS[kind],
                expiresAt
            }))
        };
    };

    const getContent = async () => {
        const [catalog, velo, debates] = await Promise.all([
            catalogAdminService.listVinyls(),
            veloCalendarService.getCoverage(),
            debateService.listAllDebates()
        ]);
        const inState = (state) => debates.filter((debate) => debate.state === state);
        const [next] = inState('programado');

        return {
            vinyls: catalog.total,
            incompleteVinyls: catalog.incomplete,
            velo,
            debates: {
                published: inState('publicado').length,
                scheduled: inState('programado').length,
                drafts: inState('borrador').length,
                nextAt: next ? next.publishedAt : null
            }
        };
    };

    const getLinks = async () => {
        const { running, report } = await linkAuditService.getSummary();
        if (!report) {
            return { running, finishedAt: null };
        }
        const { finishedAt, total, failures, warnings, unchecked } = report;
        return { running, finishedAt, total, failures, warnings, unchecked };
    };

    const getHealth = async () => {
        const parts = Object.entries({
            sessions: sessionService.getSummary,
            limits: getLimits,
            content: getContent,
            links: getLinks
        }).map(async ([name, read]) => {
            try {
                return [name, await read()];
            } catch (error) {
                logger.error(`Salud operativa (${name}): ${error.stack || error.message}`);
                return [name, null];
            }
        });
        return { checkedAt: now(), ...Object.fromEntries(await Promise.all(parts)) };
    };

    /** Cierra sesiones y devuelve cuántas. Nunca cierra la sesión desde la que se pide. */
    const closeSessions = async ({ scope, email, currentToken, currentEmail } = {}) => {
        if (!SESSION_SCOPES.includes(scope)) {
            throw new OperationsValidationError('Indica qué sesiones quieres cerrar');
        }
        if (scope === 'caducadas') {
            return sessionService.closeExpired();
        }
        if (scope === 'propias') {
            return sessionService.closeAllFor(currentEmail, { exceptToken: currentToken });
        }
        if (typeof email !== 'string' || !email.trim()) {
            throw new OperationsValidationError('Elige la cuenta cuyas sesiones quieres cerrar');
        }
        // Si la cuenta elegida es la propia, `exceptToken` conserva la sesión en uso.
        return sessionService.closeAllFor(email, { exceptToken: currentToken });
    };

    return { getHealth, closeSessions };
};

module.exports = { createOperationsService, OperationsValidationError, LIMITS };
