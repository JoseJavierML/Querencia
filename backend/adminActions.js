/**
 * Envuelve las rutas del panel: responde con lo que devuelve la acción, `{ status, body }`.
 * `describeError(error)` da `[estado, código, detalles]` para un error conocido. Con cualquier otro
 * responde 500 con el mensaje `fallback`, y el motivo se queda en el registro.
 */
const createActionHandler = ({ describeError, logger }) => (fallback, action) => async (req, res) => {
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

module.exports = { createActionHandler };
