const {
    normalizeVinylId: normalizeVinylIdShared,
    resolveUserId: resolveUserIdShared
} = require('./validation');

const DEFAULT_MAX_TEXT_LENGTH = 5000;
const MAX_TITLE_LENGTH = 50;
const CLIENT_REQUEST_ID = /^[A-Za-z0-9-]{16,64}$/;
const DUPLICATE_KEY = 11000;

class DiaryValidationError extends Error {
    constructor(message) {
        super(message);
        this.name = 'DiaryValidationError';
    }
}

class DiaryUserNotFoundError extends Error {
    constructor(message = 'No existe un usuario asociado a la sesión') {
        super(message);
        this.name = 'DiaryUserNotFoundError';
    }
}

class DiaryEntryNotFoundError extends Error {
    constructor(message = 'Entrada del diario no encontrada') {
        super(message);
        this.name = 'DiaryEntryNotFoundError';
    }
}

const normalizeVinylId = (vinylId, vinylRepository) => normalizeVinylIdShared(
    vinylId,
    vinylRepository,
    DiaryValidationError
);

const normalizeClientRequestId = (value) => {
    if (value === undefined || value === null) {
        return undefined;
    }
    if (typeof value !== 'string' || !CLIENT_REQUEST_ID.test(value)) {
        throw new DiaryValidationError('El identificador del envío no es válido');
    }
    return value;
};

/** Momento en que se escribió un eco sin conexión. Un reloj adelantado no puede fecharlo en el futuro. */
const normalizeWrittenAt = (value) => {
    if (value === undefined || value === null) {
        return undefined;
    }
    const time = typeof value === 'string' ? Date.parse(value) : NaN;
    if (Number.isNaN(time)) {
        throw new DiaryValidationError('La fecha del eco no es válida');
    }
    return new Date(Math.min(time, Date.now()));
};

const createDiaryService = ({
    diaryRepository,
    userRepository,
    vinylRepository,
    maxTextLength = DEFAULT_MAX_TEXT_LENGTH
}) => {
    if (!diaryRepository) {
        throw new Error('diaryRepository es obligatorio');
    }
    if (!userRepository) {
        throw new Error('userRepository es obligatorio');
    }

    const parsedLimit = Number(maxTextLength);
    const textLimit = Number.isInteger(parsedLimit) && parsedLimit > 0
        ? Math.min(parsedLimit, DEFAULT_MAX_TEXT_LENGTH)
        : DEFAULT_MAX_TEXT_LENGTH;

    const resolveUserId = (email) => resolveUserIdShared(
        email,
        userRepository,
        DiaryUserNotFoundError
    );

    /** Eco ya guardado con ese identificador, marcado para que el router no lo dé por nuevo. */
    const findRepeated = async (userId, clientRequestId) => {
        const entry = await diaryRepository.findByClientRequestId(userId, clientRequestId);
        return entry ? { ...entry, repeated: true } : null;
    };

    /**
     * Con `clientRequestId`, repetir la petición devuelve el eco ya guardado en lugar de crear otro.
     * `writtenAt` conserva la fecha de un eco escrito sin conexión.
     */
    const createEntry = async ({ email, text, title, vinylId, clientRequestId, writtenAt } = {}) => {
        if (typeof text !== 'string') {
            throw new DiaryValidationError('El texto es obligatorio');
        }

        const normalizedText = text.trim();
        if (normalizedText.length === 0) {
            throw new DiaryValidationError('El texto no puede estar vacío');
        }
        if (normalizedText.length > textLimit) {
            throw new DiaryValidationError(`El texto no puede superar los ${textLimit} caracteres`);
        }

        if (title !== undefined && title !== null && typeof title !== 'string') {
            throw new DiaryValidationError('El título debe ser texto');
        }
        const normalizedTitle = typeof title === 'string' ? title.trim() : '';
        if (normalizedTitle.length > MAX_TITLE_LENGTH) {
            throw new DiaryValidationError(`El título no puede superar los ${MAX_TITLE_LENGTH} caracteres`);
        }

        const requestId = normalizeClientRequestId(clientRequestId);
        const createdAt = normalizeWrittenAt(writtenAt);
        const userId = await resolveUserId(email);
        // Antes que el vinilo: si ya se guardó, da igual que después se haya borrado el disco.
        const repeated = requestId ? await findRepeated(userId, requestId) : null;
        if (repeated) {
            return repeated;
        }

        const normalizedVinylId = await normalizeVinylId(vinylId, vinylRepository);
        let entry;
        try {
            entry = await diaryRepository.create({
                text: normalizedText,
                title: normalizedTitle,
                userId,
                ...(normalizedVinylId ? { vinylId: normalizedVinylId } : {}),
                ...(requestId ? { clientRequestId: requestId } : {}),
                ...(createdAt ? { createdAt } : {})
            });
        } catch (error) {
            // Dos envíos a la vez: el índice único deja pasar uno y el otro devuelve ese mismo eco.
            const saved = requestId && error.code === DUPLICATE_KEY
                ? await findRepeated(userId, requestId)
                : null;
            if (saved) {
                return saved;
            }
            throw error;
        }

        if (normalizedVinylId && vinylRepository && entry) {
            const vinyl = await vinylRepository.findById(normalizedVinylId);
            if (vinyl) {
                const plainEntry = typeof entry.toObject === 'function'
                    ? entry.toObject()
                    : entry;
                return { ...plainEntry, vinyl };
            }
        }

        return entry;
    };

    const listEntries = async ({ email } = {}) => {
        const userId = await resolveUserId(email);
        return diaryRepository.findByUserId(userId);
    };

    const deleteEntry = async ({ email, id } = {}) => {
        const userId = await resolveUserId(email);
        const deletedEntry = await diaryRepository.deleteByIdForUser(id, userId);
        if (!deletedEntry) {
            throw new DiaryEntryNotFoundError();
        }
        return deletedEntry;
    };

    return { createEntry, listEntries, deleteEntry };
};

module.exports = {
    createDiaryService,
    DiaryValidationError,
    DiaryUserNotFoundError,
    DiaryEntryNotFoundError,
    DEFAULT_MAX_TEXT_LENGTH,
    MAX_TITLE_LENGTH
};
