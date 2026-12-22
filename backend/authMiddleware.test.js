const { createAuthMiddleware, getBearerToken } = require('./authMiddleware');

const USER = { email: 'ana@uclm.es', role: 'usuario' };

const run = async (authorization, findUser = jest.fn().mockResolvedValue(USER)) => {
    const req = { headers: authorization === undefined ? {} : { authorization } };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const next = jest.fn();
    await createAuthMiddleware({ sessionService: { findUser } })(req, res, next);
    return { req, res, next, findUser };
};

describe('getBearerToken', () => {
    test('extrae el token solo de una cabecera Bearer', () => {
        expect(getBearerToken({ headers: { authorization: 'Bearer abc' } })).toBe('abc');
        expect(getBearerToken({ headers: { authorization: 'Basic abc' } })).toBeNull();
        expect(getBearerToken({ headers: {} })).toBeNull();
    });
});

describe('createAuthMiddleware', () => {
    test('exige el servicio de sesiones', () => {
        expect(() => createAuthMiddleware({})).toThrow(/sessionService/);
    });

    test('deja pasar una sesión válida con su usuario', async () => {
        const { req, res, next, findUser } = await run('Bearer token-valido');

        expect(findUser).toHaveBeenCalledWith('token-valido');
        expect(req.user).toEqual(USER);
        expect(next).toHaveBeenCalledWith();
        expect(res.status).not.toHaveBeenCalled();
    });

    test.each([undefined, 'Basic abc'])('responde 401 sin consultar nada si no hay token (%s)', async (header) => {
        const { res, next, findUser } = await run(header);

        expect(res.status).toHaveBeenCalledWith(401);
        expect(findUser).not.toHaveBeenCalled();
        expect(next).not.toHaveBeenCalled();
    });

    test('responde 401 si la sesión no existe o ha caducado', async () => {
        const { req, res, next } = await run('Bearer otro', jest.fn().mockResolvedValue(null));

        expect(res.status).toHaveBeenCalledWith(401);
        expect(res.json).toHaveBeenCalledWith({ authenticated: false, message: 'Sesión inválida o expirada' });
        expect(req.user).toBeUndefined();
        expect(next).not.toHaveBeenCalled();
    });

    test('un fallo de la base se propaga como error y no como 401', async () => {
        const failure = new Error('sin conexión');
        const { res, next } = await run('Bearer token-valido', jest.fn().mockRejectedValue(failure));

        expect(next).toHaveBeenCalledWith(failure);
        expect(res.status).not.toHaveBeenCalled();
    });
});
