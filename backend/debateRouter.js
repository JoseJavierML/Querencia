const express = require('express');
const { REACTION_DEFINITIONS } = require('./debateConstants');
const {
    DebateValidationError,
    DebateUserNotFoundError,
    DebateNotFoundError
} = require('./debateService');
const { resolveVinylSummary } = require('./vinylResponse');

const toReactionsResponse = (reactions = {}, viewerId = null) => {
    return REACTION_DEFINITIONS.reduce((response, { key, label }) => {
        const users = Array.isArray(reactions[key]) ? reactions[key] : [];
        response[key] = {
            label,
            count: users.length,
            reactedByMe: Boolean(
                viewerId && users.some((userId) => String(userId) === String(viewerId))
            )
        };
        return response;
    }, {});
};

const MISSING_AUTHOR_NAME = 'la Administración';

// El correo completo no sale nunca de la API: solo la parte anterior a la arroba (D-53).
const getAuthorName = (debate, sessionEmail) => {
    const author = debate.authorId;
    const email = sessionEmail || (author && typeof author === 'object' ? author.email : null);
    const alias = typeof email === 'string' ? email.split('@')[0].trim() : '';

    return alias || MISSING_AUTHOR_NAME;
};

const toDebateResponse = (debate, viewerId = null, sessionEmail = null) => {
    const isAnonymous = Boolean(debate.isAnonymous);
    const vinyl = resolveVinylSummary(debate);

    return {
        _id: debate._id,
        title: debate.title,
        content: debate.content,
        coverImageUrl: debate.coverImageUrl || null,
        isAnonymous,
        createdAt: debate.createdAt,
        publishedAt: debate.publishedAt || debate.createdAt,
        authorName: isAnonymous ? null : getAuthorName(debate, sessionEmail),
        reactions: toReactionsResponse(debate.reactions, viewerId),
        ...(vinyl ? { vinylId: vinyl._id, vinyl } : {})
    };
};

const toReactionResponse = (debate, viewerId) => ({
    _id: debate._id,
    reactions: toReactionsResponse(debate.reactions, viewerId)
});

const respondWithError = (res, error, fallbackMessage) => {
    if (error instanceof DebateValidationError) {
        return res.status(400).json({ message: error.message });
    }
    if (error instanceof DebateUserNotFoundError) {
        return res.status(401).json({ message: error.message });
    }
    if (error instanceof DebateNotFoundError) {
        return res.status(404).json({ message: error.message });
    }
    return res.status(500).json({ message: fallbackMessage });
};

const createDebateRouter = ({ debateService, authMiddleware }) => {
    if (!debateService) {
        throw new Error('debateService es obligatorio');
    }
    if (typeof authMiddleware !== 'function') {
        throw new Error('authMiddleware es obligatorio');
    }

    const router = express.Router();

    const optionalAuthMiddleware = (req, res, next) => {
        if (!req.headers.authorization) {
            return next();
        }
        return authMiddleware(req, res, next);
    };

    router.get('/', optionalAuthMiddleware, async (req, res) => {
        try {
            const { debates, viewerId } = await debateService.listDebates({
                email: req.user ? req.user.email : undefined
            });

            return res.status(200).json(
                debates.map((debate) => toDebateResponse(debate, viewerId))
            );
        } catch (error) {
            return respondWithError(res, error, 'No se pudieron obtener los debates');
        }
    });

    router.post('/:id/react', authMiddleware, async (req, res) => {
        try {
            const { debate, viewerId } = await debateService.reactToDebate({
                email: req.user.email,
                id: req.params.id,
                reaction: req.body ? req.body.reaction : undefined
            });

            return res.status(200).json(toReactionResponse(debate, viewerId));
        } catch (error) {
            return respondWithError(res, error, 'No se pudo registrar la reacción');
        }
    });

    return router;
};

module.exports = { createDebateRouter, toDebateResponse };
