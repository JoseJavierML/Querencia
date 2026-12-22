const crypto = require('crypto');
const { DAY_IN_MILLISECONDS } = require('./timeConstants');

const SESSION_DURATION_MS = 7 * DAY_IN_MILLISECONDS;
const TOKEN_BYTES = 32;
// 32 bytes en base64url son siempre 43 caracteres. Lo que no encaja no llega a la base de datos.
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const normalizeEmail = (email) => String(email || '').trim().toLowerCase();
const isValidToken = (token) => typeof token === 'string' && TOKEN_PATTERN.test(token);

/**
 * Sesiones con token opaco. El cliente recibe el token y la base guarda solo su hash.
 * La duración es fija desde el inicio de sesión: usarla no la prolonga.
 */
const createSessionService = ({ sessionRepository, now = () => new Date() }) => {
    if (!sessionRepository) {
        throw new Error('sessionRepository es obligatorio');
    }

    const create = async ({ email, role }) => {
        const token = crypto.randomBytes(TOKEN_BYTES).toString('base64url');
        const createdAt = now();

        await sessionRepository.create({
            tokenHash: hashToken(token),
            email,
            emailKey: normalizeEmail(email),
            role,
            createdAt,
            expiresAt: new Date(createdAt.getTime() + SESSION_DURATION_MS)
        });

        return token;
    };

    const findUser = async (token) => {
        if (!isValidToken(token)) {
            return null;
        }

        const session = await sessionRepository.findActive(hashToken(token), now());
        return session ? { email: session.email, role: session.role } : null;
    };

    const close = async (token) => {
        if (!isValidToken(token)) {
            return 0;
        }
        return sessionRepository.deleteByTokenHash(hashToken(token));
    };

    /** Cierra las sesiones de una cuenta. `exceptToken` conserva la que lo pide, si es suya. */
    const closeAllFor = async (email, { exceptToken = null } = {}) => {
        const emailKey = normalizeEmail(email);
        if (!emailKey) {
            return 0;
        }
        return isValidToken(exceptToken)
            ? sessionRepository.deleteByEmailKey(emailKey, { exceptTokenHash: hashToken(exceptToken) })
            : sessionRepository.deleteByEmailKey(emailKey);
    };

    const closeExpired = async () => sessionRepository.deleteExpired(now());

    /** Recuento de sesiones abiertas, sin datos de las cuentas. */
    const getSummary = async () => {
        const time = now();
        const [byRole, expired] = await Promise.all([
            sessionRepository.countActiveByRole(time),
            sessionRepository.countExpired(time)
        ]);
        return { active: byRole.reduce((total, { sessions }) => total + sessions, 0), byRole, expired };
    };

    return { create, findUser, close, closeAllFor, closeExpired, getSummary };
};

module.exports = {
    createSessionService,
    hashToken,
    SESSION_DURATION_MS
};
