const { extractReleaseYear } = require('./archivoUtils');
const { TERRITORIOS, findOrigins } = require('./origenesArtistas');
const { toVinylSummary } = require('./vinylResponse');

const compareText = (left, right) => left.localeCompare(right, 'es', { sensitivity: 'base' });

// Los discos sin año van al final: no se les inventa un sitio en la línea temporal.
const compareByYear = (left, right) => (
    (left.year ?? Infinity) - (right.year ?? Infinity) ||
    compareText(left.artist, right.artist) ||
    compareText(left.title, right.title)
);

const yearRange = (discos) => {
    const years = discos.map(({ year }) => year).filter(Boolean);
    return {
        desde: years.length > 0 ? Math.min(...years) : null,
        hasta: years.length > 0 ? Math.max(...years) : null,
        sinFecha: discos.length - years.length
    };
};

const createMapaService = ({ vinylRepository }) => {
    if (!vinylRepository) {
        throw new Error('vinylRepository es obligatorio');
    }

    /** Discos de El Archivo agrupados por la procedencia de sus artistas. Solo lee. */
    const getMap = async () => {
        const entries = (await vinylRepository.findAll()).map((vinyl) => {
            const origins = findOrigins(vinyl.artist);
            return {
                origins,
                disco: {
                    ...toVinylSummary(vinyl),
                    year: extractReleaseYear(vinyl.lastFmInfo ? vinyl.lastFmInfo.published : null),
                    territorios: [...new Set(origins.map(({ territorio }) => territorio))]
                }
            };
        });

        const groups = new Map();
        entries.forEach(({ origins, disco }) => {
            disco.territorios.forEach((id) => {
                if (!groups.has(id)) groups.set(id, { discos: [], artistas: new Map() });
                groups.get(id).discos.push(disco);
            });
            origins.forEach((origin) => groups.get(origin.territorio).artistas.set(origin.artista, origin));
        });

        const territorios = [...groups].map(([id, group]) => {
            const { nombre, comunidad = null, extranjero = false, lat = null, lon = null } = TERRITORIOS[id];
            const { desde, hasta } = yearRange(group.discos);
            return {
                id,
                nombre,
                comunidad,
                extranjero,
                lat,
                lon,
                total: group.discos.length,
                desde,
                hasta,
                artistas: [...group.artistas.values()]
                    .map(({ artista, municipio, vinculo, fuente }) => ({ nombre: artista, municipio, vinculo, fuente }))
                    .sort((left, right) => compareText(left.nombre, right.nombre))
            };
        }).sort((left, right) => right.total - left.total || compareText(left.nombre, right.nombre));

        const discos = entries.map(({ disco }) => disco).sort(compareByYear);
        const sinUbicar = discos.filter((disco) => disco.territorios.length === 0).length;
        const ubicados = discos.filter((disco) => disco.territorios.some((id) => !TERRITORIOS[id].extranjero)).length;

        return {
            total: discos.length,
            ubicados,
            fueraDeEspana: discos.length - ubicados - sinUbicar,
            sinUbicar,
            anios: yearRange(discos),
            territorios,
            discos
        };
    };

    return { getMap };
};

module.exports = { createMapaService };
