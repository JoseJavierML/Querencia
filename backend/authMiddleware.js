const getBearerToken = (req) => {
    const authHeader = req.headers.authorization;
    return authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice('Bearer '.length).trim()
        : null;
};

const createAuthMiddleware = ({ sessionService }) => {
    if (!sessionService) {
        throw new Error('sessionService es obligatorio');
    }

    return async (req, res, next) => {
        const token = getBearerToken(req);

        if (token === null) {
            return res.status(401).json({ authenticated: false, message: 'Acceso denegado: No hay token' });
        }

        let user;
        try {
            user = await sessionService.findUser(token);
        } catch (error) {
            // Un fallo de la base no es una sesión inválida: con un 401 el cliente borraría su token.
            return next(error);
        }

        if (!user) {
            return res.status(401).json({ authenticated: false, message: 'Sesión inválida o expirada' });
        }

        req.user = user;
        return next();
    };
};

module.exports = {
    createAuthMiddleware,
    getBearerToken
};
