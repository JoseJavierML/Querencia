const express = require('express');
const defaultLogger = require('./logger');
const {
    ArchivoValidationError,
    ArchivoNotFoundError,
    ArchivoUpstreamError,
    ArchivoTimeoutError
} = require('./archivoErrors');
const { VinylDuplicateError, VinylInUseError } = require('./catalogAdminService');
const {
    DebateValidationError,
    DebateUserNotFoundError,
    DebateNotFoundError,
    getDebateState
} = require('./debateService');
const { toDebateResponse } = require('./debateRouter');
const { VeloValidationError, VeloTrackNotFoundError, VeloDuplicateDateError } = require('./veloService');
const { VeloDateOccupiedError, VeloTrackHeardError } = require('./veloCalendarService');
const { toAdminTrackResponse } = require('./veloRouter');

// Estado y código de cada error conocido. Lo que no está aquí es un 500 sin detalles.
const describeError = (error) => {
    if (error instanceof VinylDuplicateError) {
        return [409, 'VINYL_DUPLICATED', { disco: error.vinyl }];
    }
    if (error instanceof VinylInUseError) {
        return [409, 'VINYL_IN_USE', { referencias: error.references }];
    }
    if (error instanceof VeloDateOccupiedError) {
        return [409, 'DATE_OCCUPIED', { pista: { title: error.track.title, artist: error.track.artist } }];
    }
    if (error instanceof VeloTrackHeardError) {
        return [409, 'TRACK_HEARD'];
    }
    if (error instanceof VeloDuplicateDateError) {
        return [409, 'DATE_OCCUPIED'];
    }
    if ([ArchivoValidationError, DebateValidationError, VeloValidationError].some((type) => error instanceof type)) {
        return [400, 'INVALID_DATA'];
    }
    if (error instanceof DebateUserNotFoundError) {
        return [401, 'UNKNOWN_USER'];
    }
    if ([ArchivoNotFoundError, DebateNotFoundError, VeloTrackNotFoundError].some((type) => error instanceof type)) {
        return [404, 'NOT_FOUND'];
    }
    if (error instanceof ArchivoTimeoutError) {
        return [504, 'STORE_TIMEOUT'];
    }
    if (error instanceof ArchivoUpstreamError) {
        return [502, 'STORE_ERROR'];
    }
    return null;
};

/**
 * Gestión de contenidos para administradores: discos de El Archivo, calendario de El Velo y debates
 * de El Muro. El rol se comprueba una sola vez, en la entrada, así que ninguna ruta puede olvidarlo.
 */
const createCmsRouter = ({
    catalogAdminService,
    veloCalendarService,
    debateService,
    authMiddleware,
    adminMiddleware,
    now = () => new Date(),
    logger = defaultLogger
}) => {
    if (!catalogAdminService || !veloCalendarService || !debateService) {
        throw new Error('createCmsRouter necesita los servicios de catálogo, calendario y debates');
    }
    if (typeof authMiddleware !== 'function' || typeof adminMiddleware !== 'function') {
        throw new Error('createCmsRouter necesita authMiddleware y adminMiddleware');
    }

    const router = express.Router();
    router.use(authMiddleware, adminMiddleware);

    // `fallback` es el mensaje si falla algo inesperado; el motivo se queda en el registro.
    const handle = (fallback, action) => async (req, res) => {
        try {
            const { status = 200, body } = await action(req);
            return res.status(status).json(body);
        } catch (error) {
            const known = describeError(error);
            if (known) {
                const [status, code, details = {}] = known;
                return res.status(status).json({ message: error.message, code, ...details });
            }
            logger.error(`${req.method} ${req.originalUrl}: ${error.stack || error.message}`);
            return res.status(500).json({ message: fallback });
        }
    };

    // --- El Archivo ---
    router.get('/discos', handle('No se pudo obtener el catálogo', async (req) => {
        const { total, incomplete, genres, vinyls } = await catalogAdminService.listVinyls({
            search: req.query.buscar,
            onlyIncomplete: req.query.revision === '1'
        });
        return { body: { total, porCompletar: incomplete, generos: genres, discos: vinyls } };
    }));

    router.get('/discos/:id', handle('No se pudo obtener el disco', async (req) => {
        const { vinyl, references } = await catalogAdminService.getVinyl(req.params.id);
        return { body: { disco: vinyl, referencias: references } };
    }));

    router.post('/discos', handle('No se pudo guardar el disco', async (req) => ({
        status: 201,
        body: { disco: await catalogAdminService.createVinyl(req.body || {}), pistasActualizadas: 0 }
    })));

    router.put('/discos/:id', handle('No se pudo guardar el disco', async (req) => {
        const { vinyl, updatedTracks } = await catalogAdminService.updateVinyl(req.params.id, req.body || {});
        return { body: { disco: vinyl, pistasActualizadas: updatedTracks } };
    }));

    router.delete('/discos/:id', handle('No se pudo eliminar el disco', async (req) => {
        const { vinyl, references } = await catalogAdminService.deleteVinyl(req.params.id, {
            acceptReferences: req.query.confirmar === '1'
        });
        return { body: { disco: vinyl, referencias: references } };
    }));

    router.get('/itunes', handle('No se pudo buscar en iTunes', async (req) => ({
        body: {
            resultados: await catalogAdminService.searchStore({ term: req.query.termino, type: req.query.tipo })
        }
    })));

    // --- El Velo ---
    const toDay = ({ date, status, track }) => ({ date, status, track: track && toAdminTrackResponse(track) });

    router.get('/velo/calendario', handle('No se pudo obtener el calendario', async (req) => {
        const { days, ...calendar } = await veloCalendarService.getMonth({ month: req.query.mes });
        return { body: { ...calendar, days: days.map(toDay) } };
    }));

    router.put('/velo/calendario/:date', handle('No se pudo programar el disco', async (req) => {
        const body = req.body || {};
        const track = await veloCalendarService.assignVinyl({
            date: req.params.date,
            vinylId: body.vinylId,
            replace: body.replace
        });
        return { body: { pista: toAdminTrackResponse(track) } };
    }));

    router.post('/velo/calendario/:date/mover', handle('No se pudo mover la pista', async (req) => {
        const body = req.body || {};
        const track = await veloCalendarService.moveTrack({ from: req.params.date, to: body.to, swap: body.swap });
        return { body: { pista: toAdminTrackResponse(track) } };
    }));

    router.delete('/velo/calendario/:date', handle('No se pudo quitar la pista', async (req) => ({
        body: { pista: toAdminTrackResponse(await veloCalendarService.removeTrack({ date: req.params.date })) }
    })));

    // --- El Muro ---
    const toAdminDebate = (debate, sessionEmail = null) => ({
        ...toDebateResponse(debate, null, sessionEmail),
        // La fecha tal como está guardada: `null` si no se ha fijado ninguna.
        publishedAt: debate.publishedAt || null,
        state: debate.state || getDebateState(debate, now())
    });
    const readDebate = ({ title, content, coverImageUrl, isAnonymous, vinylId, status, publishedAt }) => ({
        title, content, coverImageUrl, isAnonymous, vinylId, status: status === undefined ? null : status, publishedAt
    });

    router.get('/debates', handle('No se pudieron obtener los debates', async () => ({
        body: (await debateService.listAllDebates()).map((debate) => toAdminDebate(debate))
    })));

    router.post('/debates', handle('No se pudo guardar el debate', async (req) => {
        const debate = await debateService.createDebate({ ...readDebate(req.body || {}), email: req.user.email });
        return { status: 201, body: toAdminDebate(debate, req.user.email) };
    }));

    router.put('/debates/:id', handle('No se pudo guardar el debate', async (req) => ({
        body: toAdminDebate(await debateService.updateDebate({ ...readDebate(req.body || {}), id: req.params.id }))
    })));

    router.delete('/debates/:id', handle('No se pudo eliminar el debate', async (req) => {
        const debate = await debateService.deleteDebate({ id: req.params.id });
        return { body: { deleted: true, _id: debate._id } };
    }));

    return router;
};

module.exports = { createCmsRouter };
