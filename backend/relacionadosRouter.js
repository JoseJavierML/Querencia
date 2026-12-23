const express = require('express');
const defaultLogger = require('./logger');
const { ArchivoValidationError, ArchivoNotFoundError } = require('./archivoErrors');

// Pública y de solo lectura, como El Mapa: solo enseña discos y artistas, nunca datos de usuarios.
const createRelacionadosRouter = ({ relacionadosService, logger = defaultLogger }) => {
    if (!relacionadosService) {
        throw new Error('relacionadosService es obligatorio');
    }

    const router = express.Router();

    router.get('/:id/relacionados', async (req, res) => {
        try {
            return res.status(200).json(await relacionadosService.getRelated(req.params.id));
        } catch (error) {
            if (error instanceof ArchivoValidationError) return res.status(400).json({ message: error.message });
            if (error instanceof ArchivoNotFoundError) return res.status(404).json({ message: error.message });

            logger.error(`No se pudieron calcular los discos relacionados: ${error.message}`);
            return res.status(500).json({ message: 'No se pudieron buscar los discos relacionados. Inténtalo de nuevo.' });
        }
    });

    return router;
};

module.exports = { createRelacionadosRouter };
