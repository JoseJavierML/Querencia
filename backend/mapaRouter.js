const express = require('express');
const defaultLogger = require('./logger');

// Ruta pública y de solo lectura: devuelve datos del catálogo, nunca de los usuarios (D-53).
const createMapaRouter = ({ mapaService, logger = defaultLogger }) => {
    if (!mapaService) {
        throw new Error('mapaService es obligatorio');
    }

    const router = express.Router();

    router.get('/', async (req, res) => {
        try {
            return res.status(200).json(await mapaService.getMap());
        } catch (error) {
            logger.error(`No se pudo preparar El Mapa: ${error.message}`);
            return res.status(500).json({ message: 'No se pudo abrir El Mapa. Inténtalo de nuevo.' });
        }
    });

    return router;
};

module.exports = { createMapaRouter };
