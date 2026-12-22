const { createSessionService, hashToken, SESSION_DURATION_MS } = require('./sessionService');

const NOW = new Date('2026-12-22T18:00:00.000Z');

const createRepository = () => ({
    create: jest.fn().mockResolvedValue(undefined),
    findActive: jest.fn().mockResolvedValue(null),
    deleteByTokenHash: jest.fn().mockResolvedValue(1),
    deleteByEmailKey: jest.fn().mockResolvedValue(2)
});

let repository;
let service;

beforeEach(() => {
    repository = createRepository();
    service = createSessionService({ sessionRepository: repository, now: () => NOW });
});

describe('createSessionService', () => {
    test('exige el repositorio', () => {
        expect(() => createSessionService({})).toThrow(/sessionRepository/);
    });

    test('genera un token distinto de 32 bytes en cada inicio de sesión', async () => {
        const tokens = await Promise.all(
            Array.from({ length: 20 }, () => service.create({ email: 'ana@uclm.es', role: 'usuario' }))
        );

        expect(new Set(tokens).size).toBe(20);
        tokens.forEach((token) => expect(Buffer.from(token, 'base64url')).toHaveLength(32));
    });

    test('guarda el hash SHA-256, nunca el token, y caduca a los 7 días', async () => {
        const token = await service.create({ email: 'Ana@UCLM.es', role: 'admin' });
        const [stored] = repository.create.mock.calls[0];

        expect(stored).toEqual({
            tokenHash: hashToken(token),
            email: 'Ana@UCLM.es',
            emailKey: 'ana@uclm.es',
            role: 'admin',
            createdAt: NOW,
            expiresAt: new Date('2026-12-29T18:00:00.000Z')
        });
        expect(stored.tokenHash).toMatch(/^[0-9a-f]{64}$/);
        expect(JSON.stringify(stored)).not.toContain(token);
        expect(SESSION_DURATION_MS).toBe(604800000);
    });

    test('busca la sesión por su hash y devuelve solo correo y rol', async () => {
        const token = await service.create({ email: 'ana@uclm.es', role: 'usuario' });
        repository.findActive.mockResolvedValue({ _id: 'x', tokenHash: 'h', email: 'ana@uclm.es', role: 'usuario' });

        await expect(service.findUser(token)).resolves.toEqual({ email: 'ana@uclm.es', role: 'usuario' });
        expect(repository.findActive).toHaveBeenCalledWith(hashToken(token), NOW);
    });

    test.each([
        ['del formato anterior', 'token_1766400000000_k3j9x2m1q'],
        ['vacío', ''],
        ['ausente', null],
        ['con caracteres de más', `${'a'.repeat(43)}=`]
    ])('un token %s se descarta sin consultar la base', async (_, token) => {
        await expect(service.findUser(token)).resolves.toBeNull();
        await expect(service.close(token)).resolves.toBe(0);
        expect(repository.findActive).not.toHaveBeenCalled();
        expect(repository.deleteByTokenHash).not.toHaveBeenCalled();
    });

    test('cierra las sesiones de una cuenta sin distinguir mayúsculas ni espacios', async () => {
        await expect(service.closeAllFor(' Ana@UCLM.es ')).resolves.toBe(2);
        expect(repository.deleteByEmailKey).toHaveBeenCalledWith('ana@uclm.es');
    });

    test('no borra nada si no llega un correo', async () => {
        await expect(service.closeAllFor('  ')).resolves.toBe(0);
        expect(repository.deleteByEmailKey).not.toHaveBeenCalled();
    });
});
