// Relaciones de un disco: un grafo para verlas de un vistazo y una lista que dice lo mismo con palabras.
// La lista no depende del grafo, así que con teclado, en móvil o con lector de pantalla no falta nada.
import { coverSources } from './archivoCatalog.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ALL_TYPES = '';
const TYPES = [
    { value: 'documentado', label: 'Vínculo documentado' },
    { value: 'artista', label: 'Mismo artista' },
    { value: 'afinidad', label: 'Afinidad calculada' }
];
const LINK_LABELS = {
    colaboracion: 'Colaboración',
    grupo: 'Grupo en común',
    familia: 'Familia',
    influencia: 'Influencia'
};
const IDLE_CAPTION = 'Cada línea es una relación. Al pulsar un disco se abre su ficha.';
const RING_RADIUS = 41;
const KEY_STEPS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const svgElement = (tag, attributes) => {
    const node = document.createElementNS(SVG_NS, tag);
    Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
    return node;
};

const typeLabel = (type) => TYPES.find(({ value }) => value === type).label;
const reasonsOf = ({ motivos }, type) => motivos.filter(({ tipo }) => tipo === type);

// «Coinciden en género (Jazz), década de 2000 y procedencia (Cuba).»
const describeAffinities = (relation) => {
    const texts = reasonsOf(relation, 'afinidad').map(({ texto }) => texto);
    if (texts.length === 0) return '';
    const last = texts.pop();
    return `Coinciden en ${texts.length > 0 ? `${texts.join(', ')} y ${last}` : last}.`;
};

/** Reparte los discos en círculo, en porcentajes, con el primero arriba. */
export const layoutRing = (count, radius = RING_RADIUS) => (
    Array.from({ length: count }, (_, index) => {
        const angle = (index / count) * 2 * Math.PI - Math.PI / 2;
        return { x: 50 + radius * Math.cos(angle), y: 50 + radius * Math.sin(angle) };
    })
);

const createCover = (disc, className) => {
    const cover = element('span', className);
    cover.setAttribute('aria-hidden', 'true');
    cover.appendChild(element('span', 'related-initial', (disc.artist || 'Q').charAt(0)));

    const sources = coverSources(disc.coverUrl);
    if (sources) {
        const image = document.createElement('img');
        image.alt = '';
        image.width = 300;
        image.height = 300;
        image.setAttribute('decoding', 'async');
        image.addEventListener('error', () => image.remove());
        image.src = sources.src;
        cover.appendChild(image);
    }
    return cover;
};

export const createRelatedDiscs = ({ section, state, retry, body, filters, graph, caption, list, load, onOpen }) => {
    let requestId = 0;
    let currentId = null;
    let base = null;
    let relations = [];
    let type = ALL_TYPES;

    const visible = () => (type ? relations.filter(({ tipo }) => tipo === type) : relations);

    const describe = (relation) => {
        const { disco, tipo } = relation;
        const reasons = tipo === 'afinidad'
            ? describeAffinities(relation)
            : reasonsOf(relation, tipo).map(({ texto }) => texto).join(' ');
        return `${disco.artist}, «${disco.title}». ${typeLabel(tipo)}. ${reasons}`;
    };

    const paintGraph = () => {
        const shown = visible();
        const points = layoutRing(shown.length);

        // Los surcos son un adorno; las líneas ya las cuenta el nombre de cada botón.
        const drawing = svgElement('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true', focusable: 'false' });
        [18, 26, 34, RING_RADIUS].forEach((r) => drawing.appendChild(svgElement('circle', { class: 'related-groove', cx: 50, cy: 50, r })));
        shown.forEach(({ tipo }, index) => drawing.appendChild(svgElement('line', {
            class: `related-line is-${tipo}`, x1: 50, y1: 50, x2: points[index].x.toFixed(2), y2: points[index].y.toFixed(2)
        })));

        const nodes = shown.map((relation, index) => {
            const node = element('button', `related-node is-${relation.tipo}`);
            node.type = 'button';
            node.dataset.vinylId = relation.disco._id;
            node.style.left = `${points[index].x}%`;
            node.style.top = `${points[index].y}%`;
            // Una sola parada de tabulador: dentro del grafo se avanza con las flechas.
            node.tabIndex = index === 0 ? 0 : -1;
            node.setAttribute('aria-label', describe(relation));
            node.appendChild(createCover(relation.disco, 'related-cover'));
            node.addEventListener('click', () => onOpen(relation.disco));
            const tell = () => { caption.textContent = describe(relation); };
            node.addEventListener('focus', tell);
            node.addEventListener('pointerenter', tell);
            return node;
        });

        const center = element('span', 'related-center');
        center.appendChild(createCover(base, 'related-cover'));
        graph.replaceChildren(drawing, center, ...nodes);
        caption.textContent = IDLE_CAPTION;
    };

    const createReason = ({ clase, texto, fuente }) => {
        const reason = element('p', 'related-reason');
        if (LINK_LABELS[clase]) reason.appendChild(element('strong', '', `${LINK_LABELS[clase]}. `));
        reason.appendChild(document.createTextNode(texto));
        if (fuente) {
            const source = element('a', '', 'Fuente');
            source.href = fuente;
            source.target = '_blank';
            source.rel = 'noopener noreferrer';
            source.setAttribute('aria-label', `Fuente: ${texto}`);
            reason.append(' ', source);
        }
        return reason;
    };

    const createItem = (relation) => {
        const { disco, tipo } = relation;
        const item = element('li', `related-item is-${tipo}`);

        const open = element('button', 'related-open');
        open.type = 'button';
        open.dataset.vinylId = disco._id;
        const name = element('span', 'related-name');
        name.append(
            element('span', 'related-title', disco.title),
            element('span', 'related-artist', disco.year ? `${disco.artist} · ${disco.year}` : disco.artist)
        );
        open.append(createCover(disco, 'related-cover'), name);
        open.addEventListener('click', () => onOpen(disco));

        const why = element('div', 'related-why');
        why.appendChild(element('span', 'related-kind', typeLabel(tipo)));
        if (tipo !== 'afinidad') reasonsOf(relation, tipo).forEach((reason) => why.appendChild(createReason(reason)));

        const affinities = describeAffinities(relation);
        if (affinities) why.appendChild(element('p', 'related-affinity', affinities));

        item.append(open, why);
        return item;
    };

    const paint = () => {
        filters.querySelectorAll('button').forEach((chip) => {
            chip.setAttribute('aria-pressed', String(chip.dataset.type === type));
        });
        paintGraph();
        list.replaceChildren(...visible().map(createItem));
    };

    const createFilters = () => {
        const options = [{ value: ALL_TYPES, label: 'Todos' }, ...TYPES];
        filters.replaceChildren(...options.map(({ value, label }) => {
            const total = value ? relations.filter(({ tipo }) => tipo === value).length : relations.length;
            const chip = element('button', `related-chip${value ? ` is-${value}` : ''}`);
            chip.type = 'button';
            chip.dataset.type = value;
            chip.disabled = total === 0;
            chip.append(element('span', '', label), element('span', 'related-count', String(total)));
            chip.addEventListener('click', () => {
                type = value;
                paint();
            });
            return chip;
        }));
    };

    graph.addEventListener('keydown', (event) => {
        const nodes = [...graph.querySelectorAll('.related-node')];
        const index = nodes.indexOf(document.activeElement);
        if (index === -1) return;

        let next = null;
        if (KEY_STEPS[event.key]) next = (index + KEY_STEPS[event.key] + nodes.length) % nodes.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = nodes.length - 1;
        if (next === null) return;

        event.preventDefault();
        nodes[index].tabIndex = -1;
        nodes[next].tabIndex = 0;
        nodes[next].focus();
    });

    const showState = (message, { canRetry = false } = {}) => {
        state.textContent = message;
        state.hidden = !message;
        retry.hidden = !canRetry;
        body.hidden = Boolean(message);
    };

    const show = async (id) => {
        requestId += 1;
        const ownRequest = requestId;
        currentId = id;
        type = ALL_TYPES;
        section.setAttribute('aria-busy', 'true');
        showState('Buscando discos relacionados...');

        try {
            const data = await load(id);
            if (ownRequest !== requestId) return;

            base = data.disco;
            relations = data.relacionados;
            if (relations.length === 0) {
                showState('No hay datos suficientes para relacionar este disco con otros.');
            } else {
                createFilters();
                paint();
                showState('');
            }
        } catch (error) {
            if (ownRequest !== requestId) return;
            showState(error.message || 'No se pudieron buscar los discos relacionados.', { canRetry: true });
        }
        section.setAttribute('aria-busy', 'false');
    };

    retry.addEventListener('click', () => show(currentId));

    // Al cerrar la ficha, una respuesta que llegue tarde ya no se pinta.
    const cancel = () => { requestId += 1; };

    return { show, cancel };
};
