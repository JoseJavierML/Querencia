const { toNetwork } = require('./clientIp');
const { hashKey, blockedUntil } = require('./loginLimiter');
const { DAY_IN_MILLISECONDS } = require('./timeConstants');

const SIGNUP_WINDOW_MS = DAY_IN_MILLISECONDS;
// Amplio para que una clase entera pueda registrarse desde la misma red, y lejos de los 500 correos
// diarios que admite Gmail.
const MAX_SIGNUPS_PER_NETWORK = 50;

const signupKey = (ip) => hashKey('registro', toNetwork(ip));

/**
 * Límite de altas por red. Cada alta envía un correo de verificación, así que sin límite cualquiera
 * podría agotar la cuota de envío. Usa los mismos contadores que el inicio de sesión, con otra clave.
 */
const createSignupLimiter = ({ attemptRepository, now = () => new Date() }) => {
    if (!attemptRepository) {
        throw new Error('attemptRepository es obligatorio');
    }

    const begin = async ({ ip }) => {
        const startedAt = now();
        const key = signupKey(ip);
        // El alta se anota antes de crear la cuenta: una ráfaga simultánea tampoco supera el límite.
        const signups = await attemptRepository.hit(key, {
            kind: 'registro',
            now: startedAt,
            expiresAt: new Date(startedAt.getTime() + SIGNUP_WINDOW_MS)
        });
        const discard = () => attemptRepository.release(key);

        if (signups.count > MAX_SIGNUPS_PER_NETWORK) {
            await discard();
            return blockedUntil(signups.expiresAt, startedAt);
        }
        return { blocked: false, discard };
    };

    return { begin };
};

module.exports = { createSignupLimiter, signupKey, SIGNUP_WINDOW_MS, MAX_SIGNUPS_PER_NETWORK };
