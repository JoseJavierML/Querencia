const express = require('express');
const defaultLogger = require('./logger');
const {
    ArchivoValidationError,
    ArchivoNotFoundError,
    ArchivoUpstreamError,
    ArchivoTimeoutError,
    ArchivoConfigurationError
} = require('./archivoService');

// Un fallo de configuración del servidor (por ejemplo, una clave de proveedor
// ausente) se registra con su detalle, pero al cliente solo le llega un mensaje
// genérico: los nombres de variables y la configuración interna no salen de aquí.
const CONFIGURATION_FAILURE_MESSAGE = 'La búsqueda externa no está disponible en este momento. Inténtalo más tarde.';

const respondWithError = (res, error, fallbackMessage, logger = defaultLogger) => {
    if (error instanceof ArchivoValidationError) {
        return res.status(400).json({ message: error.message });
    }
    if (error instanceof ArchivoNotFoundError) {
        return res.status(404).json({ message: error.message });
    }
    if (error instanceof ArchivoConfigurationError) {
        logger.error(`El Archivo no está configurado para consultas externas: ${error.message}`);
        return res.status(503).json({ message: CONFIGURATION_FAILURE_MESSAGE });
    }
    if (error instanceof ArchivoTimeoutError) {
        return res.status(504).json({ message: error.message });
    }
    if (error instanceof ArchivoUpstreamError) {
        return res.status(502).json({ message: error.message });
    }
    if (error && error.code === 11000) {
        return res.status(409).json({ message: 'El disco ya existe en el archivo' });
    }

    return res.status(500).json({ message: fallbackMessage });
};

const createArchivoRouter = ({ archivoService, authMiddleware, logger = defaultLogger }) => {
    if (!archivoService) {
        throw new Error('archivoService es obligatorio');
    }
    if (typeof authMiddleware !== 'function') {
        throw new Error('authMiddleware es obligatorio');
    }

    const router = express.Router();

    router.use(authMiddleware);

    router.get('/discos', async (req, res) => {
        try {
            const result = await archivoService.getCatalog({
                genre: req.query ? req.query.genero : undefined,
                artist: req.query ? req.query.artista : undefined
            });

            return res.status(200).json(result);
        } catch (error) {
            return respondWithError(res, error, 'No se pudo obtener el catálogo del archivo', logger);
        }
    });

    router.get('/disco/:id', async (req, res) => {
        try {
            const vinyl = await archivoService.getVinylById(req.params.id);
            return res.status(200).json(vinyl);
        } catch (error) {
            return respondWithError(res, error, 'No se pudo obtener el disco', logger);
        }
    });

    router.post('/buscar', async (req, res) => {
        try {
            const body = req.body || {};
            const result = await archivoService.searchVinyl({
                query: body.query,
                artist: body.artist,
                title: body.title
            });

            return res.status(result.created ? 201 : 200).json({
                disco: result.vinyl,
                cached: result.cached,
                created: result.created,
                stale: result.stale
            });
        } catch (error) {
            return respondWithError(res, error, 'No se pudo buscar el disco', logger);
        }
    });

    return router;
};

module.exports = { createArchivoRouter, CONFIGURATION_FAILURE_MESSAGE };
