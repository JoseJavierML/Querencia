/**
 * Migración de El Archivo a iTunes / Apple Music.
 *
 * Recorre los discos guardados cuya ficha procede de Last.fm y la rehace con
 * el catálogo de iTunes, buscando por artista y título:
 *   - Con coincidencia exacta (canción o álbum) se actualizan género, año,
 *     duración, portada en alta resolución, álbum y enlace a Apple Music.
 *   - Sin coincidencia exacta se conservan todos los datos y solo se cambia
 *     el enlace por una búsqueda del disco en Apple Music.
 * Título, artista, clave de catálogo y vídeo de YouTube no se tocan.
 *
 * Es idempotente: un disco que ya tiene identificador de iTunes se salta, y
 * repetir la migración sobre uno sin coincidencia deja el mismo resultado.
 *
 * Desde la carpeta backend:
 *   npm run migrar:itunes              (aplica los cambios)
 *   npm run migrar:itunes -- --dry-run (solo muestra lo que haría)
 *
 * Requiere MONGO_URI en backend/.env. iTunes no necesita clave.
 */

const path = require('path');

const ITUNES_PREFIX = 'itunes:';
const APPLE_MUSIC_SEARCH_URL = 'https://music.apple.com/es/search';

// iTunes limita el número de consultas por minuto: se espacian las peticiones.
const REQUEST_INTERVAL_MS = 3500;
const RETRY_AFTER_MS = 60000;

const isMigrated = (vinyl) => {
    const mbid = vinyl && vinyl.lastFmInfo ? vinyl.lastFmInfo.mbid : null;
    return typeof mbid === 'string' && mbid.startsWith(ITUNES_PREFIX);
};

const buildAppleMusicSearchUrl = (vinyl) => {
    const url = new URL(APPLE_MUSIC_SEARCH_URL);
    url.searchParams.set('term', `${vinyl.artist} ${vinyl.title}`.trim());
    return url.toString();
};

// Decide qué cambia en un disco. Devuelve null si ya estaba migrado.
const planVinylMigration = async (vinyl, { itunes, now = () => new Date() }) => {
    if (isMigrated(vinyl)) {
        return null;
    }

    const previous = vinyl.lastFmInfo || {};
    const exact = await itunes.findExactMatch({ artist: vinyl.artist, title: vinyl.title });

    if (!exact) {
        return {
            matched: false,
            update: {
                lastFmInfo: {
                    ...previous,
                    mbid: null,
                    url: buildAppleMusicSearchUrl(vinyl),
                    fetchedAt: now()
                }
            }
        };
    }

    const info = exact.lastFmInfo;
    return {
        matched: true,
        update: {
            genre: exact.genre,
            album: exact.album || vinyl.album || null,
            coverUrl: exact.coverUrl || vinyl.coverUrl || null,
            lastFmInfo: {
                ...info,
                duration: info.duration || previous.duration || null,
                published: info.published || previous.published || null
            }
        }
    };
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Espacia las peticiones y reintenta una vez si iTunes corta por exceso de consultas.
const createPacedRequest = (requestJson) => {
    let last = 0;
    const paced = async (...args) => {
        const elapsed = Date.now() - last;
        if (elapsed < REQUEST_INTERVAL_MS) {
            await wait(REQUEST_INTERVAL_MS - elapsed);
        }
        last = Date.now();
        return requestJson(...args);
    };
    return async (...args) => {
        try {
            return await paced(...args);
        } catch (error) {
            await wait(RETRY_AFTER_MS);
            return paced(...args);
        }
    };
};

const run = async ({ dryRun }) => {
    require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
    const mongoose = require('mongoose');
    const { Vinyl } = require('../vinylModel');
    const { createHttpJsonClient } = require('../httpJsonClient');
    const { createItunesClient } = require('../itunesClient');

    const mongoUri = (process.env.MONGO_URI || '').trim();
    if (!mongoUri) {
        throw new Error('MONGO_URI no está definido. Añádelo a backend/.env antes de migrar.');
    }

    const { requestJson } = createHttpJsonClient({ fetchImpl: fetch, timeoutMs: 15000 });
    const itunes = createItunesClient({
        requestJson: createPacedRequest(requestJson),
        now: () => new Date(),
        country: process.env.ARCHIVO_ITUNES_COUNTRY || undefined
    });

    await mongoose.connect(mongoUri);
    const summary = { migrated: [], unmatched: [], skipped: 0, failed: [] };

    try {
        const vinyls = await Vinyl.find({}).sort({ artist: 1, title: 1 }).lean();
        for (const vinyl of vinyls) {
            const label = `${vinyl.artist} — ${vinyl.title}`;
            let plan;
            try {
                plan = await planVinylMigration(vinyl, { itunes });
            } catch (error) {
                summary.failed.push(`${label} (${error.message})`);
                continue;
            }

            if (!plan) {
                summary.skipped += 1;
                continue;
            }

            if (!dryRun) {
                await Vinyl.updateOne({ _id: vinyl._id }, { $set: { ...plan.update, updatedAt: new Date() } });
            }

            if (plan.matched) {
                const info = plan.update.lastFmInfo;
                summary.migrated.push(`${label} · ${plan.update.genre} · ${info.published || 's/f'}`);
            } else {
                summary.unmatched.push(label);
            }
        }
    } finally {
        await mongoose.connection.close();
    }

    const prefix = dryRun ? '[simulación] ' : '';
    console.log(`${prefix}Migrados con coincidencia exacta: ${summary.migrated.length}`);
    summary.migrated.forEach((line) => console.log(`  ✓ ${line}`));
    console.log(`${prefix}Sin coincidencia exacta (datos conservados, enlace a Apple Music): ${summary.unmatched.length}`);
    summary.unmatched.forEach((line) => console.log(`  · ${line}`));
    console.log(`${prefix}Ya estaban en iTunes: ${summary.skipped}`);
    if (summary.failed.length > 0) {
        console.log(`${prefix}No se pudieron consultar (se pueden reintentar): ${summary.failed.length}`);
        summary.failed.forEach((line) => console.log(`  ✗ ${line}`));
        process.exitCode = 1;
    }
};

if (require.main === module) {
    run({ dryRun: process.argv.includes('--dry-run') }).catch((error) => {
        console.error(`La migración se detuvo: ${error.message}`);
        process.exitCode = 1;
    });
}

module.exports = {
    planVinylMigration,
    buildAppleMusicSearchUrl
};
