const mongoose = require('mongoose');
const {
    REACTION_TYPES,
    DEBATE_STATUS,
    MAX_TITLE_LENGTH,
    MAX_CONTENT_LENGTH,
    MAX_COVER_URL_LENGTH
} = require('./debateConstants');
const { VINYL_POPULATE_FIELDS } = require('./vinylResponse');

const reactionSchema = new mongoose.Schema(
    REACTION_TYPES.reduce((schema, reaction) => {
        schema[reaction] = {
            type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
            default: []
        };
        return schema;
    }, {}),
    { _id: false }
);

const debateSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            required: true,
            trim: true,
            maxlength: MAX_TITLE_LENGTH
        },
        content: {
            type: String,
            required: true,
            trim: true,
            maxlength: MAX_CONTENT_LENGTH
        },
        coverImageUrl: {
            type: String,
            trim: true,
            maxlength: MAX_COVER_URL_LENGTH,
            default: null
        },
        isAnonymous: {
            type: Boolean,
            default: false
        },
        authorId: {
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
        status: {
            type: String,
            enum: Object.values(DEBATE_STATUS),
            default: DEBATE_STATUS.PUBLISHED
        },
        // Con una fecha futura, el debate está programado. Sin fecha vale la de creación.
        publishedAt: {
            type: Date,
            default: null
        },
        createdAt: {
            type: Date,
            default: Date.now,
            immutable: true
        },
        reactions: {
            type: reactionSchema,
            default: () => ({})
        }
    },
    { versionKey: false }
);

const Debate = mongoose.models.Debate || mongoose.model('Debate', debateSchema);

// Lo que puede ver cualquiera. `null` incluye los debates antiguos, que no tienen estos campos;
// un estado desconocido no se publica.
const visibleAt = (now) => ({
    status: { $in: [DEBATE_STATUS.PUBLISHED, null] },
    $or: [{ publishedAt: null }, { publishedAt: { $lte: now } }]
});

const DebateRepository = {
    create: async ({
        title,
        content,
        coverImageUrl = null,
        isAnonymous = false,
        authorId,
        vinylId = null,
        status = DEBATE_STATUS.PUBLISHED,
        publishedAt = null
    }) => {
        const debate = new Debate({
            title, content, coverImageUrl, isAnonymous, authorId, vinylId, status, publishedAt
        });
        await debate.save();
        return debate;
    },

    // Todos, también borradores y programados: solo para administración y scripts.
    findAll: async () => {
        return Debate.find({})
            .sort({ createdAt: -1 })
            .populate('authorId', 'email')
            .populate('vinylId', VINYL_POPULATE_FIELDS)
            .lean();
    },

    findPublished: async (now) => {
        return Debate.find(visibleAt(now))
            .sort({ createdAt: -1 })
            .populate('authorId', 'email')
            .populate('vinylId', VINYL_POPULATE_FIELDS)
            .lean();
    },

    findById: async (id) => {
        if (!mongoose.isValidObjectId(id)) {
            return null;
        }

        return Debate.findById(id).lean();
    },

    updateById: async (id, updates) => {
        if (!mongoose.isValidObjectId(id)) {
            return null;
        }

        return Debate.findByIdAndUpdate(id, { $set: updates }, { new: true, runValidators: true })
            .populate('authorId', 'email')
            .populate('vinylId', VINYL_POPULATE_FIELDS)
            .lean();
    },

    countByVinylId: async (vinylId) => Debate.countDocuments({ vinylId }),

    deleteById: async (id) => {
        if (!mongoose.isValidObjectId(id)) {
            return null;
        }

        return Debate.findByIdAndDelete(id);
    },

    toggleReaction: async (id, reaction, userId, now = new Date()) => {
        if (!mongoose.isValidObjectId(id) || !REACTION_TYPES.includes(reaction)) {
            return null;
        }

        const reactionPath = `reactions.${reaction}`;

        const removed = await Debate.findOneAndUpdate(
            { _id: id, ...visibleAt(now), [reactionPath]: userId },
            { $pull: { [reactionPath]: userId } },
            { new: true }
        );

        if (removed) {
            return { debate: removed, reacted: false };
        }

        const added = await Debate.findOneAndUpdate(
            { _id: id, ...visibleAt(now) },
            { $addToSet: { [reactionPath]: userId } },
            { new: true }
        );

        if (!added) {
            return null;
        }

        return { debate: added, reacted: true };
    }
};

module.exports = { Debate, DebateRepository };
