const { MAX_TITLE_LENGTH, MAX_ARTIST_LENGTH, VELO_TIME_ZONE } = require('./veloConstants');
const { DAY_IN_MILLISECONDS } = require('./timeConstants');
const { normalizeVinylId } = require('./validation');
const {
    VeloValidationError,
    VeloTrackNotFoundError,
    VeloDuplicateDateError,
    getDateKeyInTimeZone,
    normalizeReleaseDate
} = require('./veloService');

// Con menos días seguidos programados a partir de mañana, el panel avisa.
const MIN_COVERED_DAYS = 7;
const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
// Fecha libre donde aparcar una pista mientras se intercambian dos: `releaseDate` es única.
const PARKING_DATE = new Date(Date.UTC(1900, 0, 1));

class VeloDateOccupiedError extends VeloDuplicateDateError {
    constructor(track) {
        super(`Ese día ya suena «${track.title}», de ${track.artist}`);
        this.name = 'VeloDateOccupiedError';
        this.track = track;
    }
}

class VeloTrackHeardError extends Error {
    constructor() {
        super('Esa pista ya tiene reflexiones y no se puede mover, cambiar ni quitar');
        this.name = 'VeloTrackHeardError';
    }
}

const buildWatchUrl = (videoId) => `https://www.youtube.com/watch?v=${videoId}`;
const toDateKey = (date) => new Date(date).toISOString().slice(0, 10);
const addDays = (date, days) => new Date(date.getTime() + days * DAY_IN_MILLISECONDS);
const isHeard = (track) => (track.reflections || []).length > 0;

const toTrackContent = (vinyl) => ({
    title: vinyl.title.slice(0, MAX_TITLE_LENGTH),
    artist: vinyl.artist.slice(0, MAX_ARTIST_LENGTH),
    coverUrl: vinyl.coverUrl || null
});

/**
 * Calendario de El Velo: qué suena cada día de un mes y los cambios sobre un día concreto.
 * Solo se cambian hoy y los días futuros, y nunca una pista que ya tenga reflexiones.
 */
const createVeloCalendarService = ({
    veloRepository,
    vinylRepository,
    now = () => new Date(),
    timeZone = VELO_TIME_ZONE
}) => {
    if (!veloRepository || !vinylRepository) {
        throw new Error('createVeloCalendarService necesita veloRepository y vinylRepository');
    }

    const getToday = () => normalizeReleaseDate(getDateKeyInTimeZone(now(), timeZone), timeZone);

    const parseEditableDate = (dateKey, today) => {
        if (typeof dateKey !== 'string' || !DATE_KEY_PATTERN.test(dateKey)) {
            throw new VeloValidationError('La fecha no es válida');
        }
        const date = normalizeReleaseDate(dateKey, timeZone);
        if (date.getTime() < today.getTime()) {
            throw new VeloValidationError('Los días pasados no se pueden cambiar');
        }
        return date;
    };

    /** Días programados a partir de mañana y si hace falta seguir programando. */
    const getCoverage = async (today = getToday()) => {
        const keys = new Set((await veloRepository.findReleaseDatesFrom(today)).map(toDateKey));
        let consecutiveDays = 0;
        while (keys.has(toDateKey(addDays(today, consecutiveDays + 1)))) {
            consecutiveDays += 1;
        }
        const todayCovered = keys.delete(toDateKey(today));

        return {
            todayCovered,
            futureDays: keys.size,
            consecutiveDays,
            // Primer día sin pista: es donde conviene seguir programando.
            firstEmptyDate: toDateKey(addDays(today, consecutiveDays + 1)),
            minimumDays: MIN_COVERED_DAYS,
            isLow: consecutiveDays < MIN_COVERED_DAYS
        };
    };

    const getMonth = async ({ month } = {}) => {
        const today = getToday();
        const monthKey = month === undefined || month === '' ? toDateKey(today).slice(0, 7) : month;
        const match = typeof monthKey === 'string' ? MONTH_PATTERN.exec(monthKey) : null;
        if (!match) {
            throw new VeloValidationError('El mes tiene que ir como AAAA-MM');
        }

        const from = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
        const to = new Date(Date.UTC(Number(match[1]), Number(match[2]), 1));
        const [tracks, coverage] = await Promise.all([
            veloRepository.findBetween(from, to),
            getCoverage(today)
        ]);
        const tracksByDate = new Map(tracks.map((track) => [toDateKey(track.releaseDate), track]));
        const todayKey = toDateKey(today);
        const days = [];

        for (let date = from; date < to; date = addDays(date, 1)) {
            const key = toDateKey(date);
            const status = key === todayKey ? 'today' : key < todayKey ? 'past' : 'future';
            const track = tracksByDate.get(key);
            days.push({ date: key, status, track: track ? { ...track, status } : null });
        }

        return { month: monthKey, today: todayKey, days, coverage };
    };

    const findVinyl = async (vinylId) => {
        const id = await normalizeVinylId(vinylId, null, VeloValidationError);
        const vinyl = id && await vinylRepository.findById(id);
        if (!vinyl) {
            throw new VeloValidationError('El disco no existe en El Archivo');
        }
        if (!vinyl.youtubeVideoId) {
            throw new VeloValidationError(`«${vinyl.title}» no tiene vídeo: añádelo en El Archivo antes de programarlo`);
        }
        return vinyl;
    };

    const createTrack = async (data) => {
        try {
            return await veloRepository.create(data);
        } catch (error) {
            if (error && error.code === 11000) {
                throw new VeloDuplicateDateError();
            }
            throw error;
        }
    };

    /** Programa un disco. Si el día está ocupado hace falta `replace`, y la pista anterior se quita. */
    const assignVinyl = async ({ date, vinylId, replace = false } = {}) => {
        const releaseDate = parseEditableDate(date, getToday());
        const vinyl = await findVinyl(vinylId);
        const occupant = await veloRepository.findByReleaseDate(releaseDate);

        if (occupant) {
            if (isHeard(occupant)) {
                throw new VeloTrackHeardError();
            }
            if (replace !== true) {
                throw new VeloDateOccupiedError(occupant);
            }
            // Se borra y se crea en lugar de editarla: el identificador distingue qué canción se
            // escuchó, y una reflexión escrita para la anterior no debe caer en la nueva.
            if (!await veloRepository.deleteIfUnheard(occupant._id)) {
                throw new VeloTrackHeardError();
            }
        }

        try {
            await createTrack({
                releaseDate,
                audioUrl: buildWatchUrl(vinyl.youtubeVideoId),
                ...toTrackContent(vinyl),
                vinylId: String(vinyl._id)
            });
        } catch (error) {
            if (occupant) {
                await veloRepository.create({ ...occupant, vinylId: occupant.vinylId && occupant.vinylId._id }).catch(() => {});
            }
            throw error;
        }
        return veloRepository.findByReleaseDate(releaseDate);
    };

    const findTrackAt = async (releaseDate) => {
        const track = await veloRepository.findByReleaseDate(releaseDate);
        if (!track) {
            throw new VeloTrackNotFoundError('Ese día no tiene ninguna pista');
        }
        if (isHeard(track)) {
            throw new VeloTrackHeardError();
        }
        return track;
    };

    const setDate = async (track, releaseDate) => {
        if (!await veloRepository.updateIfUnheard(track._id, { releaseDate })) {
            throw new VeloTrackHeardError();
        }
    };

    const swapDates = async (first, second) => {
        await setDate(first, PARKING_DATE);
        try {
            await setDate(second, first.releaseDate);
            await setDate(first, second.releaseDate);
        } catch (error) {
            // Deshace en orden inverso para no chocar con la fecha única.
            await veloRepository.updateById(second._id, { releaseDate: second.releaseDate }).catch(() => {});
            await veloRepository.updateById(first._id, { releaseDate: first.releaseDate }).catch(() => {});
            throw error;
        }
    };

    /** Mueve una pista. Si el destino está ocupado hace falta `swap`, y las dos se intercambian. */
    const moveTrack = async ({ from, to, swap = false } = {}) => {
        const today = getToday();
        const fromDate = parseEditableDate(from, today);
        const toDate = parseEditableDate(to, today);
        if (fromDate.getTime() === toDate.getTime()) {
            throw new VeloValidationError('Elige un día distinto');
        }

        const track = await findTrackAt(fromDate);
        const occupant = await veloRepository.findByReleaseDate(toDate);
        if (!occupant) {
            try {
                await setDate(track, toDate);
            } catch (error) {
                throw error && error.code === 11000 ? new VeloDuplicateDateError() : error;
            }
        } else {
            if (isHeard(occupant)) {
                throw new VeloTrackHeardError();
            }
            if (swap !== true) {
                throw new VeloDateOccupiedError(occupant);
            }
            await swapDates(track, occupant);
        }
        return veloRepository.findByReleaseDate(toDate);
    };

    const removeTrack = async ({ date } = {}) => {
        const track = await findTrackAt(parseEditableDate(date, getToday()));
        if (!await veloRepository.deleteIfUnheard(track._id)) {
            throw new VeloTrackHeardError();
        }
        return track;
    };

    /**
     * Lleva la corrección de un disco a sus pistas de hoy en adelante, que guardan una copia de los
     * datos. Las pasadas no cambian. Sin vídeo nuevo, conservan el audio que tenían.
     */
    const syncVinyl = async (vinyl) => veloRepository.updateByVinylIdFrom(vinyl._id, getToday(), {
        ...toTrackContent(vinyl),
        ...(vinyl.youtubeVideoId ? { audioUrl: buildWatchUrl(vinyl.youtubeVideoId) } : {})
    });

    return { getMonth, getCoverage, assignVinyl, moveTrack, removeTrack, syncVinyl };
};

module.exports = {
    createVeloCalendarService,
    VeloDateOccupiedError,
    VeloTrackHeardError,
    MIN_COVERED_DAYS
};
