const { OBJECT_ID_PATTERN } = require('./archivoConstants');

const PASSWORD_MIN_LENGTH = 8;
// bcrypt no lee más allá de 72 bytes: dos contraseñas que solo cambian después serían la misma.
const PASSWORD_MAX_BYTES = 72;

/** Motivo por el que una contraseña nueva no sirve, o `null` si es válida. */
const findPasswordProblem = (password) => {
    if ([...password].length < PASSWORD_MIN_LENGTH) {
        return `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`;
    }
    if (Buffer.byteLength(password) > PASSWORD_MAX_BYTES) {
        return 'La contraseña es demasiado larga';
    }
    return null;
};

const isValidObjectId = (value) => (
    typeof value === 'string' && OBJECT_ID_PATTERN.test(value.trim())
);

const normalizeVinylId = async (vinylId, vinylRepository, ValidationError = Error) => {
    if (vinylId === undefined || vinylId === null || vinylId === '') {
        return null;
    }
    if (typeof vinylId !== 'string' || !isValidObjectId(vinylId)) {
        throw new ValidationError('El vinilo seleccionado no es válido');
    }

    const normalizedVinylId = vinylId.trim();
    if (vinylRepository) {
        const vinyl = await vinylRepository.findById(normalizedVinylId);
        if (!vinyl) {
            throw new ValidationError('El vinilo seleccionado no existe en El Archivo');
        }
    }

    return normalizedVinylId;
};

const resolveUserId = async (email, userRepository, UserNotFoundError = Error) => {
    const user = await userRepository.findByEmail(email);
    if (!user) {
        throw new UserNotFoundError();
    }
    return user._id;
};

const normalizeHttpUrl = (value, {
    field,
    maxLength,
    required = false,
    ValidationError = Error
}) => {
    if (value === undefined || value === null) {
        if (required) {
            throw new ValidationError(`${field} es obligatorio`);
        }
        return null;
    }
    if (typeof value !== 'string') {
        throw new ValidationError(`${field} no es válido`);
    }

    const normalized = value.trim();
    if (normalized.length === 0) {
        if (required) {
            throw new ValidationError(`${field} es obligatorio`);
        }
        return null;
    }
    if (normalized.length > maxLength) {
        throw new ValidationError(`${field} no puede superar los ${maxLength} caracteres`);
    }

    let parsedUrl;
    try {
        parsedUrl = new URL(normalized);
    } catch (error) {
        throw new ValidationError(`${field} no es válido`);
    }

    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        throw new ValidationError(`${field} debe empezar por http o https`);
    }

    return normalized;
};

module.exports = {
    findPasswordProblem,
    isValidObjectId,
    normalizeVinylId,
    resolveUserId,
    normalizeHttpUrl
};
