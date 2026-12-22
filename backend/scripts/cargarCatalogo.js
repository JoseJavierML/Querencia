/**
 * Ampliación del catálogo de El Archivo.
 *
 * Carga los discos de catalogoVinilos.js, que ya llevan el identificador de la
 * canción en iTunes y el del vídeo de YouTube comprobados uno a uno. Así no hace
 * falta buscarlos: iTunes se consulta por lotes y YouTube no se consulta, de modo
 * que la carga no agota la cuota de búsqueda ni el límite de peticiones.
 *
 * Solo inserta los discos que faltan. No modifica ni borra ninguno de los que ya
 * están guardados, por lo que se puede repetir sin duplicar nada.
 *
 * Desde la carpeta backend:
 *   node scripts/cargarCatalogo.js             (simulación: solo muestra lo que haría)
 *   node scripts/cargarCatalogo.js --aplicar   (guarda los discos que faltan)
 *
 * `npm run seed:vinilos` también la aplica al terminar el poblado inicial.
 * Requiere MONGO_URI en backend/.env. iTunes no necesita clave.
 */

const path = require('path');

const { ITUNES_LOOKUP_URL, DEFAULT_ITUNES_COUNTRY } = require('../archivoConstants');
const { asArray, buildCatalogKey, isValidYouTubeVideoId } = require('../archivoUtils');
const { createItunesClient, isSameTitle } = require('../itunesClient');
const { CATALOGO_VINILOS } = require('./catalogoVinilos');

// iTunes admite hasta 200 identificadores por consulta.
const LOOKUP_BATCH_SIZE = 100;
const DUPLICATE_KEY_CODE = 11000;

const describe = (disco) => `${disco.artist} — ${disco.title}`;

const songId = (vinyl) => {
    const mbid = vinyl && vinyl.lastFmInfo ? vinyl.lastFmInfo.mbid : null;
    const match = typeof mbid === 'string' ? mbid.match(/^itunes:song:(\d+)$/) : null;
    return match ? Number(match[1]) : null;
};

// Separa los discos que faltan de los que ya están. Un disco cuenta como guardado
// si coincide su clave de catálogo, su canción de iTunes o su artista y título
// sin los añadidos finales: «Volando Voy (Rumba)» es la misma que «Volando voy».
const splitCatalog = (entries, stored) => {
    const keys = new Set(stored.map((vinyl) => vinyl.catalogKey));
    const ids = new Set(stored.map(songId).filter(Boolean));
    const isStored = (entry) => {
        const artistKey = buildCatalogKey(entry.artist, 'x');
        return keys.has(buildCatalogKey(entry.artist, entry.title)) ||
            ids.has(entry.itunesId) ||
            stored.some((vinyl) => (
                buildCatalogKey(vinyl.artist, 'x') === artistKey && isSameTitle(vinyl.title, entry.title)
            ));
    };

    return {
        missing: entries.filter((entry) => !isStored(entry)),
        existing: entries.filter(isStored)
    };
};

const fetchSongs = async (ids, { requestJson, country }) => {
    const songs = new Map();
    for (let start = 0; start < ids.length; start += LOOKUP_BATCH_SIZE) {
        const url = new URL(ITUNES_LOOKUP_URL);
        url.searchParams.set('id', ids.slice(start, start + LOOKUP_BATCH_SIZE).join(','));
        url.searchParams.set('country', country);
        const data = await requestJson(url.toString(), { Accept: 'application/json' }, 'iTunes');
        asArray(data && data.results).forEach((song) => songs.set(Number(song.trackId), song));
    }
    return songs;
};

// La ficha sale de iTunes; el artista y el título, del catálogo revisado, para que
// la clave no dependa de los añadidos de cada edición.
const buildVinyl = (entry, song, normalizeSong) => {
    const metadata = normalizeSong(song);
    if (!metadata) {
        throw new Error('iTunes ya no ofrece esta canción');
    }
    if (!isSameTitle(metadata.title, entry.title)) {
        throw new Error(`el identificador de iTunes corresponde a otra canción («${metadata.title}»)`);
    }
    if (!isValidYouTubeVideoId(entry.youtubeVideoId)) {
        throw new Error('el identificador de YouTube no es válido');
    }
    return {
        ...metadata,
        artist: entry.artist,
        title: entry.title,
        catalogKey: buildCatalogKey(entry.artist, entry.title),
        youtubeVideoId: entry.youtubeVideoId
    };
};

const cargarCatalogo = async ({
    vinylRepository,
    requestJson,
    entries = CATALOGO_VINILOS,
    country = DEFAULT_ITUNES_COUNTRY,
    aplicar = false,
    now = () => new Date()
}) => {
    const { missing, existing } = splitCatalog(entries, await vinylRepository.findAll());
    const summary = { nuevos: [], existentes: existing.map(describe), fallidos: [] };
    if (missing.length === 0) {
        return summary;
    }

    const { normalizeSong } = createItunesClient({ requestJson, now, country });
    const songs = await fetchSongs(missing.map((entry) => entry.itunesId), { requestJson, country });

    for (const entry of missing) {
        try {
            const vinyl = buildVinyl(entry, songs.get(entry.itunesId), normalizeSong);
            if (aplicar) {
                // create inserta siempre un documento nuevo: nunca sobrescribe uno guardado.
                await vinylRepository.create(vinyl);
            }
            summary.nuevos.push(vinyl);
        } catch (error) {
            if (error && error.code === DUPLICATE_KEY_CODE) {
                summary.existentes.push(describe(entry));
            } else {
                summary.fallidos.push({ disco: describe(entry), motivo: error.message });
            }
        }
    }

    return summary;
};

const mostrarResumen = ({ nuevos, existentes, fallidos }, { aplicar, prefijo = '[catálogo]' }) => {
    nuevos.forEach((vinyl) => {
        const { published } = vinyl.lastFmInfo;
        console.log(`${prefijo}   + ${describe(vinyl)} · ${vinyl.genre} · ${published || 's/f'}`);
    });
    fallidos.forEach(({ disco, motivo }) => console.warn(`${prefijo}   ✗ ${disco}: ${motivo}`));
    console.log(
        `${prefijo} ${aplicar ? 'Insertados' : 'Simulación, se insertarían'}: ${nuevos.length} | ` +
        `ya estaban: ${existentes.length} | fallidos: ${fallidos.length}`
    );
};

const run = async ({ aplicar }) => {
    require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
    const mongoose = require('mongoose');
    const { VinylRepository } = require('../vinylModel');
    const { createHttpJsonClient } = require('../httpJsonClient');

    const mongoUri = (process.env.MONGO_URI || '').trim();
    if (!mongoUri) {
        throw new Error('MONGO_URI no está definido. Añádelo a backend/.env antes de cargar el catálogo.');
    }

    const { requestJson } = createHttpJsonClient({ fetchImpl: fetch, timeoutMs: 30000 });
    await mongoose.connect(mongoUri);
    try {
        console.log(`[catálogo] Base de datos: ${mongoose.connection.name}`);
        const summary = await cargarCatalogo({
            vinylRepository: VinylRepository,
            requestJson,
            country: process.env.ARCHIVO_ITUNES_COUNTRY || undefined,
            aplicar
        });
        mostrarResumen(summary, { aplicar });
        if (!aplicar && summary.nuevos.length > 0) {
            console.log('[catálogo] No se ha guardado nada. Repite con --aplicar para insertarlos.');
        }
        if (summary.fallidos.length > 0) {
            process.exitCode = 1;
        }
    } finally {
        await mongoose.connection.close();
    }
};

if (require.main === module) {
    run({ aplicar: process.argv.includes('--aplicar') }).catch((error) => {
        console.error(`[catálogo] La carga se detuvo: ${error.message}`);
        process.exitCode = 1;
    });
}

module.exports = {
    cargarCatalogo,
    fetchSongs,
    mostrarResumen
};
