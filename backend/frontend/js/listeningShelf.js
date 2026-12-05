// Estante de escucha de El Archivo: la cola de discos que esperan turno bajo
// el tocadiscos. La cola es un modelo puro que se guarda en localStorage; el
// pintado crea los nodos con createElement y textContent, igual que la galería.
import { coverSources, getVideoId } from './archivoCatalog.js';

export const SHELF_STORAGE_KEY = 'querencia_estante';
export const SHELF_LIMIT = 12;
export const SHELF_MIME = 'application/x-querencia-estante';

const browserStorage = () => {
    try {
        return window.localStorage;
    } catch (error) {
        return null;
    }
};

// Solo se guarda lo necesario para pintar la funda y reproducir el disco.
const toEntry = (disc) => ({
    _id: String(disc._id),
    title: typeof disc.title === 'string' && disc.title.trim() ? disc.title.trim() : 'Disco sin título',
    artist: typeof disc.artist === 'string' && disc.artist.trim() ? disc.artist.trim() : 'Artista desconocido',
    coverUrl: typeof disc.coverUrl === 'string' && disc.coverUrl.trim() ? disc.coverUrl.trim() : null,
    youtubeVideoId: getVideoId(disc),
    playable: true
});

const isValidEntry = (entry) => Boolean(entry && entry._id && getVideoId(entry));

export const createListeningQueue = ({
    storage = browserStorage(),
    key = SHELF_STORAGE_KEY,
    limit = SHELF_LIMIT
} = {}) => {
    const read = () => {
        if (!storage) return [];
        try {
            const parsed = JSON.parse(storage.getItem(key) || '[]');
            if (!Array.isArray(parsed)) return [];
            const seen = new Set();
            return parsed
                .filter((entry) => isValidEntry(entry) && !seen.has(String(entry._id)) && seen.add(String(entry._id)))
                .map(toEntry)
                .slice(0, limit);
        } catch (error) {
            return [];
        }
    };

    let items = read();

    const save = () => {
        if (!storage) return;
        try {
            storage.setItem(key, JSON.stringify(items));
        } catch (error) {
            // Sin espacio o con el almacenamiento bloqueado, la cola sigue viva en memoria.
        }
    };

    const indexOf = (id) => items.findIndex((entry) => entry._id === String(id));

    return {
        list: () => items.slice(),
        size: () => items.length,
        has: (id) => indexOf(id) !== -1,

        // Devuelve el resultado para que la vista pueda avisar de duplicados,
        // discos sin audio o un estante lleno.
        add(disc, position = items.length) {
            if (!disc || !disc._id) return { status: 'invalid' };
            if (!getVideoId(disc)) return { status: 'unplayable' };

            const existing = indexOf(disc._id);
            if (existing !== -1) return { status: 'duplicate', index: existing };
            if (items.length >= limit) return { status: 'full' };

            const index = Math.max(0, Math.min(Number.isInteger(position) ? position : items.length, items.length));
            items.splice(index, 0, toEntry(disc));
            save();
            return { status: 'added', index };
        },

        remove(id) {
            const index = indexOf(id);
            if (index === -1) return false;
            items.splice(index, 1);
            save();
            return true;
        },

        // `position` es el hueco de destino contado sobre la cola actual (0 a
        // length), el mismo que marca el indicador al arrastrar.
        move(id, position) {
            const from = indexOf(id);
            if (from === -1 || !Number.isInteger(position)) return false;

            let to = Math.max(0, Math.min(position, items.length));
            if (to > from) to -= 1;
            if (to === from) return false;

            const [entry] = items.splice(from, 1);
            items.splice(to, 0, entry);
            save();
            return true;
        },

        shift() {
            const entry = items.shift() || null;
            if (entry) save();
            return entry;
        },

        // Con el catálogo cargado, retira los discos que ya no existen y
        // refresca título, artista y portada de los que siguen.
        sync(vinyls) {
            const next = items
                .filter((entry) => vinyls.has(entry._id))
                .map((entry) => {
                    const fresh = vinyls.get(entry._id);
                    return getVideoId(fresh) ? toEntry(fresh) : null;
                })
                .filter(Boolean);
            const changed = JSON.stringify(next) !== JSON.stringify(items);
            items = next;
            if (changed) save();
            return changed;
        }
    };
};

export const ordinal = (position) => `${position}.º`;

const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const controlButton = (action, label, glyph, disabled = false) => {
    const button = element('button', `shelf-control shelf-control--${action}`, glyph);
    button.type = 'button';
    button.dataset.shelfAction = action;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.disabled = disabled;
    return button;
};

const createShelfSleeve = (entry) => {
    const sleeve = element('button', 'shelf-sleeve');
    sleeve.type = 'button';
    sleeve.dataset.shelfAction = 'play';
    sleeve.setAttribute('aria-label', `Poner ya en el tocadiscos ${entry.title} de ${entry.artist}`);

    const sources = coverSources(entry.coverUrl);
    if (sources) {
        const image = document.createElement('img');
        image.src = sources.src;
        image.alt = '';
        image.width = 300;
        image.height = 300;
        image.loading = 'lazy';
        image.decoding = 'async';
        sleeve.appendChild(image);
    } else {
        sleeve.classList.add('is-print');
        sleeve.appendChild(element('span', 'shelf-print', entry.title));
    }
    return sleeve;
};

export const createShelfItem = (entry, index, total) => {
    const item = element('li', 'shelf-item');
    item.dataset.vinylId = entry._id;
    item.draggable = true;

    const order = element('span', 'shelf-order', ordinal(index + 1));
    order.setAttribute('aria-hidden', 'true');

    const title = element('span', 'shelf-title', entry.title);
    title.title = `${entry.title} · ${entry.artist}`;

    const controls = element('div', 'shelf-controls');
    controls.appendChild(controlButton('left', `Adelantar ${entry.title}`, '‹', index === 0));
    controls.appendChild(controlButton('remove', `Retirar ${entry.title} del estante`, '×'));
    controls.appendChild(controlButton('right', `Retrasar ${entry.title}`, '›', index === total - 1));

    item.setAttribute('aria-label', `${ordinal(index + 1)} en el estante: ${entry.title} de ${entry.artist}`);
    item.appendChild(order);
    item.appendChild(createShelfSleeve(entry));
    item.appendChild(title);
    item.appendChild(controls);
    return item;
};

export const renderShelf = (list, entries) => {
    const fragment = document.createDocumentFragment();
    entries.forEach((entry, index) => {
        fragment.appendChild(createShelfItem(entry, index, entries.length));
    });
    list.replaceChildren(fragment);
};

// Hueco de inserción según la posición horizontal del puntero: antes de la
// primera funda cuya mitad quede a la derecha del puntero.
export const dropIndexFromPoint = (list, clientX) => {
    const items = Array.from(list.querySelectorAll('.shelf-item:not(.is-dragging)'));
    const all = Array.from(list.querySelectorAll('.shelf-item'));
    const target = items.find((item) => {
        const box = item.getBoundingClientRect();
        return clientX < box.left + box.width / 2;
    });
    return target ? all.indexOf(target) : all.length;
};

export const markDropIndex = (list, index) => {
    const items = Array.from(list.querySelectorAll('.shelf-item'));
    items.forEach((item, position) => {
        item.classList.toggle('is-drop-before', index !== null && position === index);
        item.classList.toggle('is-drop-after', index !== null && index === items.length && position === items.length - 1);
    });
};
