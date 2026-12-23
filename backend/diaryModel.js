const mongoose = require('mongoose');
const { VINYL_POPULATE_FIELDS } = require('./vinylResponse');

const diaryEntrySchema = new mongoose.Schema(
    {
        text: {
            type: String,
            required: true,
            trim: true,
            maxlength: 5000
        },
        title: {
            type: String,
            trim: true,
            maxlength: 50,
            default: ''
        },
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
            index: true
        },
        vinylId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Vinyl',
            default: null,
            index: true
        },
        // Lo genera el navegador para cada eco. Permite repetir un envío sin duplicarlo.
        clientRequestId: {
            type: String,
            immutable: true
        },
        createdAt: {
            type: Date,
            default: Date.now,
            immutable: true
        }
    },
    { versionKey: false }
);

// Parcial: los ecos anteriores no tienen identificador y no deben chocar entre sí.
diaryEntrySchema.index(
    { userId: 1, clientRequestId: 1 },
    { unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } } }
);

const DiaryEntry = mongoose.models.DiaryEntry || mongoose.model('DiaryEntry', diaryEntrySchema);

const DiaryRepository = {
    create: async ({ text, title = '', userId, vinylId = null, clientRequestId, createdAt }) => {
        const entry = new DiaryEntry({ text, title, userId, vinylId, clientRequestId, createdAt });
        await entry.save();
        return entry;
    },

    findByClientRequestId: async (userId, clientRequestId) => {
        return DiaryEntry.findOne({ userId, clientRequestId })
            .populate('vinylId', VINYL_POPULATE_FIELDS)
            .lean();
    },

    findByUserId: async (userId) => {
        return DiaryEntry.find({ userId })
            .sort({ createdAt: -1 })
            .populate('vinylId', VINYL_POPULATE_FIELDS)
            .lean();
    },

    // Solo el recuento: el panel avisa de que un disco está en uso sin leer ningún eco.
    countByVinylId: async (vinylId) => DiaryEntry.countDocuments({ vinylId }),

    deleteByIdForUser: async (id, userId) => {
        if (!mongoose.isValidObjectId(id)) {
            return null;
        }
        return DiaryEntry.findOneAndDelete({ _id: id, userId });
    }
};

module.exports = { DiaryEntry, DiaryRepository };
