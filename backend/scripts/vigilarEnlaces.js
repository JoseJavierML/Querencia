/**
 * Comprueba que los vídeos de YouTube y las portadas de El Archivo siguen disponibles.
 *
 * Desde la raíz del repositorio:
 *   node backend/scripts/vigilarEnlaces.js                   (catálogo del repositorio, sin base de datos)
 *   node backend/scripts/vigilarEnlaces.js --base            (discos de MONGO_URI, solo lectura)
 *   node backend/scripts/vigilarEnlaces.js --base --guardar  (además deja el informe en el panel)
 *
 * La primera forma no necesita claves ni instalar dependencias: es la que ejecuta la tarea semanal.
 * Se puede repetir las veces que haga falta: nunca modifica un disco, y --guardar sustituye el
 * informe anterior. Termina con error si algún enlace falla o si no se pudo comprobar la mayoría.
 */
const fs = require('fs');
const path = require('path');
const { DEFAULT_ITUNES_COUNTRY } = require('../archivoConstants');
const { createHttpJsonClient } = require('../httpJsonClient');
const { createItunesClient } = require('../itunesClient');
const { createLinkChecker, LEVELS, REASONS } = require('../linkChecker');
const { fetchSongs } = require('./cargarCatalogo');
const { CATALOGO_VINILOS } = require('./catalogoVinilos');

const ITUNES_TIMEOUT_MS = 30000;
const BUDGET_MS = 5 * 60 * 1000;
const LEVEL_TITLES = {
    [LEVELS.FAILURE]: 'Enlaces que fallan',
    [LEVELS.WARNING]: 'Por revisar',
    [LEVELS.UNCHECKED]: 'Sin comprobar'
};

// El catálogo del repositorio no guarda portadas: son las que da iTunes para cada canción.
const readRepositoryVinyls = async ({ requestJson, entries = CATALOGO_VINILOS, country = DEFAULT_ITUNES_COUNTRY }) => {
    const { normalizeSong } = createItunesClient({ requestJson, now: () => new Date(), country });
    const songs = await fetchSongs(entries.map(({ itunesId }) => itunesId), { requestJson, country });

    return entries.map(({ artist, title, itunesId, youtubeVideoId }) => {
        const song = songs.has(itunesId) ? normalizeSong(songs.get(itunesId)) : null;
        return { artist, title, youtubeVideoId, coverUrl: song ? song.coverUrl : null };
    });
};

const describeIssue = ({ reason, detail }) => `${REASONS[reason]}${detail ? `: ${detail}` : ''}`;

const isAlarming = ({ failures, unchecked, videos, covers }) => failures > 0 || unchecked * 2 > videos + covers;

// Los títulos vienen de YouTube: en el resumen no pueden actuar como Markdown ni como HTML.
const escapeMarkdown = (value) => String(value)
    .replace(/[\r\n]+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/[\\`*_{}[\]()#|!~@:]/g, '\\$&');

const toMarkdown = (report, source) => {
    const table = (level) => {
        const issues = report.issues.filter((issue) => issue.level === level);
        if (issues.length === 0) {
            return [];
        }
        return [
            `### ${LEVEL_TITLES[level]} (${issues.length})`,
            '',
            '| Disco | Artista | Enlace | Motivo |',
            '|---|---|---|---|',
            ...issues.map((issue) => (
                `| ${escapeMarkdown(issue.title)} | ${escapeMarkdown(issue.artist)} | ${issue.link} | ${escapeMarkdown(describeIssue(issue))} |`
            )),
            ''
        ];
    };

    return [
        '## Enlaces de El Archivo',
        '',
        `${source}: ${report.total} discos, ${report.videos} vídeos y ${report.covers} portadas.`,
        '',
        `**${report.failures}** con fallo · **${report.warnings}** por revisar · **${report.unchecked}** sin comprobar`,
        '',
        ...(report.issues.length > 0 ? Object.values(LEVELS).flatMap(table) : ['Todo responde bien.', '']),
        ...(report.failures > 0 ? ['Los discos con fallo se corrigen en el panel: El Archivo → Editar.', ''] : [])
    ].join('\n');
};

const showReport = (report, source, log = console.log) => {
    log(`[enlaces] ${source}: ${report.total} discos, ${report.videos} vídeos y ${report.covers} portadas`);
    report.issues.forEach((issue) => {
        log(`[enlaces]   ${LEVEL_TITLES[issue.level]} · ${issue.artist} — ${issue.title} · ${issue.link} · ${describeIssue(issue)}`);
    });
    log(`[enlaces] Con fallo: ${report.failures} | por revisar: ${report.warnings} | sin comprobar: ${report.unchecked}`);
};

const checkDatabase = async ({ guardar }) => {
    require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
    const mongoose = require('mongoose');
    const { VinylRepository } = require('../vinylModel');
    const { LinkAuditRepository } = require('../linkAuditModel');

    const mongoUri = (process.env.MONGO_URI || '').trim();
    if (!mongoUri) {
        throw new Error('MONGO_URI no está definido. Añádelo a backend/.env para revisar la base de datos.');
    }

    // Sin --guardar no se crea nada, ni siquiera colecciones o índices.
    await mongoose.connect(mongoUri, guardar ? {} : { autoCreate: false, autoIndex: false });
    try {
        const report = await createLinkChecker().checkAll(await VinylRepository.findAll(), { budgetMs: BUDGET_MS });
        if (guardar) {
            await LinkAuditRepository.finish(report);
        }
        return { report, source: `Base de datos «${mongoose.connection.name}»` };
    } finally {
        await mongoose.connection.close();
    }
};

const checkRepository = async () => {
    const { requestJson } = createHttpJsonClient({ fetchImpl: fetch, timeoutMs: ITUNES_TIMEOUT_MS });
    const vinyls = await readRepositoryVinyls({ requestJson });
    return { report: await createLinkChecker().checkAll(vinyls, { budgetMs: BUDGET_MS }), source: 'Catálogo del repositorio' };
};

const run = async (args) => {
    const guardar = args.includes('--guardar');
    if (guardar && !args.includes('--base')) {
        throw new Error('--guardar necesita --base: el informe del panel es el de la base de datos.');
    }

    const { report, source } = args.includes('--base') ? await checkDatabase({ guardar }) : await checkRepository();
    showReport(report, source);
    if (process.env.GITHUB_STEP_SUMMARY) {
        fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${toMarkdown(report, source)}\n`);
    }
    if (isAlarming(report)) {
        process.exitCode = 1;
    }
};

if (require.main === module) {
    run(process.argv.slice(2)).catch((error) => {
        console.error(`[enlaces] La revisión se detuvo: ${error.message}`);
        process.exitCode = 1;
    });
}

module.exports = { readRepositoryVinyls, toMarkdown, showReport, isAlarming };
