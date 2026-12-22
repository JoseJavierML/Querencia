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

    deleteByEmailKey: async (emailKey) => {
        const { deletedCount } = await Session.deleteMany({ emailKey });
        return deletedCount;
    }
};

module.exports = { Session, SessionRepository };
