const {
    REACTION_TYPES,
    DEBATE_STATUS,
    MAX_TITLE_LENGTH,
    MAX_CONTENT_LENGTH,
    MAX_COVER_URL_LENGTH
} = require('./debateConstants');
const {
    normalizeVinylId: normalizeVinylIdShared,
    resolveUserId: resolveUserIdShared,
    normalizeHttpUrl
} = require('./validation');

class DebateValidationError extends Error {
    constructor(message) {
        super(message);
        this.name = 'DebateValidationError';
    }
}

class DebateUserNotFoundError extends Error {
    constructor(message = 'No existe un usuario asociado a la sesión') {
        super(message);
        this.name = 'DebateUserNotFoundError';
    }
}

class DebateNotFoundError extends Error {
    constructor(message = 'Debate no encontrado') {
        super(message);
        this.name = 'DebateNotFoundError';
    }
}

const normalizeTitle = (title) => {
    if (typeof title !== 'string') {
        throw new DebateValidationError('El título es obligatorio');
    }

    const normalizedTitle = title.trim();
    if (normalizedTitle.length === 0) {
        throw new DebateValidationError('El título no puede estar vacío');
    }
    if (normalizedTitle.length > MAX_TITLE_LENGTH) {
        throw new DebateValidationError(`El título no puede superar los ${MAX_TITLE_LENGTH} caracteres`);
    }

    return normalizedTitle;
};

const normalizeContent = (content) => {
    if (typeof content !== 'string') {
        throw new DebateValidationError('El contenido es obligatorio');
    }

    const normalizedContent = content.trim();
    if (normalizedContent.length === 0) {
        throw new DebateValidationError('El contenido no puede estar vacío');
    }
    if (normalizedContent.length > MAX_CONTENT_LENGTH) {
        throw new DebateValidationError(`El contenido no puede superar los ${MAX_CONTENT_LENGTH} caracteres`);
    }

    return normalizedContent;
};

const normalizeCoverImageUrl = (coverImageUrl) => normalizeHttpUrl(coverImageUrl, {
    field: 'La URL de la portada',
    maxLength: MAX_COVER_URL_LENGTH,
    required: false,
    ValidationError: DebateValidationError
});

const normalizeIsAnonymous = (isAnonymous) => {
    if (isAnonymous === undefined || isAnonymous === null) {
        return false;
    }
    if (typeof isAnonymous !== 'boolean') {
        throw new DebateValidationError('El campo de anonimato no es válido');
    }

    return isAnonymous;
};

const normalizeStatus = (status) => {
    if (!Object.values(DEBATE_STATUS).includes(status)) {
        throw new DebateValidationError('El estado del debate no es válido');
    }

    return status;
};

// Sin zona horaria, la misma hora sería otra en el servidor: se exige una fecha ISO completa.
const ISO_INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

const normalizePublishedAt = (publishedAt) => {
    if (publishedAt === undefined || publishedAt === null || publishedAt === '') {
        return null;
    }

    const date = typeof publishedAt === 'string' && ISO_INSTANT_PATTERN.test(publishedAt)
        ? new Date(publishedAt)
        : null;
    if (!date || Number.isNaN(date.getTime())) {
        throw new DebateValidationError('La fecha de publicación no es válida');
    }

    return date;
};

const getPublicationDate = (debate) => new Date(debate.publishedAt || debate.createdAt);

/** `borrador`, `programado` o `publicado`. Es la misma regla que aplica el repositorio al listar. */
const getDebateState = (debate, now) => {
    if (debate.status === DEBATE_STATUS.DRAFT) {
        return 'borrador';
    }
    return debate.publishedAt && new Date(debate.publishedAt).getTime() > now.getTime()
        ? 'programado'
        : 'publicado';
};

const normalizeVinylId = (vinylId, vinylRepository) => normalizeVinylIdShared(
    vinylId,
    vinylRepository,
    DebateValidationError
);

const createDebateService = ({
    debateRepository,
    userRepository,
    vinylRepository,
    now = () => new Date()
}) => {
    if (!debateRepository) {
        throw new Error('debateRepository es obligatorio');
    }
    if (!userRepository) {
        throw new Error('userRepository es obligatorio');
    }

    const resolveUserId = (email) => resolveUserIdShared(
        email,
        userRepository,
        DebateUserNotFoundError
    );

    // `current` es el debate guardado, si lo hay. Publicar sin fecha es publicar ahora, salvo que
    // ya fuera público: entonces conserva la suya y no cambia de sitio en El Muro.
    const resolvePublication = ({ status, publishedAt }, current = null) => {
        const normalizedStatus = normalizeStatus(status);
        const requestedDate = normalizePublishedAt(publishedAt);
        const currentTime = now();

        if (normalizedStatus === DEBATE_STATUS.DRAFT) {
            return { status: normalizedStatus, publishedAt: null };
        }
        if (requestedDate) {
            if (requestedDate.getTime() <= currentTime.getTime()) {
                throw new DebateValidationError('La fecha programada tiene que ser futura');
            }
            return { status: normalizedStatus, publishedAt: requestedDate };
        }

        const isPublic = current && getDebateState(current, currentTime) === 'publicado';
        return {
            status: normalizedStatus,
            publishedAt: isPublic ? (current.publishedAt || null) : currentTime
        };
    };

    const createDebate = async ({
        email,
        title,
        content,
        coverImageUrl,
        isAnonymous,
        vinylId,
        status,
        publishedAt
    } = {}) => {
        const normalizedTitle = normalizeTitle(title);
        const normalizedContent = normalizeContent(content);
        const normalizedCoverImageUrl = normalizeCoverImageUrl(coverImageUrl);
        const normalizedIsAnonymous = normalizeIsAnonymous(isAnonymous);
        const publication = status === undefined ? {} : resolvePublication({ status, publishedAt });
        const normalizedVinylId = await normalizeVinylId(vinylId, vinylRepository);
        const authorId = await resolveUserId(email);

        const debate = await debateRepository.create({
            title: normalizedTitle,
            content: normalizedContent,
            coverImageUrl: normalizedCoverImageUrl,
            isAnonymous: normalizedIsAnonymous,
            authorId,
            ...(normalizedVinylId ? { vinylId: normalizedVinylId } : {}),
            ...publication
        });

        if (normalizedVinylId && vinylRepository && debate) {
            const vinyl = await vinylRepository.findById(normalizedVinylId);
            if (vinyl) {
                const plainDebate = typeof debate.toObject === 'function'
                    ? debate.toObject()
                    : debate;
                return { ...plainDebate, vinyl };
            }
        }

        return debate;
    };

    const listDebates = async ({ email } = {}) => {
        let viewerId = null;

        if (email) {
            viewerId = await resolveUserId(email);
        }

        const debates = await debateRepository.findPublished(now());
        // Un debate programado aparece según su publicación, no según cuándo se escribió.
        debates.sort((left, right) => getPublicationDate(right) - getPublicationDate(left));
        return { debates, viewerId };
    };

    // Para el panel: todos los debates con su estado, primero lo que falta por publicar.
    const listAllDebates = async () => {
        const currentTime = now();
        const order = { borrador: 0, programado: 1, publicado: 2 };
        const debates = (await debateRepository.findAll())
            .map((debate) => ({ ...debate, state: getDebateState(debate, currentTime) }));

        return debates.sort((left, right) => {
            if (left.state !== right.state) {
                return order[left.state] - order[right.state];
            }
            const difference = getPublicationDate(right) - getPublicationDate(left);
            // Los programados, del más próximo al más lejano.
            return left.state === 'programado' ? -difference : difference;
        });
    };

    const updateDebate = async ({
        id,
        title,
        content,
        coverImageUrl,
        isAnonymous,
        vinylId,
        status,
        publishedAt
    } = {}) => {
        const updates = {
            title: normalizeTitle(title),
            content: normalizeContent(content),
            coverImageUrl: normalizeCoverImageUrl(coverImageUrl),
            isAnonymous: normalizeIsAnonymous(isAnonymous)
        };
        const current = await debateRepository.findById(id);
        if (!current) {
            throw new DebateNotFoundError();
        }

        Object.assign(updates, resolvePublication({ status, publishedAt }, current));
        updates.vinylId = await normalizeVinylId(vinylId, vinylRepository);

        const updated = await debateRepository.updateById(id, updates);
        if (!updated) {
            throw new DebateNotFoundError();
        }

        return { ...updated, state: getDebateState(updated, now()) };
    };

    const reactToDebate = async ({ email, id, reaction } = {}) => {
        if (!REACTION_TYPES.includes(reaction)) {
            throw new DebateValidationError('La reacción no es válida');
        }

        const userId = await resolveUserId(email);
        const result = await debateRepository.toggleReaction(id, reaction, userId, now());

        if (!result) {
            throw new DebateNotFoundError();
        }

        return {
            debate: result.debate,
            reacted: result.reacted,
            viewerId: userId
        };
    };

    const deleteDebate = async ({ id } = {}) => {
        const deletedDebate = await debateRepository.deleteById(id);

        if (!deletedDebate) {
            throw new DebateNotFoundError();
        }

        return deletedDebate;
    };

    return {
        createDebate,
        updateDebate,
        listDebates,
        listAllDebates,
        reactToDebate,
        deleteDebate
    };
};

module.exports = {
    createDebateService,
    getDebateState,
    getPublicationDate,
    DebateValidationError,
    DebateUserNotFoundError,
    DebateNotFoundError
};
