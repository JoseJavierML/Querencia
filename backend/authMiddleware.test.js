const { generateToken, revokeSessionsFor, activeSessions } = require('./authMiddleware');

afterEach(() => {
    activeSessions.clear();
});

describe('revokeSessionsFor', () => {
    test('cierra todas las sesiones de la cuenta sin distinguir mayúsculas y conserva las demás', () => {
        const first = generateToken({ email: 'ana@uclm.es', role: 'usuario' });
        const second = generateToken({ email: 'Ana@UCLM.es', role: 'usuario' });
        const other = generateToken({ email: 'luis@uclm.es', role: 'usuario' });

        expect(revokeSessionsFor(' ana@uclm.es ')).toBe(2);
        expect(activeSessions.has(first)).toBe(false);
        expect(activeSessions.has(second)).toBe(false);
        expect(activeSessions.has(other)).toBe(true);
    });

    test('devuelve 0 si la cuenta no tenía sesiones', () => {
        generateToken({ email: 'luis@uclm.es', role: 'usuario' });

        expect(revokeSessionsFor('nadie@uclm.es')).toBe(0);
        expect(activeSessions.size).toBe(1);
    });
});
