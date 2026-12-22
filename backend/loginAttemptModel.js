const mongoose = require('mongoose');

// Contadores del inicio de sesión (loginLimiter.js) y de las altas (signupLimiter.js).
const loginAttemptSchema = new mongoose.Schema(
    {
        // Hash de la clave: la base no guarda ni la IP ni el correo.
        _id: { type: String, required: true },
        count: { type: Number, required: true },
        expiresAt: { type: Date, required: true }
    },
    { versionKey: false }
);

loginAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const LoginAttempt = mongoose.models.LoginAttempt || mongoose.model('LoginAttempt', loginAttemptSchema);

const LoginAttemptRepository = {
    // Suma y lee en una sola operación: varias peticiones a la vez no pueden saltarse el límite.
    // Si el plazo anterior ya venció, empieza a contar de nuevo aunque el índice TTL no lo haya borrado.
    hit: async (key, { now, expiresAt }) => {
        const isOpen = { $gt: ['$expiresAt', now] };
        return LoginAttempt.findOneAndUpdate(
            { _id: key },
            [{
                $set: {
                    count: { $cond: [isOpen, { $add: ['$count', 1] }, 1] },
                    expiresAt: { $cond: [isOpen, '$expiresAt', expiresAt] }
                }
            }],
            { upsert: true, returnDocument: 'after', updatePipeline: true }
        ).lean();
    },

    release: async (key) => {
        await LoginAttempt.updateOne({ _id: key, count: { $gt: 0 } }, { $inc: { count: -1 } });
    },

    clear: async (key) => {
        await LoginAttempt.deleteOne({ _id: key });
    }
};

module.exports = { LoginAttempt, LoginAttemptRepository };
