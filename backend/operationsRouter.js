const express = require('express');
const defaultLogger = require('./logger');
const { createActionHandler } = require('./adminActions');
const { getBearerToken } = require('./authMiddleware');
const { REASONS } = require('./linkChecker');
const { LinkAuditRunningError } = require('./linkAuditService');
const { OperationsValidationError } = require('./operationsService');

const describeError = (error) => {
    if (error instanceof OperationsValidationError) {
        return [400, 'INVALID_DATA'];
    }
    if (error instanceof LinkAuditRunningError) {
        return [409, 'AUDIT_RUNNING'];
    }
    return null;
};

const toAuditResponse = ({ running, report }) => ({
    running,
    report: report && {
        ...report,
        issues: report.issues.map((issue) => ({ ...issue, message: REASONS[issue.reason] || 'Conviene revisarlo' }))
    }
});

/** Salud operativa del panel. Como en `cmsRouter`, el rol se comprueba una sola vez, en la entrada. */
const createOperationsRouter = ({
    operationsService,
    linkAuditService,
    authMiddleware,
    adminMiddleware,
    logger = defaultLogger
}) => {
    if (!operationsService || !linkAuditService) {
        throw new Error('createOperationsRouter necesita operationsService y linkAuditService');
    }
    if (typeof authMiddleware !== 'function' || typeof adminMiddleware !== 'function') {
        throw new Error('createOperationsRouter necesita authMiddleware y adminMiddleware');
    }

    const router = express.Router();
    const handle = createActionHandler({ describeError, logger });
    router.use(authMiddleware, adminMiddleware);

    router.get('/', handle('No se pudo obtener el estado de la aplicación', async () => ({
        body: await operationsService.getHealth()
    })));

    // El correo va en el cuerpo, no en la dirección, para que no quede en el registro de peticiones.
    router.post('/sesiones/cerrar', handle('No se pudieron cerrar las sesiones', async (req) => {
        const { alcance, email } = req.body || {};
        const closed = await operationsService.closeSessions({
            scope: alcance,
            email,
            currentToken: getBearerToken(req),
            currentEmail: req.user.email
        });
        return { body: { cerradas: closed } };
    }));

    router.get('/enlaces', handle('No se pudo obtener la última revisión', async () => ({
        body: toAuditResponse(await linkAuditService.getLast())
    })));

    router.post('/enlaces/revisar', handle('No se pudieron revisar los enlaces', async () => ({
        body: toAuditResponse(await linkAuditService.run())
    })));

    return router;
};

module.exports = { createOperationsRouter };
