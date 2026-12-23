const { UNCLASSIFIED_GENRE } = require('./archivoConstants');
const { ArchivoValidationError, ArchivoNotFoundError } = require('./archivoErrors');
const { extractReleaseYear, slugify } = require('./archivoUtils');
const { TERRITORIOS, findOrigins, splitArtists } = require('./origenesArtistas');
const { isValidObjectId } = require('./validation');
const { findLink } = require('./vinculosArtistas');
const { toVinylSummary } = require('./vinylResponse');

// El orden es también el de la respuesta: primero lo que consta y al final lo que se calcula.
const LIMITES = Object.freeze({ documentado: 6, artista: 4, afinidad: 6 });
const PUNTOS = Object.freeze({ genero: 3, estilo: 2, procedencia: 2, decada: 2, epoca: 1 });
const ANIOS_DE_EPOCA = 5;
// Con un solo dato en común se parecerían casi todos: hacen falta dos para hablar de afinidad.
const MINIMO_DE_AFINIDADES = 2;

const compareText = (left, right) => left.localeCompare(right, 'es', { sensitivity: 'base' });
const decadeOf = (year) => Math.floor(year / 10) * 10;

const describe = (vinyl) => {
    const summary = toVinylSummary(vinyl);
    const info = vinyl.lastFmInfo || {};
    const tags = Array.isArray(info.tags) ? info.tags.filter((tag) => typeof tag === 'string' && tag.trim()) : [];

    return {
        disco: { ...summary, year: extractReleaseYear(info.published) },
        artistas: splitArtists(summary.artist),
        // La etiqueta que solo repite el género no aporta nada nuevo.
        estilos: new Map(tags
            .map((tag) => [slugify(tag), tag.trim()])
            .filter(([key]) => key && key !== slugify(summary.genre))),
        territorios: new Set(findOrigins(summary.artist).map(({ territorio }) => territorio))
    };
};

/** Coincidencias entre los datos de dos discos. Un dato que falta nunca coincide con otro que falta. */
const findAffinities = (base, other) => {
    const affinities = [];

    if (base.disco.genre === other.disco.genre && base.disco.genre !== UNCLASSIFIED_GENRE) {
        affinities.push({ clase: 'genero', texto: `género (${base.disco.genre})` });
    }

    const style = [...base.estilos.keys()].find((key) => other.estilos.has(key));
    if (style) affinities.push({ clase: 'estilo', texto: `estilo (${base.estilos.get(style)})` });

    const [year, otherYear] = [base.disco.year, other.disco.year];
    if (year && otherYear) {
        if (decadeOf(year) === decadeOf(otherYear)) {
            affinities.push({ clase: 'decada', texto: `década de ${decadeOf(year)}` });
        } else if (Math.abs(year - otherYear) <= ANIOS_DE_EPOCA) {
            affinities.push({ clase: 'epoca', texto: `época (${year} y ${otherYear})` });
        }
    }

    const territory = [...base.territorios].find((id) => other.territorios.has(id));
    if (territory) affinities.push({ clase: 'procedencia', texto: `procedencia (${TERRITORIOS[territory].nombre})` });

    return affinities;
};

// Dos artistas que firman un disco de El Archivo tienen un vínculo que se ve en el propio catálogo.
const findSharedDiscs = (entries) => {
    const discs = new Map();
    entries.forEach(({ artistas, disco }) => {
        artistas.forEach((left) => artistas.forEach((right) => {
            if (left !== right) discs.set(`${slugify(left)}|${slugify(right)}`, disco.title);
        }));
    });
    return (left, right) => discs.get(`${slugify(left)}|${slugify(right)}`);
};

const createRelacionadosService = ({ vinylRepository }) => {
    if (!vinylRepository) {
        throw new Error('vinylRepository es obligatorio');
    }

    /**
     * Discos de El Archivo relacionados con uno. Solo lee.
     *
     * Cada relación es de un solo tipo: `documentado` si consta un vínculo entre sus artistas, `artista` si
     * comparten a quien firma y `afinidad` si solo coinciden sus datos.
     */
    const getRelated = async (id) => {
        if (!isValidObjectId(id)) {
            throw new ArchivoValidationError('El identificador del disco no es válido');
        }

        const entries = (await vinylRepository.findAll()).map(describe);
        const base = entries.find(({ disco }) => disco._id === id.trim().toLowerCase());
        if (!base) {
            throw new ArchivoNotFoundError();
        }

        const findSharedDisc = findSharedDiscs(entries);

        const findDocumented = (other) => {
            const reasons = base.artistas.flatMap((left) => other.artistas.flatMap((right) => {
                const link = findLink(left, right);
                if (link) return [{ tipo: 'documentado', ...link }];
                const title = findSharedDisc(left, right);
                return title
                    ? [{ tipo: 'documentado', clase: 'colaboracion', texto: `Firman juntos «${title}», en El Archivo.`, fuente: null }]
                    : [];
            }));
            return reasons.filter(({ texto }, index) => reasons.findIndex((reason) => reason.texto === texto) === index);
        };

        const relate = (other) => {
            const affinities = findAffinities(base, other);
            const shared = other.artistas.filter((name) => base.artistas.some((own) => slugify(own) === slugify(name)));
            const documented = shared.length > 0 ? [] : findDocumented(other);

            let tipo = 'afinidad';
            if (documented.length > 0) tipo = 'documentado';
            if (shared.length > 0) tipo = 'artista';
            if (tipo === 'afinidad' && affinities.length < MINIMO_DE_AFINIDADES) return null;

            return {
                disco: other.disco,
                tipo,
                motivos: [
                    ...shared.map((name) => ({ tipo: 'artista', clase: 'artista', texto: `También es de ${name}.`, fuente: null })),
                    ...documented,
                    ...affinities.map((affinity) => ({ tipo: 'afinidad', ...affinity, fuente: null }))
                ],
                puntos: affinities.reduce((total, { clase }) => total + PUNTOS[clase], 0),
                distancia: base.disco.year && other.disco.year ? Math.abs(base.disco.year - other.disco.year) : Infinity
            };
        };

        const relations = entries
            .filter((entry) => entry !== base)
            .map(relate)
            .filter(Boolean)
            .sort((left, right) => (
                right.puntos - left.puntos ||
                (left.distancia === right.distancia ? 0 : left.distancia - right.distancia) ||
                compareText(left.disco.artist, right.disco.artist) ||
                compareText(left.disco.title, right.disco.title)
            ));

        const relacionados = Object.entries(LIMITES).flatMap(([tipo, limit]) => {
            const seen = new Set();
            return relations.filter((relation) => {
                if (relation.tipo !== tipo) return false;
                if (tipo === 'artista') return true;
                // Uno por artista: si no, un solo nombre llenaría la lista.
                const key = slugify(relation.disco.artist);
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
            }).slice(0, limit);
        });

        return {
            disco: base.disco,
            relacionados: relacionados.map(({ disco, tipo, motivos }) => ({ disco, tipo, motivos }))
        };
    };

    return { getRelated };
};

module.exports = { createRelacionadosService, LIMITES };
