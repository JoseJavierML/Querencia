/**
 * Carga de contenido editorial: debates de El Muro y pistas de El Velo.
 *
 * Publica lo que hay en contenidoEditorial.js con los mismos servicios que usa la
 * aplicación, así que pasa por sus validaciones. Solo añade:
 *   - un debate cuyo título ya está en El Muro no se vuelve a publicar;
 *   - una fecha de El Velo que ya tiene pista se respeta;
 *   - una canción que ya sonó o ya está programada en otra fecha no se repite;
 *   - las fechas anteriores a hoy (hora de Madrid) se omiten.
 * No modifica ni borra nada, por lo que se puede repetir.
 *
 * Desde la carpeta backend:
 *   node scripts/cargarContenido.js             (simulación: solo muestra lo que haría)
 *   node scripts/cargarContenido.js --aplicar   (publica y programa lo que falta)
 *
 * Requiere MONGO_URI en backend/.env. Los debates los firma SEED_AUTHOR_EMAIL o, si no
 * está definida, la cuenta administradora. El script no crea cuentas.
 */

const path = require('path');

const { buildCatalogKey, isValidYouTubeVideoId, normalizeForComparison } = require('../archivoUtils');
const { VeloDuplicateDateError } = require('../veloService');
const { DEBATES, PISTAS } = require('./contenidoEditorial');

const describeDisc = ({ artist, title }) => `${artist} — ${title}`;
const buildAudioUrl = (videoId) => `https://www.youtube.com/watch?v=${videoId}`;
const toDateKey = (date) => new Date(date).toISOString().slice(0, 10);

const findVinyl = async ({ artist, title }, vinylRepository) => {
    const vinyl = await vinylRepository.findByCatalogKey(buildCatalogKey(artist, title));
    if (!vinyl) {
        throw new Error(`${describeDisc({ artist, title })} no está en El Archivo`);
    }
    return vinyl;
};

const cargarDebates = async ({ debates, debateRepository, debateService, vinylRepository, authorEmail, aplicar }) => {
    const summary = { nuevos: [], existentes: [], fallidos: [] };
    const titles = new Set((await debateRepository.findAll()).map(({ title }) => normalizeForComparison(title)));

    for (const debate of debates) {
        const { title, content } = debate;
        if (titles.has(normalizeForComparison(title))) {
            summary.existentes.push(title);
            continue;
        }
        try {
            const vinyl = debate.vinyl ? await findVinyl(debate.vinyl, vinylRepository) : null;
            if (aplicar) {
                await debateService.createDebate({
                    email: authorEmail,
                    title,
                    content,
                    ...(vinyl ? { coverImageUrl: vinyl.coverUrl, vinylId: String(vinyl._id) } : {})
                });
            }
            summary.nuevos.push(`${title}${debate.vinyl ? ` · ${describeDisc(debate.vinyl)}` : ''}`);
        } catch (error) {
            summary.fallidos.push({ elemento: title, motivo: error.message });
        }
    }

    return summary;
};

const cargarPistas = async ({ pistas, veloRepository, veloService, vinylRepository, today, aplicar }) => {
    const summary = { nuevos: [], existentes: [], pasadas: [], fallidos: [] };
    const stored = await veloRepository.findAll();
    const dates = new Set(stored.map(({ releaseDate }) => toDateKey(releaseDate)));
    const audios = new Set(stored.map(({ audioUrl }) => audioUrl));

    for (const pista of pistas) {
        const label = `${pista.fecha} · ${describeDisc(pista)}`;
        if (dates.has(pista.fecha)) {
            summary.existentes.push(`${label} (la fecha ya tiene pista)`);
            continue;
        }
        if (pista.fecha < today) {
            summary.pasadas.push(label);
            continue;
        }
        try {
            const vinyl = await findVinyl(pista, vinylRepository);
            if (!isValidYouTubeVideoId(vinyl.youtubeVideoId)) {
                throw new Error('su ficha no tiene un vídeo válido');
            }
            const audioUrl = buildAudioUrl(vinyl.youtubeVideoId);
            if (audios.has(audioUrl)) {
                summary.existentes.push(`${label} (la canción ya está en El Velo)`);
                continue;
            }
            if (aplicar) {
                await veloService.createTrack({
                    releaseDate: pista.fecha,
                    audioUrl,
                    title: pista.title,
                    artist: pista.artist,
                    coverUrl: vinyl.coverUrl,
                    vinylId: String(vinyl._id)
                });
            }
            summary.nuevos.push(label);
        } catch (error) {
            // Otra persona puede haber ocupado la fecha desde el panel mientras se cargaba.
            if (error instanceof VeloDuplicateDateError) {
                summary.existentes.push(`${label} (la fecha ya tiene pista)`);
            } else {
                summary.fallidos.push({ elemento: label, motivo: error.message });
            }
        }
    }

    return summary;
};

const mostrarResumen = (nombre, { nuevos, existentes, pasadas = [], fallidos }, { aplicar }) => {
    console.log(`[contenido] ${nombre}`);
    nuevos.forEach((texto) => console.log(`[contenido]   + ${texto}`));
    existentes.forEach((texto) => console.log(`[contenido]   = ${texto}`));
    pasadas.forEach((texto) => console.log(`[contenido]   - ${texto} (fecha pasada)`));
    fallidos.forEach(({ elemento, motivo }) => console.warn(`[contenido]   ✗ ${elemento}: ${motivo}`));
    console.log(
        `[contenido]   ${aplicar ? 'Añadidos' : 'Simulación, se añadirían'}: ${nuevos.length} | ` +
        `ya estaban: ${existentes.length} | fechas pasadas: ${pasadas.length} | fallidos: ${fallidos.length}`
    );
};

const findAuthor = async (User) => {
    const configured = (process.env.SEED_AUTHOR_EMAIL || '').trim();
    const author = await User.findOne(configured ? { email: configured } : { role: 'admin' }).sort({ _id: 1 }).lean();
    if (!author) {
        throw new Error('No hay una cuenta que pueda firmar los debates. Define SEED_AUTHOR_EMAIL con una que exista.');
    }
    return author.email;
};

const run = async ({ aplicar }) => {
    require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
    const mongoose = require('mongoose');
    const UserRepository = require('../userModel');
    const { DebateRepository } = require('../debateModel');
    const { VeloRepository } = require('../veloTrackModel');
    const { VinylRepository } = require('../vinylModel');
    const { createDebateService } = require('../debateService');
    const { createVeloService, getDateKeyInTimeZone } = require('../veloService');
    const { VELO_TIME_ZONE } = require('../veloConstants');

    const mongoUri = (process.env.MONGO_URI || '').trim();
    if (!mongoUri) {
        throw new Error('MONGO_URI no está definido. Añádelo a backend/.env antes de cargar el contenido.');
    }

    // En simulación no se crean índices ni colecciones: la conexión solo lee.
    await mongoose.connect(mongoUri, aplicar ? {} : { autoIndex: false, autoCreate: false });
    try {
        console.log(`[contenido] Base de datos: ${mongoose.connection.name}`);
        const authorEmail = await findAuthor(mongoose.model('User'));
        console.log(`[contenido] Firma los debates: ${authorEmail}`);

        const shared = { vinylRepository: VinylRepository, aplicar };
        const services = { userRepository: UserRepository, vinylRepository: VinylRepository };
        const muro = await cargarDebates({
            ...shared,
            debates: DEBATES,
            debateRepository: DebateRepository,
            debateService: createDebateService({ ...services, debateRepository: DebateRepository }),
            authorEmail
        });
        mostrarResumen('El Muro', muro, { aplicar });

        const velo = await cargarPistas({
            ...shared,
            pistas: PISTAS,
            veloRepository: VeloRepository,
            veloService: createVeloService({ ...services, veloRepository: VeloRepository }),
            today: getDateKeyInTimeZone(new Date(), VELO_TIME_ZONE)
        });
        mostrarResumen('El Velo', velo, { aplicar });

        if (!aplicar) {
            console.log('[contenido] No se ha guardado nada. Repite con --aplicar para publicarlo.');
        }
        if (muro.fallidos.length > 0 || velo.fallidos.length > 0) {
            process.exitCode = 1;
        }
    } finally {
        await mongoose.connection.close();
    }
};

if (require.main === module) {
    run({ aplicar: process.argv.includes('--aplicar') }).catch((error) => {
        console.error(`[contenido] La carga se detuvo: ${error.message}`);
        process.exitCode = 1;
    });
}

module.exports = {
    cargarDebates,
    cargarPistas
};
