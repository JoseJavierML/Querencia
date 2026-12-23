// Datos de la galería de El Archivo: normalización, filtros y portadas.
// Todo es puro para poder probarlo sin navegador.

const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
const LASTFM_COVER_PATTERN = /^(https:\/\/lastfm(?:-img)?\.freetls\.fastly\.net\/i\/u\/)(?:[^/]+\/)?([0-9a-f]{32})(?:\.[a-z0-9]+)?$/i;

export const ALL_GENRES = '';
export const UNCLASSIFIED = 'Sin clasificar';
export const UNPLACED = 'sin-ubicar';
export const WITHOUT_YEAR = 'sin-fecha';

const collator = new Intl.Collator('es', { sensitivity: 'base' });

export const getVideoId = (vinyl) => {
    if (!vinyl || typeof vinyl.youtubeVideoId !== 'string') return '';
    const videoId = vinyl.youtubeVideoId.trim();
    return YOUTUBE_ID_PATTERN.test(videoId) ? videoId : '';
};

export const isPlayable = (vinyl) => Boolean(vinyl && vinyl.playable && getVideoId(vinyl));

// Last.fm sirve la misma portada en varios tamaños y formatos según la URL.
// El PNG de 300 px pesa unas seis veces más que el JPEG equivalente, así que
// la galería pide JPEG y ofrece la versión de 500 px a pantallas densas.
const ITUNES_COVER_PATTERN = /^(https:\/\/[a-z0-9-]+\.mzstatic\.com\/image\/thumb\/.+)\/\d+x\d+bb\.(?:jpg|png)$/i;

export const coverSources = (url) => {
    if (typeof url !== 'string' || !url.trim()) return null;

    // Las portadas de iTunes admiten cualquier tamaño en el propio nombre del archivo.
    const itunes = url.trim().match(ITUNES_COVER_PATTERN);
    if (itunes) {
        const [, base] = itunes;
        const small = `${base}/300x300bb.jpg`;
        const large = `${base}/600x600bb.jpg`;
        return { src: small, srcset: `${small} 300w, ${large} 600w` };
    }

    const match = url.trim().match(LASTFM_COVER_PATTERN);
    if (!match) {
        return { src: url.trim(), srcset: '' };
    }

    const [, base, hash] = match;
    const small = `${base}300x300/${hash}.jpg`;
    const large = `${base}500x500/${hash}.jpg`;
    return { src: small, srcset: `${small} 300w, ${large} 500w` };
};

const toDisc = (raw) => {
    if (!raw || !raw._id) return null;

    // El catálogo trae `year`; la respuesta del buscador trae la ficha completa,
    // con el año dentro de la fecha de publicación.
    const published = raw.lastFmInfo && typeof raw.lastFmInfo.published === 'string'
        ? raw.lastFmInfo.published.match(/\b(1[89]\d{2}|20\d{2})\b/)
        : null;
    const year = raw.year != null ? Number(raw.year) : Number(published ? published[1] : NaN);
    return {
        ...raw,
        _id: String(raw._id),
        title: raw.title || 'Disco sin título',
        artist: raw.artist || 'Artista desconocido',
        genre: raw.genre || UNCLASSIFIED,
        year: Number.isInteger(year) && year > 0 ? year : null
    };
};

export const compareDiscs = (left, right) => (
    collator.compare(left.artist, right.artist) || collator.compare(left.title, right.title)
);

export const normalizeCatalog = (payload) => {
    const list = Array.isArray(payload && payload.discos) ? payload.discos : [];
    const seen = new Set();
    const discs = [];

    list.forEach((raw) => {
        const disc = toDisc(raw);
        if (!disc || seen.has(disc._id)) return;
        seen.add(disc._id);
        discs.push(disc);
    });

    return discs.sort(compareDiscs);
};

export const buildGenreFilters = (discs) => {
    const totals = new Map();
    discs.forEach((disc) => {
        totals.set(disc.genre, (totals.get(disc.genre) || 0) + 1);
    });

    return Array.from(totals, ([label, total]) => ({ label, total }))
        .sort((left, right) => right.total - left.total || collator.compare(left.label, right.label));
};

export const decadeOf = ({ year }) => (year ? Math.floor(year / 10) * 10 : WITHOUT_YEAR);

// Añade a cada disco los territorios que trae El Mapa. Los que no conoce quedan sin ubicar.
export const applyTerritories = (discs, places) => {
    const territories = new Map(places.map((place) => [place._id, place.territorios]));
    return discs.map((disc) => ({ ...disc, territories: territories.get(disc._id) || [] }));
};

const isFrom = (disc, territory) => {
    const territories = disc.territories || [];
    return territory === UNPLACED ? territories.length === 0 : territories.includes(territory);
};

// Los tres filtros se combinan: un disco tiene que cumplir todos los que estén puestos.
export const filterCatalog = (discs, { genre = ALL_GENRES, territory = '', decade = null } = {}) => (
    discs.filter((disc) => (
        (!genre || disc.genre === genre)
        && (!territory || isFrom(disc, territory))
        && (decade === null || decadeOf(disc) === decade)
    ))
);

// Inserta o sustituye un disco (por ejemplo, el resultado del buscador)
// manteniendo el orden alfabético de la galería.
export const mergeDisc = (discs, raw) => {
    const disc = toDisc(raw);
    if (!disc) return discs.slice();

    const next = discs.filter((candidate) => candidate._id !== disc._id);
    next.push(disc);
    return next.sort(compareDiscs);
};

const plural = (count, singular, pluralForm) => `${new Intl.NumberFormat('es-ES').format(count)} ${count === 1 ? singular : pluralForm}`;

export const describeCatalog = ({ total, visible, genre, territory = '', decade = null }) => {
    if (total === 0) return 'El Archivo todavía está vacío.';
    const filters = [
        genre ? ` de ${genre}` : '',
        territory ? ` · ${territory}` : '',
        decade ? ` · ${decade}` : ''
    ].join('');
    if (!filters) return `${plural(total, 'disco', 'discos')} en El Archivo.`;
    return `${plural(visible, 'disco', 'discos')}${filters}, de ${total} en El Archivo.`;
};
