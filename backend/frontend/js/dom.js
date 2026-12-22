/** Crea un elemento con sus atributos e hijos. Los textos entran como nodos de texto, nunca como HTML. */
export const el = (tag, { className, text, dataset, ...attributes } = {}, ...children) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined && text !== null) element.textContent = text;
    Object.assign(element.dataset, dataset);
    Object.entries(attributes).forEach(([name, value]) => {
        if (value === true) {
            element.setAttribute(name, '');
        } else if (value !== false && value !== undefined && value !== null) {
            element.setAttribute(name, value);
        }
    });
    element.append(...children.filter(Boolean));
    return element;
};

export const plural = (count, singular, pluralForm) => `${count} ${count === 1 ? singular : pluralForm}`;

/** Miniatura de una portada. Si no hay o no carga, queda el hueco con el degradado. */
export const createThumb = (url, className = 'cover-thumb') => {
    const thumb = el('span', { className, 'aria-hidden': 'true' });
    if (url) {
        const image = el('img', { src: url, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', draggable: 'false' });
        image.addEventListener('error', () => image.remove());
        thumb.append(image);
    }
    return thumb;
};

/** Ejecuta `action` cuando pasan `delay` ms sin nuevas llamadas. */
export const debounce = (action, delay = 250) => {
    let timer = null;
    return (...args) => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => action(...args), delay);
    };
};
