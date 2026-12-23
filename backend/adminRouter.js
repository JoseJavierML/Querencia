const express = require('express');
const logger = require('./logger');

const toPublicUser = (user) => ({
    email: user.email,
    role: user.role || 'usuario',
    status: user.status || 'pendiente'
});

const sameEmail = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

/**
 * Rutas de administración: comprobación de acceso, listado y borrado de usuarios.
 * Todas exigen sesión y rol administrador.
 * Al eliminar una cuenta, revokeSessions cierra sus sesiones y removeSubscriptions borra sus avisos.
 */
const createAdminRouter = ({
    userRepository, authMiddleware, adminMiddleware, revokeSessions = () => 0, removeSubscriptions = () => 0
}) => {
    if (!userRepository || !authMiddleware || !adminMiddleware) {
        throw new Error('createAdminRouter necesita userRepository, authMiddleware y adminMiddleware');
    }

    const router = express.Router();
    const requireAdmin = [authMiddleware, adminMiddleware];

    router.get('/admin/dashboard', requireAdmin, (req, res) => {
        res.status(200).json({ message: 'Bienvenido al panel de administración', user: req.user });
    });

    router.get('/users', requireAdmin, async (req, res) => {
        try {
            const users = await userRepository.getAll();
            res.status(200).json((users || []).map(toPublicUser));
        } catch (error) {
            logger.error(`Error al listar usuarios: ${error.stack || error.message}`);
            res.status(500).json({ message: 'No se pudo obtener la lista de usuarios.' });
        }
    });

    router.delete('/users/:email', requireAdmin, async (req, res) => {
        const email = String(req.params.email || '').trim();

        if (!email) {
            return res.status(400).json({ message: 'Indica el correo de la cuenta que quieres eliminar.' });
        }

        if (sameEmail(email, req.user && req.user.email)) {
            return res.status(409).json({
                message: 'No puedes eliminar tu propia cuenta desde el panel de administración.'
            });
        }

        try {
            // Primero las sesiones: si fallara el cierre, la cuenta sigue ahí y se puede reintentar.
            await revokeSessions(email);
            await removeSubscriptions(email);
            await userRepository.delete(email);
            return res.status(200).json({ message: `Usuario ${email} eliminado correctamente por el administrador` });
        } catch (error) {
            if (error.code === 'USER_NOT_FOUND') {
                return res.status(404).json({ message: error.message });
            }

            logger.error(`Error al eliminar el usuario: ${error.stack || error.message}`);
            return res.status(500).json({ message: 'No se pudo eliminar el usuario.' });
        }
    });

    return router;
};

module.exports = {
    createAdminRouter,
    toPublicUser
};
