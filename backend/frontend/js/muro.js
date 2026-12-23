import { api } from './api.js';
import { appendMiniVinyl } from './vinylPlayer.js';
import { handleFocusTrap } from './modal.js';

const REACTION_FALLBACK_LABELS = Object.freeze({
    profundo: 'Profundo',
    melancolico: 'Melancólico',
    rompeEsquemas: 'Rompe esquemas'
});

const AURAS = [
    'rgba(184, 147, 69, 0.55)',
    'rgba(138, 22, 22, 0.45)',
    'rgba(234, 221, 179, 0.35)'
];

const PLACEHOLDER_COVER = 'https://www.gstatic.com/labs-code/stitch/stitch-placeholder-300x300.svg';

const MAX_TEXTO_COLAPSADO = 250;
const ESTADO_DURACION_MS = 3500;
const ESTADO_TRANSICION_MS = 350;

const grid = document.querySelector('.debate-grid');
const status = document.getElementById('wallStatus');

let estadoTimeout = null;
let estadoOcultarTimeout = null;

function mostrarEstado(mensaje, visible = true, { persistente = false } = {}) {
    if (!status) return;

    clearTimeout(estadoTimeout);
    clearTimeout(estadoOcultarTimeout);

    if (!visible || !mensaje) {
        status.classList.remove('is-visible');
        estadoOcultarTimeout = window.setTimeout(() => {
            if (!status.classList.contains('is-visible')) {
                status.hidden = true;
                status.textContent = '';
            }
        }, ESTADO_TRANSICION_MS);
        return;
    }

    status.textContent = mensaje;
    status.hidden = false;
    status.classList.remove('is-visible');
    void status.offsetWidth;
    status.classList.add('is-visible');

    if (persistente) return;

    estadoTimeout = window.setTimeout(() => {
        status.classList.remove('is-visible');
        estadoOcultarTimeout = window.setTimeout(() => {
            if (!status.classList.contains('is-visible')) {
                status.hidden = true;
                status.textContent = '';
            }
        }, ESTADO_TRANSICION_MS);
    }, ESTADO_DURACION_MS);
}

function formatearFecha(fechaISO) {
    const fecha = new Date(fechaISO);
    if (Number.isNaN(fecha.getTime())) {
        return 'Fecha desconocida';
    }

    const diferencia = Date.now() - fecha.getTime();
    if (diferencia < 0) {
        return fecha.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
    }

    const minutos = Math.floor(diferencia / 60000);
    if (minutos < 1) return 'Hace unos instantes';
    if (minutos < 60) return `Hace ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}`;

    const horas = Math.floor(minutos / 60);
    if (horas < 24) return `Hace ${horas} ${horas === 1 ? 'hora' : 'horas'}`;

    const dias = Math.floor(horas / 24);
    if (dias === 1) return 'Ayer';
    if (dias < 7) return `Hace ${dias} días`;

    return fecha.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
}

function obtenerAutorVisible(debate) {
    if (debate.isAnonymous) {
        return 'Publicado por Anónimo';
    }
    return `Abierto por ${debate.authorName || 'la Administración'}`;
}

function crearModalLectura() {
    const overlay = document.createElement('div');
    overlay.className = 'reading-modal';
    overlay.id = 'readingModal';
    overlay.hidden = true;

    const backdrop = document.createElement('div');
    backdrop.className = 'reading-modal-backdrop';
    backdrop.setAttribute('aria-hidden', 'true');

    const dialog = document.createElement('section');
    dialog.className = 'reading-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'readingModalTitle');

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'reading-modal-close';
    close.setAttribute('aria-label', 'Cerrar lectura');
    close.title = 'Cerrar lectura';
    close.textContent = '×';

    const eyebrow = document.createElement('p');
    eyebrow.className = 'reading-eyebrow';
    eyebrow.textContent = 'Lectura profunda';

    const title = document.createElement('h2');
    title.className = 'reading-title';
    title.id = 'readingModalTitle';

    const meta = document.createElement('p');
    meta.className = 'reading-meta';

    const vinylSlot = document.createElement('div');
    vinylSlot.className = 'qv-vinyl-slot reading-vinyl';

    const body = document.createElement('div');
    body.className = 'reading-body';

    const text = document.createElement('p');
    text.className = 'reading-text';
    body.appendChild(text);

    dialog.append(close, eyebrow, title, meta, vinylSlot, body);
    overlay.append(backdrop, dialog);
    document.body.appendChild(overlay);

    let elementoConFoco = null;
    let scrollPrevio = 0;
    let paddingPrevio = '';

    const cerrar = () => {
        if (overlay.hidden) return;

        overlay.hidden = true;
        document.documentElement.classList.remove('reading-modal-open');
        document.body.classList.remove('reading-modal-open');
        document.body.style.paddingRight = paddingPrevio;
        window.scrollTo(0, scrollPrevio);

        if (elementoConFoco && typeof elementoConFoco.focus === 'function') {
            elementoConFoco.focus({ preventScroll: true });
        }
        elementoConFoco = null;
    };

    const abrir = (debate) => {
        if (!overlay.hidden) return;

        elementoConFoco = document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        scrollPrevio = window.scrollY;
        paddingPrevio = document.body.style.paddingRight;

        const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
        if (scrollbarWidth > 0) {
            document.body.style.paddingRight = `${scrollbarWidth}px`;
        }

        title.textContent = debate.title || 'Reflexión sin título';
        meta.textContent = `${obtenerAutorVisible(debate)} • ${formatearFecha(debate.publishedAt || debate.createdAt)}`;
        text.textContent = typeof debate.content === 'string' ? debate.content : '';
        appendMiniVinyl(vinylSlot, debate);

        overlay.hidden = false;
        document.documentElement.classList.add('reading-modal-open');
        document.body.classList.add('reading-modal-open');

        window.requestAnimationFrame(() => {
            if (overlay.hidden) return;
            body.scrollTop = 0;
            close.focus({ preventScroll: true });
        });
    };

    close.addEventListener('click', cerrar);
    backdrop.addEventListener('click', cerrar);

    document.addEventListener('keydown', (event) => {
        if (overlay.hidden) return;

        if (event.key === 'Escape') {
            event.preventDefault();
            cerrar();
            return;
        }

        handleFocusTrap(event, dialog);
    });

    return { abrir };
}

const modalLectura = crearModalLectura();

function normalizarReacciones(debate) {
    const reacciones = debate && debate.reactions && typeof debate.reactions === 'object'
        ? debate.reactions
        : {};

    const entradas = Object.entries(reacciones);
    if (entradas.length === 0) {
        return Object.entries(REACTION_FALLBACK_LABELS).map(([tipo, label]) => ({
            tipo,
            label,
            count: 0,
            reactedByMe: false
        }));
    }

    return entradas.map(([tipo, reaccion]) => {
        const total = Number(reaccion && reaccion.count);

        return {
            tipo,
            label: (reaccion && reaccion.label) || REACTION_FALLBACK_LABELS[tipo] || tipo,
            count: Number.isFinite(total) ? total : 0,
            reactedByMe: Boolean(reaccion && reaccion.reactedByMe)
        };
    });
}

function crearBotonReaccion(debateId, tipo, etiqueta, reaccion) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'reaction-tag';
    if (reaccion.reactedByMe) {
        boton.classList.add('active');
    }
    boton.dataset.reaction = tipo;
    boton.dataset.debateId = debateId;
    boton.setAttribute('aria-pressed', String(Boolean(reaccion.reactedByMe)));

    boton.appendChild(document.createTextNode(`${etiqueta} `));

    const contador = document.createElement('span');
    contador.className = 'count';
    contador.textContent = String(reaccion.count);
    boton.appendChild(contador);

    return boton;
}

function renderizarReacciones(contenedor, debate) {
    contenedor.replaceChildren();

    normalizarReacciones(debate).forEach(({ tipo, label, count, reactedByMe }) => {
        contenedor.appendChild(
            crearBotonReaccion(String(debate._id), tipo, label, { count, reactedByMe })
        );
    });
}

function activarAura(tarjeta) {
    tarjeta.addEventListener('mouseenter', () => {
        const auraAleatoria = AURAS[Math.floor(Math.random() * AURAS.length)];
        tarjeta.style.setProperty('--aura-color', auraAleatoria);
    });

    tarjeta.addEventListener('mousemove', (event) => {
        const rect = tarjeta.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        tarjeta.style.setProperty('--mouse-x', `${x}px`);
        tarjeta.style.setProperty('--mouse-y', `${y}px`);
    });
}

function crearTarjeta(debate) {
    const tarjeta = document.createElement('article');
    tarjeta.className = 'debate-card';
    tarjeta.dataset.debateId = String(debate._id);

    const portadaUrl = typeof debate.coverImageUrl === 'string' && debate.coverImageUrl.trim()
        ? debate.coverImageUrl.trim()
        : PLACEHOLDER_COVER;

    const portada = document.createElement('div');
    portada.className = 'album-cover-wrapper';
    const imagen = document.createElement('img');
    imagen.className = 'album-cover';
    imagen.src = portadaUrl;
    imagen.alt = debate.title ? `Portada de ${debate.title}` : 'Portada de la reflexión';
    imagen.loading = 'lazy';
    imagen.referrerPolicy = 'no-referrer';
    imagen.addEventListener('error', () => {
        if (imagen.src !== PLACEHOLDER_COVER) {
            imagen.src = PLACEHOLDER_COVER;
        }
    }, { once: true });
    portada.appendChild(imagen);

    const meta = document.createElement('div');
    meta.className = 'debate-meta';
    meta.textContent = `${obtenerAutorVisible(debate)} • ${formatearFecha(debate.publishedAt || debate.createdAt)}`;

    const titulo = document.createElement('h2');
    titulo.className = 'debate-title';
    titulo.textContent = debate.title || '';

    const texto = document.createElement('p');
    texto.className = 'debate-text';

    const contenido = typeof debate.content === 'string' ? debate.content : '';
    const esLargo = contenido.length > MAX_TEXTO_COLAPSADO;
    const contenidoTruncado = esLargo
        ? `${contenido.slice(0, MAX_TEXTO_COLAPSADO).trimEnd()}...`
        : contenido;
    texto.textContent = contenidoTruncado;

    const cuerpo = document.createElement('div');
    cuerpo.className = 'debate-content';
    cuerpo.appendChild(texto);

    if (esLargo) {
        const leerMas = document.createElement('button');
        leerMas.type = 'button';
        leerMas.className = 'debate-read-more';
        leerMas.textContent = 'Leer más';
        leerMas.setAttribute('aria-haspopup', 'dialog');
        leerMas.setAttribute('aria-controls', 'readingModal');

        leerMas.addEventListener('click', (event) => {
            event.stopPropagation();
            modalLectura.abrir(debate);
        });

        tarjeta.addEventListener('click', (event) => {
            if (event.target.closest('.reactions-container, .debate-read-more, .qv-mini-vinyl')) {
                return;
            }
            modalLectura.abrir(debate);
        });

        tarjeta.classList.add('is-collapsible');
        cuerpo.appendChild(leerMas);
    }

    const reacciones = document.createElement('div');
    reacciones.className = 'reactions-container';
    renderizarReacciones(reacciones, debate);

    const vinylSlot = document.createElement('div');
    vinylSlot.className = 'qv-vinyl-slot debate-vinyl';
    appendMiniVinyl(vinylSlot, debate);

    tarjeta.append(portada, meta, titulo, cuerpo, vinylSlot, reacciones);

    activarAura(tarjeta);

    return tarjeta;
}

function renderizarDebates(debates) {
    if (!grid) return;

    grid.replaceChildren();

    if (!Array.isArray(debates) || debates.length === 0) {
        mostrarEstado('Todavía no hay debates en El Muro. La administración abrirá el primero pronto.', true, { persistente: true });
        return;
    }

    const fragmento = document.createDocumentFragment();
    debates.forEach((debate) => fragmento.appendChild(crearTarjeta(debate)));
    grid.appendChild(fragmento);
    mostrarEstado('', false);
}

async function cargarDebates() {
    mostrarEstado('Cargando los ecos de El Muro...', true, { persistente: true });

    try {
        const debates = await api.listarDebates();
        renderizarDebates(debates);
    } catch (error) {
        console.error('No se pudieron cargar los debates:', error);
        mostrarEstado('No se pudieron cargar los debates. Inténtalo de nuevo.', true, { persistente: true });
    }
}

if (grid) {
    grid.addEventListener('click', async (event) => {
        const boton = event.target.closest('.reaction-tag');
        if (!boton || boton.disabled) return;

        const tarjeta = boton.closest('.debate-card');
        const debateId = boton.dataset.debateId;
        const reaccion = boton.dataset.reaction;
        if (!tarjeta || !debateId || !reaccion) return;

        boton.disabled = true;

        try {
            const actualizado = await api.reaccionarDebate(debateId, reaccion);
            const contenedor = tarjeta.querySelector('.reactions-container');

            if (!contenedor || !actualizado || !actualizado.reactions) {
                boton.disabled = false;
                return;
            }

            renderizarReacciones(contenedor, {
                _id: debateId,
                reactions: actualizado.reactions
            });
            mostrarEstado('', false);
        } catch (error) {
            console.error('No se pudo registrar la reacción:', error);
            mostrarEstado('No se pudo registrar la reacción. Inténtalo de nuevo.');
            boton.disabled = false;
        }
    });
}

async function inicializarMuro() {
    try {
        const tieneSesion = await api.checkSession();
        if (!tieneSesion) {
            window.location.href = 'index.html';
            return;
        }
    } catch (error) {
        console.warn('Verificación de sesión:', error);
    }

    await cargarDebates();
}

document.addEventListener('DOMContentLoaded', inicializarMuro);
