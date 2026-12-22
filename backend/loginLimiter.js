const crypto = require('crypto');
const { toNetwork } = require('./clientIp');

const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_ACCOUNT = 5;
// Mucho más alto que el de cuenta: en una red compartida, como la de la universidad, todas las
// personas salen por la misma IP.
const MAX_PER_NETWORK = 50;

const hashKey = (...parts) => crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const blockedUntil = (expiresAt, startedAt) => ({
    blocked: true,
    retryAfterSeconds: Math.max(1, Math.ceil((expiresAt - startedAt) / 1000))
});
const networkKey = (ip) => hashKey('red', toNetwork(ip));
const accountKey = (ip, email) => hashKey('cuenta', toNetwork(ip), String(email).trim().toLowerCase());

/**
 * Límite de intentos de inicio de sesión. Cuenta los fallos por cuenta y red, y por red.
 * El intento se anota antes de comprobar la contraseña y se devuelve si no era un fallo, para que
 * una ráfaga de peticiones simultáneas tampoco supere el límite.
 */
const createLoginLimiter = ({ attemptRepository, now = () => new Date() }) => {
    if (!attemptRepository) {
        throw new Error('attemptRepository es obligatorio');
    }

    const begin = async ({ ip, email }) => {
        const startedAt = now();
        const limits = { now: startedAt, expiresAt: new Date(startedAt.getTime() + WINDOW_MS) };
        const byNetwork = networkKey(ip);
        const byAccount = accountKey(ip, email);

        const network = await attemptRepository.hit(byNetwork, { ...limits, kind: 'red' });
        if (network.count > MAX_PER_NETWORK) {
            return blockedUntil(network.expiresAt, startedAt);
        }

        const account = await attemptRepository.hit(byAccount, { ...limits, kind: 'cuenta' });
        if (account.count > MAX_PER_ACCOUNT) {
            // Insistir en una cuenta bloqueada no debe acabar bloqueando a toda la red.
            await attemptRepository.release(byNetwork);
            return blockedUntil(account.expiresAt, startedAt);
        }

        return {
            blocked: false,
            // Acceso correcto: la cuenta vuelve a cero.
            succeed: async () => {
                await attemptRepository.clear(byAccount);
                await attemptRepository.release(byNetwork);
            },
            // Ni acierto ni fallo de contraseña (cuenta sin verificar, error interno): no cuenta.
            discard: async () => {
                await attemptRepository.release(byAccount);
                await attemptRepository.release(byNetwork);
            }
        };
    };

    return { begin };
};

module.exports = {
    createLoginLimiter,
    hashKey,
    blockedUntil,
    networkKey,
    accountKey,
    WINDOW_MS,
    MAX_PER_ACCOUNT,
    MAX_PER_NETWORK
};
