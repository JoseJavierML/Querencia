const mongoose = require('mongoose');

const sessionSchema = new mongoose.Schema(
    {
        // Solo se guarda el hash: con una copia de la base no se puede recuperar el token.
        tokenHash: { type: String, required: true, unique: true, immutable: true },
        email: { type: String, required: true },
        // Correo normalizado para cerrar todas las sesiones de una cuenta sin distinguir mayúsculas.
        emailKey: { type: String, required: true, index: true },
        role: { type: String, required: true },
        createdAt: { type: Date, required: true, immutable: true },
        expiresAt: { type: Date, required: true }
    },
    { versionKey: false }
);

// MongoDB elimina cada sesión cuando pasa su `expiresAt`.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const Session = mongoose.models.Session || mongoose.model('Session', sessionSchema);

const SessionRepository = {
    create: async (session) => Session.create(session),

    // El índice TTL borra con cierto retraso, así que la caducidad se comprueba también al leer.
    findActive: async (tokenHash, now) => Session.findOne({
        tokenHash,
        expiresAt: { $gt: now }
    }).lean(),

    deleteByTokenHash: async (tokenHash) => {
        const { deletedCount } = await Session.deleteOne({ tokenHash });
        return deletedCount;
    },

    // `exceptTokenHash` conserva una sesión: la de quien está cerrando las demás.
    deleteByEmailKey: async (emailKey, { exceptTokenHash = null } = {}) => {
        const { deletedCount } = await Session.deleteMany({
            emailKey,
            ...(exceptTokenHash ? { tokenHash: { $ne: exceptTokenHash } } : {})
        });
        return deletedCount;
    },

    deleteExpired: async (now) => {
        const { deletedCount } = await Session.deleteMany({ expiresAt: { $lte: now } });
        return deletedCount;
    },

    countExpired: async (now) => Session.countDocuments({ expiresAt: { $lte: now } }),

    // Sesiones abiertas y cuentas distintas de cada rol. Los correos no salen de la consulta.
    countActiveByRole: async (now) => Session.aggregate([
        { $match: { expiresAt: { $gt: now } } },
        { $group: { _id: { role: '$role', emailKey: '$emailKey' }, sessions: { $sum: 1 } } },
        { $group: { _id: '$_id.role', sessions: { $sum: '$sessions' }, accounts: { $sum: 1 } } },
        { $project: { _id: 0, role: '$_id', sessions: 1, accounts: 1 } },
        { $sort: { role: 1 } }
    ])
};

module.exports = { Session, SessionRepository };
