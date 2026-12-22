// Comprueba que los vídeos y las portadas de los discos siguen disponibles. Solo lee y no necesita
// claves ni paquetes: la revisión semanal lo ejecuta sin instalar dependencias.
const { isValidYouTubeVideoId, normalizeForComparison } = require('./archivoUtils');

const OEMBED_URL = 'https://www.youtube.com/oembed';
const REQUEST_TIMEOUT_MS = 8000;
const CONCURRENCY = 6;
const RETRY_DELAY_MS = 1000;
const MAX_VIDEO_TITLE_LENGTH = 200;

// `fallo`: el oyente se lo encuentra roto. `aviso`: conviene mirarlo. `sin_comprobar`: el servicio
// no ha respondido, así que no se sabe.
const LEVELS = Object.freeze({ FAILURE: 'fallo', WARNING: 'aviso', UNCHECKED: 'sin_comprobar' });
const LEVEL_ORDER = [LEVELS.FAILURE, LEVELS.WARNING, LEVELS.UNCHECKED];

const REASONS = Object.freeze({
    video_no_existe: 'El vídeo no existe o se ha borrado',
    video_privado: 'El vídeo es privado',
    video_no_incrustable: 'El vídeo no se puede reproducir fuera de YouTube',
    video_no_valido: 'El identificador del vídeo no es válido',
    video_otro_titulo: 'El vídeo tiene otro título',
    video_sin_respuesta: 'YouTube no ha respondido',
    portada_no_disponible: 'La portada no está disponible',
    portada_no_es_imagen: 'La portada no es una imagen',
    portada_no_valida: 'La dirección de la portada no es válida',
    portada_sin_respuesta: 'El servidor de la portada no ha respondido'
});

// YouTube responde 400, y no 404, cuando el identificador tiene buena forma pero no existe.
const VIDEO_REASONS = {
    400: 'video_no_existe',
    401: 'video_no_incrustable',
    403: 'video_privado',
    404: 'video_no_existe'
};
// Algunos servidores no admiten HEAD: se repite con GET, sin descargar la imagen.
const HEAD_NOT_SUPPORTED = [403, 405, 501];

const issue = (link, level, reason, detail = null) => ({ link, level, reason, detail });

/** Si el título del vídeo contiene al menos la mitad de las palabras del título del disco. */
const titleMatches = (videoTitle, discTitle) => {
    const mainTitle = normalizeForComparison(String(discTitle || '').replace(/[([].*$/, ''))
        || normalizeForComparison(discTitle);
    const words = mainTitle.split(' ').filter((word) => word.length > 2);
    const wanted = words.length > 0 ? words : mainTitle.split(' ').filter(Boolean);
    const found = new Set(normalizeForComparison(videoTitle).split(' '));
    return wanted.filter((word) => found.has(word)).length * 2 >= wanted.length;
};

// La petición sale del servidor: una portada no puede apuntar a la red interna.
const isPublicImageUrl = (value) => {
    let url;
    try {
        url = new URL(value);
    } catch (error) {
        return false;
    }
    const host = url.hostname.toLowerCase();
    return ['http:', 'https:'].includes(url.protocol)
        && host.includes('.')
        && !/^[\d.]+$/.test(host)
        && !host.startsWith('[')
        && !/\.(internal|local|localhost)$/.test(host);
};

/**
 * `checkAll(discos)` revisa todos los enlaces, unos pocos a la vez, y devuelve el informe. Al
 * agotarse `budgetMs`, lo que quede se anota sin comprobar en lugar de seguir esperando.
 */
const createLinkChecker = ({
    fetch = globalThis.fetch,
    now = Date.now,
    wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }),
    concurrency = CONCURRENCY,
    timeoutMs = REQUEST_TIMEOUT_MS
} = {}) => {
    // Un corte, un 429 o un 5xx se reintentan una vez. Devuelve `null` si no hay respuesta.
    const request = async (url, options, deadline) => {
        for (let attempt = 1; ; attempt += 1) {
            const remaining = deadline - now();
            if (remaining <= 0) {
                return null;
            }
            let response = null;
            try {
                response = await fetch(url, {
                    ...options,
                    signal: AbortSignal.timeout(Math.max(1, Math.min(timeoutMs, remaining)))
                });
            } catch (error) {
                // Sin conexión o fuera de plazo: se trata como falta de respuesta.
            }
            if ((response && response.status !== 429 && response.status < 500) || attempt === 2) {
                return response;
            }
            await wait(RETRY_DELAY_MS);
        }
    };

    const checkVideo = async (vinyl, deadline) => {
        if (!isValidYouTubeVideoId(vinyl.youtubeVideoId)) {
            return issue('video', LEVELS.FAILURE, 'video_no_valido');
        }

        const url = new URL(OEMBED_URL);
        url.searchParams.set('format', 'json');
        url.searchParams.set('url', `https://www.youtube.com/watch?v=${vinyl.youtubeVideoId}`);
        const response = await request(url.toString(), { headers: { Accept: 'application/json' } }, deadline);
        if (!response) {
            return issue('video', LEVELS.UNCHECKED, 'video_sin_respuesta');
        }
        if (VIDEO_REASONS[response.status]) {
            return issue('video', LEVELS.FAILURE, VIDEO_REASONS[response.status]);
        }

        const data = response.ok ? await response.json().catch(() => null) : null;
        if (!data || typeof data !== 'object') {
            return issue('video', LEVELS.UNCHECKED, 'video_sin_respuesta', `Estado ${response.status}`);
        }
        const title = typeof data.title === 'string' ? data.title.trim().slice(0, MAX_VIDEO_TITLE_LENGTH) : '';
        return title && !titleMatches(title, vinyl.title)
            ? issue('video', LEVELS.WARNING, 'video_otro_titulo', title)
            : null;
    };

    const checkCover = async (vinyl, deadline) => {
        if (!isPublicImageUrl(vinyl.coverUrl)) {
            return issue('portada', LEVELS.FAILURE, 'portada_no_valida');
        }

        let response = await request(vinyl.coverUrl, { method: 'HEAD' }, deadline);
        if (response && HEAD_NOT_SUPPORTED.includes(response.status)) {
            response = await request(vinyl.coverUrl, { method: 'GET' }, deadline);
            if (response && response.body && typeof response.body.cancel === 'function') {
                await response.body.cancel().catch(() => {});
            }
        }
        if (!response || response.status === 429) {
            return issue('portada', LEVELS.UNCHECKED, 'portada_sin_respuesta');
        }
        if (!response.ok) {
            return issue('portada', LEVELS.FAILURE, 'portada_no_disponible', `Estado ${response.status}`);
        }
        const type = response.headers.get('content-type');
        return type && !type.toLowerCase().startsWith('image/')
            ? issue('portada', LEVELS.FAILURE, 'portada_no_es_imagen', type.slice(0, 80))
            : null;
    };

    const checkAll = async (vinyls, { budgetMs = Infinity } = {}) => {
        const startedAt = now();
        const deadline = startedAt + budgetMs;
        const videos = vinyls.filter(({ youtubeVideoId }) => youtubeVideoId);
        const covers = vinyls.filter(({ coverUrl }) => coverUrl);
        const pending = [
            ...videos.map((vinyl) => ({ vinyl, check: checkVideo })),
            ...covers.map((vinyl) => ({ vinyl, check: checkCover }))
        ];
        const issues = [];

        const work = async () => {
            while (pending.length > 0) {
                const { vinyl, check } = pending.shift();
                const found = await check(vinyl, deadline);
                if (found) {
                    issues.push({
                        vinylId: vinyl._id ? String(vinyl._id) : null,
                        title: vinyl.title,
                        artist: vinyl.artist,
                        ...found
                    });
                }
            }
        };
        await Promise.all(Array.from({ length: concurrency }, work));

        const count = (level) => issues.filter((found) => found.level === level).length;
        return {
            startedAt: new Date(startedAt),
            finishedAt: new Date(now()),
            total: vinyls.length,
            videos: videos.length,
            covers: covers.length,
            failures: count(LEVELS.FAILURE),
            warnings: count(LEVELS.WARNING),
            unchecked: count(LEVELS.UNCHECKED),
            issues: issues.sort((left, right) => (
                LEVEL_ORDER.indexOf(left.level) - LEVEL_ORDER.indexOf(right.level)
                || `${left.artist} ${left.title}`.localeCompare(`${right.artist} ${right.title}`, 'es')
            ))
        };
    };

    return { checkAll };
};

module.exports = { createLinkChecker, titleMatches, LEVELS, REASONS };
