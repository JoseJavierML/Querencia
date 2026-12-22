const {
    MAX_QUERY_LENGTH,
    MAX_TITLE_LENGTH,
    MAX_ARTIST_LENGTH,
    MAX_ALBUM_LENGTH,
    MAX_COVER_URL_LENGTH,
    GENRE_DEFINITIONS,
    UNCLASSIFIED_GENRE
} = require('./archivoConstants');
const {
    buildCatalogKey,
    extractReleaseYear,
    extractYouTubeVideoId,
    normalizeForComparison,
    normalizeTags,
    parseNonNegativeNumber
} = require('./archivoUtils');
const { ArchivoValidationError, ArchivoNotFoundError } = require('./archivoErrors');
const { cleanStoreUrl, ITUNES_HOSTS } = require('./itunesClient');
const { normalizeHttpUrl } = require('./validation');
const { toVinylSummary } = require('./vinylResponse');

const GENRE_LABELS = Object.freeze(GENRE_DEFINITIONS.map(({ label }) => label));
const ITUNES_ID_PATTERN = /^itunes:(song:)?\d{1,20}$/;
const FIRST_RECORDING_YEAR = 1860;
const MIN_SEARCH_LENGTH = 2;

class VinylDuplicateError extends Error {
    constructor(vinyl) {
        super(vinyl
            ? `«${vinyl.title}», de ${vinyl.artist}, ya está en El Archivo`
            : 'Ese disco ya está en El Archivo');
        this.name = 'VinylDuplicateError';
        this.vinyl = vinyl;
    }
}

class VinylInUseError extends Error {
    constructor(references) {
        super('El disco está en uso. Confirma que quieres eliminarlo de todas formas');
        this.name = 'VinylInUseError';
        this.references = references;
    }
}

const requireText = (value, field, maxLength) => {
    const normalized = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
    if (!normalized) {
        throw new ArchivoValidationError(`${field} es obligatorio`);
    }
    if (normalized.length > maxLength) {
        throw new ArchivoValidationError(`${field} no puede superar los ${maxLength} caracteres`);
    }
    return normalized;
};

const optionalText = (value, field, maxLength) => (
    value === undefined || value === null || (typeof value === 'string' && !value.trim())
        ? null
        : requireText(value, field, maxLength)
);

const normalizeVideo = (value) => {
    if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) {
        return null;
    }
    const videoId = extractYouTubeVideoId(value);
    if (!videoId) {
        throw new ArchivoValidationError('El vídeo de YouTube no es válido. Pega su enlace o su identificador de 11 caracteres');
    }
    return videoId;
};

const normalizeYear = (value, currentYear) => {
    if (value === undefined || value === null || value === '') {
        return null;
    }
    const year = Number(value);
    if (!Number.isInteger(year) || year < FIRST_RECORDING_YEAR || year > currentYear + 1) {
        throw new ArchivoValidationError(`El año tiene que estar entre ${FIRST_RECORDING_YEAR} y ${currentYear + 1}`);
    }
    return year;
};

// Datos del resultado de iTunes elegido en el buscador del panel. Sirven para enlazar la ficha
// con la tienda y mostrar la duración; el resto de campos los decide quien edita.
const normalizeSource = (source) => {
    if (source === undefined || source === null) {
        return null;
    }
    const id = typeof source.id === 'string' ? source.id.trim() : '';
    const url = cleanStoreUrl(source.url);
    if (!ITUNES_ID_PATTERN.test(id) || (url && !ITUNES_HOSTS.includes(new URL(url).hostname))) {
        throw new ArchivoValidationError('El origen de iTunes no es válido');
    }
    return {
        id,
        url,
        duration: parseNonNegativeNumber(source.duration, 0) || null,
        tags: normalizeTags(source.tags)
    };
};

const getYear = (vinyl) => extractReleaseYear(vinyl.lastFmInfo ? vinyl.lastFmInfo.published : null);

/** Qué le falta a una ficha para verse completa en la galería. */
const findVinylIssues = (vinyl) => [
    !GENRE_LABELS.includes(vinyl.genre) && 'genero',
    !vinyl.coverUrl && 'portada',
    !vinyl.youtubeVideoId && 'video',
    !vinyl.album && 'album',
    !getYear(vinyl) && 'anio'
].filter(Boolean);

const toAdminVinyl = (vinyl) => ({
    ...toVinylSummary(vinyl),
    year: getYear(vinyl),
    storeUrl: (vinyl.lastFmInfo && vinyl.lastFmInfo.url) || null,
    curatedAt: vinyl.curatedAt || null,
    issues: findVinylIssues(vinyl)
});

const isDuplicateKeyError = (error) => Boolean(error && error.code === 11000);

/**
 * Gestión de El Archivo desde el panel. `onVinylUpdated` recibe la ficha corregida para llevar el
 * cambio a las pistas de El Velo que aún no han sonado, y devuelve cuántas ha actualizado.
 */
const createCatalogAdminService = ({
    vinylRepository,
    debateRepository,
    diaryRepository,
    veloRepository,
    itunes,
    onVinylUpdated = async () => 0,
    now = () => new Date()
}) => {
    if (!vinylRepository || !debateRepository || !diaryRepository || !veloRepository || !itunes) {
        throw new Error('createCatalogAdminService necesita los repositorios y el cliente de iTunes');
    }

    const compareVinyls = (left, right) => `${left.artist} ${left.title}`
        .localeCompare(`${right.artist} ${right.title}`, 'es', { sensitivity: 'base' });

    const inTitle = ({ title }, words) => {
        const text = normalizeForComparison(title);
        return Number(words.every((word) => text.includes(word)));
    };

    const listVinyls = async ({ search, onlyIncomplete = false } = {}) => {
        const words = normalizeForComparison(optionalText(search, 'La búsqueda', MAX_QUERY_LENGTH) || '')
            .split(' ')
            .filter(Boolean);
        const vinyls = (await vinylRepository.findAll()).map(toAdminVinyl);
        const matches = vinyls.filter((vinyl) => {
            if (onlyIncomplete && vinyl.issues.length === 0) {
                return false;
            }
            const text = normalizeForComparison(`${vinyl.artist} ${vinyl.title} ${vinyl.album || ''} ${vinyl.genre}`);
            return words.every((word) => text.includes(word));
        });

        return {
            total: vinyls.length,
            incomplete: vinyls.filter(({ issues }) => issues.length > 0).length,
            genres: [...GENRE_LABELS],
            // Primero los discos con ese título: «Lágrimas negras» también es el álbum de otras canciones.
            vinyls: matches.sort((left, right) => (
                inTitle(right, words) - inTitle(left, words) || compareVinyls(left, right)
            ))
        };
    };

    const findExisting = async (id) => {
        const vinyl = await vinylRepository.findById(id);
        if (!vinyl) {
            throw new ArchivoNotFoundError('El disco no existe en El Archivo');
        }
        return vinyl;
    };

    const normalizeGenre = (genre, current) => {
        const normalized = typeof genre === 'string' && genre.trim() ? genre.trim() : UNCLASSIFIED_GENRE;
        // Un género suelto que ya estaba guardado no impide corregir el resto de la ficha.
        const isAllowed = GENRE_LABELS.includes(normalized)
            || normalized === UNCLASSIFIED_GENRE
            || (current && normalized === current.genre);
        if (!isAllowed) {
            throw new ArchivoValidationError('El género no es uno de los filtros de El Archivo');
        }
        return normalized;
    };

    const normalizeInput = (input, current = null) => {
        const title = requireText(input.title, 'El título', MAX_TITLE_LENGTH);
        const artist = requireText(input.artist, 'El artista', MAX_ARTIST_LENGTH);
        const catalogKey = buildCatalogKey(artist, title);
        if (!catalogKey) {
            throw new ArchivoValidationError('El título y el artista necesitan alguna letra o número');
        }

        const album = optionalText(input.album, 'El álbum', MAX_ALBUM_LENGTH);
        const year = normalizeYear(input.year, now().getFullYear());
        const source = normalizeSource(input.source);
        const previousInfo = (current && current.lastFmInfo) || {};
        // Si el año no cambia, se conserva la fecha completa que hubiera dado el proveedor.
        const published = current && getYear(current) === year ? previousInfo.published || null : year && String(year);
        const lastFmInfo = source
            ? {
                mbid: source.id,
                url: source.url,
                listeners: 0,
                playcount: 0,
                duration: source.duration,
                summary: '',
                tags: source.tags,
                fetchedAt: now()
            }
            : previousInfo;

        return {
            title,
            artist,
            album,
            catalogKey,
            coverUrl: normalizeHttpUrl(input.coverUrl, {
                field: 'La URL de la portada',
                maxLength: MAX_COVER_URL_LENGTH,
                ValidationError: ArchivoValidationError
            }),
            genre: normalizeGenre(input.genre, current),
            youtubeVideoId: normalizeVideo(input.youtube),
            lastFmInfo: { ...lastFmInfo, album, published },
            curatedAt: now()
        };
    };

    const rejectDuplicate = async (catalogKey, ownId = null) => {
        const existing = await vinylRepository.findByCatalogKey(catalogKey);
        if (existing && String(existing._id) !== String(ownId)) {
            throw new VinylDuplicateError(toVinylSummary(existing));
        }
    };

    // El índice único de `catalogKey` cubre dos altas simultáneas del mismo disco.
    const saveUnique = async (catalogKey, save) => {
        try {
            return await save();
        } catch (error) {
            if (isDuplicateKeyError(error)) {
                await rejectDuplicate(catalogKey);
                throw new VinylDuplicateError(null);
            }
            throw error;
        }
    };

    const createVinyl = async (input = {}) => {
        const data = normalizeInput(input);
        await rejectDuplicate(data.catalogKey);
        const created = await saveUnique(data.catalogKey, () => vinylRepository.create(data));
        return toAdminVinyl(typeof created.toObject === 'function' ? created.toObject() : created);
    };

    const updateVinyl = async (id, input = {}) => {
        const current = await findExisting(id);
        const data = normalizeInput(input, current);
        await rejectDuplicate(data.catalogKey, current._id);
        const updated = await saveUnique(data.catalogKey, () => vinylRepository.updateById(id, data));
        if (!updated) {
            throw new ArchivoNotFoundError('El disco no existe en El Archivo');
        }

        return {
            vinyl: toAdminVinyl(updated),
            updatedTracks: await onVinylUpdated(updated)
        };
    };

    const countReferences = async (id) => {
        const [velo, diario, muro] = await Promise.all(
            [veloRepository, diaryRepository, debateRepository].map((repository) => repository.countByVinylId(id))
        );
        return { velo, diario, muro };
    };

    const getVinyl = async (id) => {
        const vinyl = await findExisting(id);
        return { vinyl: toAdminVinyl(vinyl), references: await countReferences(id) };
    };

    const deleteVinyl = async (id, { acceptReferences = false } = {}) => {
        const { vinyl, references } = await getVinyl(id);
        if (!acceptReferences && Object.values(references).some((count) => count > 0)) {
            throw new VinylInUseError(references);
        }
        if (!await vinylRepository.deleteById(id)) {
            throw new ArchivoNotFoundError('El disco no existe en El Archivo');
        }
        return { vinyl, references };
    };

    const searchStore = async ({ term, type } = {}) => {
        const normalizedTerm = requireText(term, 'La búsqueda', MAX_QUERY_LENGTH);
        if (normalizedTerm.length < MIN_SEARCH_LENGTH) {
            throw new ArchivoValidationError(`Escribe al menos ${MIN_SEARCH_LENGTH} caracteres`);
        }

        const candidates = await itunes.searchCatalog({
            term: normalizedTerm,
            type: type === 'album' ? 'album' : 'song'
        });
        const stored = new Set((await vinylRepository.findAll()).map(({ catalogKey }) => catalogKey));

        return candidates.map(({ title, artist, album, coverUrl, genre, lastFmInfo }) => ({
            title,
            artist,
            album,
            coverUrl,
            year: extractReleaseYear(lastFmInfo.published),
            // iTunes puede dar un género que no es ningún filtro: se deja sin clasificar para elegirlo.
            genre: GENRE_LABELS.includes(genre) ? genre : UNCLASSIFIED_GENRE,
            storeGenre: lastFmInfo.tags[0] || null,
            source: {
                id: lastFmInfo.mbid,
                url: lastFmInfo.url,
                duration: lastFmInfo.duration,
                tags: lastFmInfo.tags
            },
            inCatalog: stored.has(buildCatalogKey(artist, title))
        }));
    };

    return { listVinyls, getVinyl, createVinyl, updateVinyl, deleteVinyl, searchStore };
};

module.exports = {
    createCatalogAdminService,
    findVinylIssues,
    GENRE_LABELS,
    VinylDuplicateError,
    VinylInUseError
};
