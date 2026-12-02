// Galería de portadas de El Archivo. Crea los nodos con createElement y
// textContent: ningún dato externo se interpola como HTML.
import { coverSources, isPlayable } from './archivoCatalog.js';

const COVER_SIZES = '(max-width: 560px) 46vw, (max-width: 1100px) 30vw, 220px';

const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const createJacket = (disc) => {
    const jacket = element('span', 'sleeve-jacket');
    // Sin portada, la funda se imprime como un cartón genérico con título y artista.
    const fallback = element('span', 'sleeve-fallback');
    fallback.setAttribute('aria-hidden', 'true');
    fallback.appendChild(element('span', 'sleeve-print-title', disc.title));
    fallback.appendChild(element('span', 'sleeve-print-artist', disc.artist));
    jacket.appendChild(fallback);

    const sources = coverSources(disc.coverUrl);
    if (sources) {
        const image = document.createElement('img');
        image.alt = '';
        image.width = 300;
        image.height = 300;
        image.setAttribute('loading', 'lazy');
        image.setAttribute('decoding', 'async');
        image.draggable = false;
        if (sources.srcset) {
            image.srcset = sources.srcset;
            image.sizes = COVER_SIZES;
        }
        image.src = sources.src;
        image.addEventListener('load', () => {
            jacket.classList.add('has-cover');
        });
        image.addEventListener('error', () => {
            // Last.fm genera los tamaños grandes bajo demanda y a veces responde 404
            // la primera vez: se vuelve a la versión de 300 px antes de rendirse.
            if (image.getAttribute('srcset')) {
                image.removeAttribute('srcset');
                image.removeAttribute('sizes');
                image.src = sources.src;
                return;
            }
            image.remove();
            jacket.classList.remove('has-cover');
        });
        jacket.appendChild(image);
    }

    return jacket;
};

// Acción rápida para dejar el disco en el estante sin arrastrarlo: la usan el
// teclado y las pantallas táctiles. Marca si el disco ya espera turno.
export const setQueueButtonState = (button, title, queued) => {
    button.classList.toggle('is-queued', queued);
    button.textContent = queued ? '✓' : '+';
    const label = queued ? `${title} ya está en el estante` : `Añadir ${title} al estante`;
    button.setAttribute('aria-label', label);
    button.title = queued ? 'Ya está en el estante' : 'Añadir al estante';
};

const createQueueButton = (disc, queued) => {
    const button = element('button', 'sleeve-queue');
    button.type = 'button';
    button.dataset.action = 'queue';
    setQueueButtonState(button, disc.title, queued);
    return button;
};

export const createSleeveCard = (disc, { highlighted = false, queued = false } = {}) => {
    const playable = isPlayable(disc);
    const titleId = `sleeve-title-${disc._id}`;

    const item = element('li', highlighted ? 'sleeve-item is-found' : 'sleeve-item');
    item.dataset.vinylId = disc._id;
    item.dataset.playable = String(playable);
    item.draggable = true;

    const sleeve = element('button', 'sleeve');
    sleeve.type = 'button';
    sleeve.dataset.action = 'open';
    sleeve.setAttribute('aria-haspopup', 'dialog');
    sleeve.setAttribute('aria-label', `Abrir la ficha de ${disc.title} de ${disc.artist}`);

    const record = element('span', 'sleeve-disc');
    record.setAttribute('aria-hidden', 'true');
    sleeve.appendChild(record);
    sleeve.appendChild(createJacket(disc));

    const meta = element('div', 'sleeve-meta');
    const title = element('h3', 'sleeve-title', disc.title);
    title.id = titleId;
    meta.appendChild(title);
    meta.appendChild(element('p', 'sleeve-artist', disc.artist));

    const tag = element('p', 'sleeve-tag');
    tag.appendChild(element('span', 'sleeve-genre', disc.genre));
    if (disc.year) {
        const year = element('span', 'sleeve-year', String(disc.year));
        year.setAttribute('aria-label', `Publicado en ${disc.year}`);
        tag.appendChild(year);
    }
    meta.appendChild(tag);

    const put = element('button', 'sleeve-put');
    put.type = 'button';
    put.dataset.action = 'put';
    put.setAttribute('aria-describedby', titleId);
    if (playable) {
        put.textContent = 'Poner en el tocadiscos';
    } else {
        put.textContent = 'Sin audio';
        put.disabled = true;
    }

    item.appendChild(sleeve);
    if (playable) {
        item.appendChild(createQueueButton(disc, queued));
    }
    item.appendChild(meta);
    item.appendChild(put);
    return item;
};

export const renderGallery = (list, discs, { highlightId = null, isQueued = () => false } = {}) => {
    const fragment = document.createDocumentFragment();
    discs.forEach((disc) => {
        fragment.appendChild(createSleeveCard(disc, {
            highlighted: disc._id === highlightId,
            queued: isQueued(disc._id)
        }));
    });
    list.replaceChildren(fragment);
};

// Fundas vacías con las mismas medidas que las reales: la galería no salta
// cuando llegan los datos.
export const renderSkeleton = (list, count = 8) => {
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < count; index += 1) {
        const item = element('li', 'sleeve-item is-skeleton');
        item.setAttribute('aria-hidden', 'true');
        const sleeve = element('span', 'sleeve');
        sleeve.appendChild(element('span', 'sleeve-jacket'));
        item.appendChild(sleeve);
        const meta = element('div', 'sleeve-meta');
        meta.appendChild(element('span', 'sleeve-line'));
        meta.appendChild(element('span', 'sleeve-line is-short'));
        item.appendChild(meta);
        fragment.appendChild(item);
    }
    list.replaceChildren(fragment);
};
