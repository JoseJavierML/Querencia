const mongoose = require('mongoose');

const DUPLICATE_KEY = 11000;

const pushSubscriptionSchema = new mongoose.Schema(
    {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
        // Dirección que el proveedor da a cada navegador. Quien la conoce puede escribirle: no se publica
        // en ninguna respuesta ni en el registro.
        endpoint: { type: String, required: true, unique: true },
        keys: {
            p256dh: { type: String, required: true },
            auth: { type: String, required: true }
        },
        createdAt: { type: Date, default: Date.now, immutable: true },
        // Último aviso diario. Sirve para no repetirlo el mismo día.
        lastSentAt: { type: Date, default: null }
    },
    { versionKey: false }
);

const PushSubscription = mongoose.models.PushSubscription
    || mongoose.model('PushSubscription', pushSubscriptionSchema);

const PushSubscriptionRepository = {
    /** Crea o actualiza la suscripción de un navegador. Si era de otra cuenta, pasa a esta. */
    save: async ({ userId, endpoint, keys }) => {
        const upsert = () => PushSubscription.findOneAndUpdate(
            { endpoint },
            { $set: { userId, keys } },
            { upsert: true, setDefaultsOnInsert: true, runValidators: true, includeResultMetadata: true }
        );
        try {
            const { lastErrorObject } = await upsert();
            return { created: !lastErrorObject.updatedExisting };
        } catch (error) {
            if (error.code !== DUPLICATE_KEY) throw error;
            // Dos altas a la vez del mismo navegador: la segunda ya encuentra la primera.
            await upsert();
            return { created: false };
        }
    },

    /** Deja a la cuenta solo sus `limit` suscripciones más recientes. */
    trimForUser: async (userId, limit) => {
        const extra = await PushSubscription.find({ userId }).sort({ createdAt: -1, _id: -1 }).skip(limit).select('_id').lean();
        if (extra.length > 0) {
            await PushSubscription.deleteMany({ _id: { $in: extra.map(({ _id }) => _id) } });
        }
        return extra.length;
    },

    findForUser: async (userId, endpoint) => PushSubscription
        .find({ userId, ...(endpoint ? { endpoint } : {}) }).lean(),

    findAll: async () => PushSubscription.find({}).lean(),

    deleteForUser: async (userId, endpoint) => {
        const { deletedCount } = await PushSubscription.deleteMany({ userId, ...(endpoint ? { endpoint } : {}) });
        return deletedCount;
    },

    deleteById: async (id) => {
        const { deletedCount } = await PushSubscription.deleteOne({ _id: id });
        return deletedCount;
    },

    /**
     * Cambia la fecha del último aviso solo si sigue siendo `from`. Si dos envíos coinciden, uno de
     * los dos recibe `false` y no avisa.
     */
    moveLastSentAt: async (id, from, to) => {
        const { modifiedCount } = await PushSubscription.updateOne(
            { _id: id, lastSentAt: from || null },
            { $set: { lastSentAt: to || null } }
        );
        return modifiedCount === 1;
    }
};

module.exports = { PushSubscription, PushSubscriptionRepository };
