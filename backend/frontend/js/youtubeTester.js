import { loadYouTubeApi } from './youtubeApi.js';

const ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = ['youtube.com', 'youtube-nocookie.com'];
const START_TIMEOUT_MS = 15000;
const PLAYING = 1;

// YouTube da el mismo código a un vídeo bloqueado y a uno que ya no está disponible.
const NOT_EMBEDDABLE = 'No se puede reproducir fuera de YouTube: está bloqueado, es privado o ya no existe.';
const PLAYER_ERRORS = {
    2: 'YouTube no reconoce ese identificador.',
    5: 'El reproductor no puede abrir este vídeo.',
    100: 'El vídeo no existe, se ha borrado o es privado.',
    101: NOT_EMBEDDABLE,
    150: NOT_EMBEDDABLE
};

/** Identificador de un enlace de YouTube, o del propio identificador; cadena vacía si no lo es. */
export const parseYouTubeId = (value) => {
    const text = String(value || '').trim();
    if (ID_PATTERN.test(text)) {
        return text;
    }

    let url;
    try {
        url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    } catch (error) {
        return '';
    }
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    const [first, second] = url.pathname.split('/').filter(Boolean);
    let id = '';
    if (host === 'youtu.be') {
        id = first;
    } else if (YOUTUBE_HOSTS.includes(host)) {
        id = first === 'watch' ? url.searchParams.get('v') : ['embed', 'shorts', 'live'].includes(first) && second;
    }
    return ID_PATTERN.test(id || '') ? id : '';
};

export const normalizeText = (value) => String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Si el título del vídeo contiene al menos la mitad de las palabras del título del disco. */
export const titleMatches = (videoTitle, discTitle) => {
    const mainTitle = normalizeText(String(discTitle || '').replace(/[([].*$/, '')) || normalizeText(discTitle);
    const words = mainTitle.split(' ').filter((word) => word.length > 2);
    const wanted = words.length > 0 ? words : mainTitle.split(' ').filter(Boolean);
    const found = new Set(normalizeText(videoTitle).split(' '));
    return wanted.filter((word) => found.has(word)).length * 2 >= wanted.length;
};

/**
 * Prueba un vídeo en un reproductor incrustado, igual que lo cargará Querencia. `getResult()`
 * devuelve `{ videoId, state }`, con `state` `idle`, `loading`, `ready`, `ok`, `warning` o `error`.
 */
export const createYouTubeTester = ({ frame, status, getDiscTitle = () => '', loadApi = loadYouTubeApi }) => {
    let player = null;
    let attempt = 0;
    let timer = null;
    let result = { videoId: '', state: 'idle' };

    const report = (state, message) => {
        result = { ...result, state };
        status.textContent = message;
        status.className = `tester-status is-${state}`;
    };

    const reset = () => {
        attempt += 1;
        window.clearTimeout(timer);
        if (player && typeof player.destroy === 'function') {
            player.destroy();
        }
        player = null;
        frame.replaceChildren();
        frame.hidden = true;
        result = { videoId: '', state: 'idle' };
        report('idle', '');
    };

    const test = async (value) => {
        reset();
        const current = attempt;
        const isCurrent = () => current === attempt;
        const videoId = parseYouTubeId(value);
        result = { videoId, state: 'idle' };
        if (!videoId) {
            report('error', 'Eso no es un enlace ni un identificador de YouTube.');
            return;
        }

        report('loading', 'Cargando el vídeo…');
        let YT;
        try {
            YT = await loadApi();
        } catch (error) {
            if (isCurrent()) report('idle', 'No se ha podido cargar el reproductor de YouTube. Comprueba la conexión.');
            return;
        }
        if (!isCurrent()) {
            return;
        }

        const host = document.createElement('div');
        frame.replaceChildren(host);
        frame.hidden = false;
        timer = window.setTimeout(() => {
            if (isCurrent()) report('ready', 'El vídeo no ha empezado solo. Pulsa reproducir para comprobarlo.');
        }, START_TIMEOUT_MS);
        player = new YT.Player(host, {
            videoId,
            width: '100%',
            height: '100%',
            playerVars: { autoplay: 1, playsinline: 1, rel: 0, origin: window.location.origin },
            events: {
                onReady: () => {
                    if (isCurrent() && result.state === 'loading') {
                        report('ready', 'Vídeo cargado. Si no empieza solo, pulsa reproducir.');
                    }
                },
                onStateChange: ({ data, target }) => {
                    if (!isCurrent() || data !== PLAYING) return;
                    window.clearTimeout(timer);
                    const { title = '' } = (target.getVideoData && target.getVideoData()) || {};
                    const discTitle = getDiscTitle();
                    if (title && discTitle && !titleMatches(title, discTitle)) {
                        report('warning', `Se reproduce, pero en YouTube se titula «${title}». Comprueba que es este disco.`);
                    } else {
                        report('ok', title ? `Se reproduce bien. En YouTube se titula «${title}».` : 'Se reproduce bien.');
                    }
                },
                onError: ({ data }) => {
                    if (!isCurrent()) return;
                    window.clearTimeout(timer);
                    report('error', PLAYER_ERRORS[data] || `YouTube ha devuelto el error ${data}.`);
                }
            }
        });
    };

    return { test, reset, getResult: () => ({ ...result }) };
};
