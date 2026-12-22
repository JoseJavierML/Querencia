const { createOperationsService, OperationsValidationError, LIMITS } = require('./operationsService');

const NOW = new Date('2026-12-23T10:00:00.000Z');
const LATER = new Date('2026-12-23T10:09:00.000Z');
const COVERAGE = { consecutiveDays: 23, futureDays: 23, isLow: false };

let dependencies;
let logger;
let service;

beforeEach(() => {
    logger = { error: jest.fn() };
    dependencies = {
        sessionService: {
            getSummary: jest.fn(async () => ({ active: 5, byRole: [{ role: 'admin', sessions: 2, accounts: 1 }], expired: 1 })),
            closeExpired: jest.fn(async () => 1),
            closeAllFor: jest.fn(async () => 3)
        },
        attemptRepository: {
            countOpen: jest.fn(async () => 9),
            countReached: jest.fn(async ([{ count }]) => (count === LIMITS.cuenta ? 1 : 3)),
            findReached: jest.fn(async () => [
                { kind: 'cuenta', count: 6, expiresAt: LATER },
                { kind: 'red', count: 41, expiresAt: LATER }
            ])
        },
        catalogAdminService: { listVinyls: jest.fn(async () => ({ total: 151, incomplete: 2, vinyls: [] })) },
        veloCalendarService: { getCoverage: jest.fn(async () => COVERAGE) },
        debateService: {
            listAllDebates: jest.fn(async () => [
                { state: 'borrador' }, { state: 'programado', publishedAt: LATER, authorId: { email: 'direccion@querencia.es' } }, { state: 'publicado' }, { state: 'publicado' }
            ])
        },
        linkAuditService: {
            getSummary: jest.fn(async () => ({ running: false, report: { finishedAt: NOW, total: 151, failures: 1, warnings: 3, unchecked: 0, issues: [{ title: 'x' }] } }))
        }
    };
    service = createOperationsService({ ...dependencies, now: () => NOW, logger });
});

test('exige sus dependencias', () => {
    expect(() => createOperationsService({})).toThrow(/createOperationsService/);
});

describe('Estado de la aplicación', () => {
    test('reúne sesiones, límites, contenido y enlaces', async () => {
        expect(await service.getHealth()).toEqual({
            checkedAt: NOW,
            sessions: { active: 5, byRole: [{ role: 'admin', sessions: 2, accounts: 1 }], expired: 1 },
            limits: {
                open: 9,
                blocked: 1,
                near: 2,
                counters: [
                    { kind: 'cuenta', count: 5, max: 5, blocked: true, expiresAt: LATER },
                    { kind: 'red', count: 41, max: 50, blocked: false, expiresAt: LATER }
                ]
            },
            content: { vinyls: 151, incompleteVinyls: 2, velo: COVERAGE, debates: { published: 2, scheduled: 1, drafts: 1, nextAt: LATER } },
            links: { running: false, finishedAt: NOW, total: 151, failures: 1, warnings: 3, unchecked: 0 }
        });
    });

    test('no devuelve correos', async () => {
        expect(JSON.stringify(await service.getHealth())).not.toContain('@');
    });

    test('pide los contadores desde el 80 % de cada límite', async () => {
        await service.getHealth();
        expect(dependencies.attemptRepository.findReached).toHaveBeenCalledWith(
            [{ kind: 'cuenta', count: 4 }, { kind: 'red', count: 40 }, { kind: 'registro', count: 40 }], NOW, 50
        );
    });

    test('si falla una parte, las demás se devuelven igual y el motivo va al registro', async () => {
        dependencies.sessionService.getSummary.mockRejectedValue(new Error('sin conexión'));

        const health = await service.getHealth();
        expect(health.sessions).toBeNull();
        expect(health.content.vinyls).toBe(151);
        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('sin conexión'));
    });

    test('sin ninguna revisión de enlaces lo indica', async () => {
        dependencies.linkAuditService.getSummary.mockResolvedValue({ running: true, report: null });
        expect((await service.getHealth()).links).toEqual({ running: true, finishedAt: null });
    });
});

describe('Cierre de sesiones', () => {
    const request = (overrides) => service.closeSessions({ currentToken: 'mio', currentEmail: 'direccion@querencia.es', ...overrides });

    test('borra las caducadas', async () => {
        expect(await request({ scope: 'caducadas' })).toBe(1);
        expect(dependencies.sessionService.closeAllFor).not.toHaveBeenCalled();
    });

    test('las propias se cierran todas menos la actual', async () => {
        expect(await request({ scope: 'propias', email: 'otra@uclm.es' })).toBe(3);
        expect(dependencies.sessionService.closeAllFor).toHaveBeenCalledWith('direccion@querencia.es', { exceptToken: 'mio' });
    });

    test('las de una cuenta se cierran por su correo', async () => {
        await request({ scope: 'cuenta', email: 'ana@uclm.es' });
        expect(dependencies.sessionService.closeAllFor).toHaveBeenCalledWith('ana@uclm.es', { exceptToken: 'mio' });
    });

    test.each([[{}], [{ scope: 'todas' }], [{ scope: 'cuenta' }], [{ scope: 'cuenta', email: '  ' }], [{ scope: 'cuenta', email: { $ne: null } }]])(
        'rechaza %j sin cerrar nada',
        async (overrides) => {
            await expect(request(overrides)).rejects.toBeInstanceOf(OperationsValidationError);
            expect(dependencies.sessionService.closeAllFor).not.toHaveBeenCalled();
            expect(dependencies.sessionService.closeExpired).not.toHaveBeenCalled();
        }
    );
});
