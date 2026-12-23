import { api } from './api.js';
import { cerrarSesion, obtenerUsuarioActual } from './auth.js';
import { diaryOutbox } from './diaryOutbox.js';
import { createDiarySync } from './diarySync.js';
import { createVinylPicker } from './vinylPicker.js';
import { appendMiniVinyl } from './vinylPlayer.js';

const diaryForm = document.getElementById('diaryForm');
const diaryTitle = document.getElementById('diaryTitle');
const diaryText = document.getElementById('diaryText');
const saveEntryBtn = document.getElementById('saveEntryBtn');
const diaryStatus = document.getElementById('diaryStatus');
const entriesList = document.getElementById('entriesList');
const editorView = document.getElementById('editorView');
const readingView = document.getElementById('readingView');
const readingDate = document.getElementById('readingDate');
const readingTitle = document.getElementById('readingTitle');
const readingContent = document.getElementById('readingContent');
const backToEditorBtn = document.getElementById('backToEditorBtn');
const deleteReadingBtn = document.getElementById('deleteReadingBtn');
const readingVinyl = document.getElementById('readingVinyl');
const syncNotice = document.getElementById('syncNotice');
const syncMessage = document.getElementById('syncMessage');
const syncAction = document.getElementById('syncAction');

const diaryVinylPicker = createVinylPicker({
    container: document.getElementById('diaryVinylPicker'),
    label: 'El vinilo de este eco (opcional)',
    hint: 'Adjunta una escucha de El Archivo a tu pensamiento.',
    emptyMessage: 'El Archivo aún está vacío. Busca discos en su sección para llenar los cajones.',
    onChange: () => programarBorrador()
});

const MAX_TITLE_LENGTH = 50;
const EXCERPT_LENGTH = 40;
const DRAFT_DELAY_MS = 400;

let entradaSeleccionada = null;
let estadoTimeout = null;
let borradorTimeout = null;
let ecosGuardados = [];
let ecosPendientes = [];
// Lo que se enseña en lugar de los ecos guardados mientras no se hayan podido leer.
let avisoLista = null;
let accionAviso = null;

const cuentaActual = () => (obtenerUsuarioActual() || {}).email || '';
const hayConexion = () => navigator.onLine !== false;

const sincronizacion = createDiarySync({
    outbox: diaryOutbox,
    // La fecha solo se manda en los envíos tardíos. En el momento, vale más el reloj del servidor.
    send: (eco, { late }) => api.crearEntradaDiario(eco.text, eco.title, eco.vinylId, {
        clientRequestId: eco.clientRequestId,
        ...(late ? { writtenAt: eco.writtenAt } : {})
    }),
    getOwner: cuentaActual,
    isOnline: hayConexion,
    onChange: mostrarSincronizacion
});

const formateadorFecha = new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'long',
    timeStyle: 'short'
});

function mostrarEstado(mensaje, tipo = '') {
    if (!diaryStatus) return;

    if (estadoTimeout) {
        clearTimeout(estadoTimeout);
        estadoTimeout = null;
    }

    diaryStatus.textContent = mensaje;
    diaryStatus.classList.remove('success', 'error');
    if (tipo) diaryStatus.classList.add(tipo);

    if (mensaje) {
        estadoTimeout = setTimeout(() => {
            diaryStatus.textContent = '';
            diaryStatus.classList.remove('success', 'error');
            estadoTimeout = null;
        }, 3000);
    }
}

function formatearFecha(valor) {
    const fecha = new Date(valor);
    if (!valor || Number.isNaN(fecha.getTime())) return 'Sin fecha';
    return formateadorFecha.format(fecha);
}

function obtenerTitulo(entrada) {
    return typeof entrada.title === 'string' ? entrada.title.trim() : '';
}

function obtenerEtiqueta(entrada) {
    const titulo = obtenerTitulo(entrada);
    if (titulo) return titulo;

    const texto = typeof entrada.text === 'string'
        ? entrada.text.replace(/\s+/g, ' ').trim()
        : '';
    if (!texto) return 'Eco sin título';
    if (texto.length <= EXCERPT_LENGTH) return texto;
    return `${texto.slice(0, EXCERPT_LENGTH).trimEnd()}…`;
}

function marcarEntradaActiva() {
    if (!entriesList) return;
    entriesList.querySelectorAll('.entry-item').forEach((item) => {
        const activa = Boolean(entradaSeleccionada)
            && item.dataset.id === String(entradaSeleccionada._id);
        item.classList.toggle('is-active', activa);
    });
}

function mostrarLectura(entrada) {
    if (!editorView || !readingView) return;

    entradaSeleccionada = entrada;
    const titulo = obtenerTitulo(entrada);

    readingDate.textContent = formatearFecha(entrada.createdAt)
        + (entrada.pendiente ? ` · ${describirPendiente(entrada)}` : '');
    if (titulo) {
        readingTitle.textContent = titulo;
        readingTitle.classList.remove('is-untitled');
    } else {
        readingTitle.textContent = 'Eco sin título';
        readingTitle.classList.add('is-untitled');
    }
    readingContent.textContent = entrada.text || '';
    appendMiniVinyl(readingVinyl, entrada);

    editorView.hidden = true;
    readingView.hidden = false;
    readingView.scrollTop = 0;
    marcarEntradaActiva();

    if (backToEditorBtn) backToEditorBtn.focus();
}

function mostrarEditor() {
    if (!editorView || !readingView) return;

    entradaSeleccionada = null;
    readingView.hidden = true;
    editorView.hidden = false;
    marcarEntradaActiva();

    if (diaryTitle) diaryTitle.focus();
}

function crearEntradaVisual(entrada) {
    const item = document.createElement('li');
    item.className = 'entry-item';
    item.dataset.id = entrada._id ? String(entrada._id) : '';

    const etiqueta = obtenerEtiqueta(entrada);

    const abrir = document.createElement('button');
    abrir.type = 'button';
    abrir.className = 'entry-open';
    abrir.setAttribute('aria-label', `Leer eco: ${etiqueta}`);
    abrir.addEventListener('click', () => mostrarLectura(entrada));

    const fecha = document.createElement('time');
    fecha.className = 'entry-date';
    fecha.dateTime = entrada.createdAt || '';
    fecha.textContent = formatearFecha(entrada.createdAt);

    const titulo = document.createElement('span');
    titulo.className = 'entry-label';
    titulo.textContent = etiqueta;

    abrir.append(fecha, titulo);

    if (entrada.pendiente) {
        item.className += ' is-pending';
        const aviso = document.createElement('span');
        aviso.className = 'entry-tag';
        aviso.textContent = describirPendiente(entrada);
        abrir.append(aviso);
    }

    const borrar = document.createElement('button');
    borrar.type = 'button';
    borrar.className = 'entry-delete';
    borrar.textContent = '×';
    borrar.title = 'Eliminar eco';
    borrar.setAttribute('aria-label', `Eliminar eco: ${etiqueta}`);
    borrar.addEventListener('click', () => eliminarEntrada(entrada, borrar));

    item.append(abrir, borrar);
    return item;
}

function describirPendiente(entrada) {
    return entrada.error ? `No se pudo enviar: ${entrada.error}` : 'Pendiente de sincronizar';
}

function crearMensajeLista(clase, texto) {
    const mensaje = document.createElement('li');
    mensaje.className = clase;
    mensaje.textContent = texto;
    return mensaje;
}

function renderizarEntradas() {
    if (!entriesList) return;

    // Lo pendiente va arriba, con lo último que se escribió primero, como el resto.
    const elementos = [...ecosPendientes].reverse().map(crearEntradaVisual);
    if (avisoLista) {
        elementos.push(crearMensajeLista(avisoLista.clase, avisoLista.texto));
    } else {
        elementos.push(...ecosGuardados.map(crearEntradaVisual));
    }
    if (elementos.length === 0) {
        elementos.push(crearMensajeLista('entry-empty', 'Aún no has escrito ningún eco.'));
    }

    entriesList.replaceChildren(...elementos);
    marcarEntradaActiva();
}

const LISTA_SIN_RED = { clase: 'entry-empty', texto: 'Los ecos que ya guardaste volverán a verse cuando haya conexión.' };

async function cargarEntradas() {
    if (!hayConexion()) {
        // Si ya se habían leído, se siguen viendo.
        if (avisoLista || ecosGuardados.length === 0) avisoLista = LISTA_SIN_RED;
        renderizarEntradas();
        return;
    }

    try {
        const entradas = await api.listarDiario();
        ecosGuardados = Array.isArray(entradas) ? entradas : [];
        avisoLista = null;
        sincronizacion.report(null);

        if (entradaSeleccionada && !entradaSeleccionada.pendiente) {
            const sigueExistiendo = ecosGuardados
                .some((entrada) => String(entrada._id) === String(entradaSeleccionada._id));
            if (!sigueExistiendo) mostrarEditor();
        }
    } catch (error) {
        avisoLista = error.status ? { clase: 'entry-error', texto: 'No se pudo cargar tu diario.' } : LISTA_SIN_RED;
        avisarDeFallo(error, 'No se pudo cargar tu diario.');
    }
}

/** De la falta de red y de la sesión caducada avisa el recuadro superior, sin salir de la página. */
function avisarDeFallo(error, mensaje) {
    sincronizacion.report(error);
    if (error.status && error.status !== 401) {
        mostrarEstado(error.message || mensaje, 'error');
    } else {
        mostrarEstado(mensaje, 'error');
    }
}

function mostrarSincronizacion({ pending, syncing, sessionExpired, offline }) {
    ecosPendientes = pending.map((eco) => ({
        ...eco,
        _id: eco.clientRequestId,
        createdAt: eco.writtenAt,
        pendiente: true
    }));
    renderizarEntradas();

    if (!syncNotice || !syncMessage || !syncAction) return;

    const cuantos = `${pending.length} ${pending.length === 1 ? 'eco pendiente' : 'ecos pendientes'} de sincronizar.`;
    let aviso = null;
    if (offline) {
        aviso = {
            texto: `Sin conexión. Lo que guardes se queda en este dispositivo.${pending.length > 0 ? ` ${cuantos}` : ''}`,
            // Si el navegador cree que hay red no avisará de su vuelta: se ofrece probar a mano.
            boton: hayConexion() ? 'Reintentar' : '',
            accion: recuperarConexion
        };
    } else if (sessionExpired) {
        aviso = {
            texto: 'Tu sesión ha caducado. Vuelve a entrar para enviar tus ecos: lo que has escrito sigue en este dispositivo.',
            boton: 'Iniciar sesión',
            accion: volverAEntrar
        };
    } else if (pending.length > 0) {
        aviso = {
            texto: syncing ? 'Sincronizando tus ecos…' : cuantos,
            boton: 'Sincronizar ahora',
            accion: () => sincronizar({ retryRejected: true })
        };
    }

    syncNotice.hidden = !aviso;
    syncMessage.textContent = aviso ? aviso.texto : '';
    syncAction.hidden = !(aviso && aviso.boton);
    syncAction.textContent = (aviso && aviso.boton) || '';
    syncAction.disabled = syncing;
    accionAviso = aviso ? aviso.accion : null;
}

async function sincronizar(opciones) {
    const enviados = await sincronizacion.syncAll(opciones);
    if (enviados.length === 0) return;

    // Si se estaba leyendo uno de ellos, la lectura sigue abierta con el eco ya guardado.
    const leido = entradaSeleccionada
        && enviados.find(({ clientRequestId }) => clientRequestId === entradaSeleccionada._id);
    if (leido) mostrarLectura(leido.saved);

    mostrarEstado(enviados.length === 1 ? 'Eco sincronizado.' : `${enviados.length} ecos sincronizados.`, 'success');
    await cargarEntradas();
}

function leerEditor() {
    return {
        text: diaryText ? diaryText.value : '',
        title: diaryTitle ? diaryTitle.value : '',
        vinyl: diaryVinylPicker.getVinyl()
    };
}

/** Guarda lo que hay en el editor. Un fallo no se avisa: el texto sigue en pantalla. */
async function guardarBorrador() {
    clearTimeout(borradorTimeout);
    const borrador = leerEditor();
    try {
        if (borrador.text.trim() || borrador.title.trim()) {
            await diaryOutbox.saveDraft(cuentaActual(), borrador);
        } else {
            await diaryOutbox.removeDraft(cuentaActual());
        }
    } catch (error) {
        // Sin IndexedDB no hay borradores.
    }
}

function programarBorrador() {
    clearTimeout(borradorTimeout);
    borradorTimeout = setTimeout(guardarBorrador, DRAFT_DELAY_MS);
}

async function recuperarBorrador() {
    const borrador = await diaryOutbox.loadDraft(cuentaActual()).catch(() => null);
    if (!borrador || !diaryText || diaryText.value.trim()) return;

    diaryText.value = borrador.text;
    if (diaryTitle) diaryTitle.value = borrador.title;
    if (borrador.vinyl) diaryVinylPicker.setValue(borrador.vinyl);
    mostrarEstado('Hemos recuperado tu borrador.');
}

function crearIdentificador() {
    // `randomUUID` solo existe en páginas seguras; en local por IP hace falta la alternativa.
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function vaciarEditor() {
    diaryText.value = '';
    if (diaryTitle) diaryTitle.value = '';
    diaryVinylPicker.clear();
    return guardarBorrador();
}

const MOTIVOS_PENDIENTE = {
    red: 'Sin conexión: tu eco queda guardado en este dispositivo.',
    servidor: 'No se pudo enviar ahora: tu eco queda guardado en este dispositivo.',
    sesion: 'Tu sesión ha caducado: tu eco queda guardado en este dispositivo.'
};

async function guardarEntrada(event) {
    event.preventDefault();
    if (!diaryText || !saveEntryBtn) return;

    const texto = diaryText.value.trim();
    if (!texto) {
        mostrarEstado('Escribe algo antes de guardar tu eco.', 'error');
        diaryText.focus();
        return;
    }

    const titulo = diaryTitle ? diaryTitle.value.trim() : '';
    if (titulo.length > MAX_TITLE_LENGTH) {
        mostrarEstado(`El título no puede superar los ${MAX_TITLE_LENGTH} caracteres.`, 'error');
        if (diaryTitle) diaryTitle.focus();
        return;
    }

    clearTimeout(borradorTimeout);
    saveEntryBtn.disabled = true;
    mostrarEstado('Guardando tu eco...');

    try {
        const { status, reason, stored, message } = await sincronizacion.save({
            clientRequestId: crearIdentificador(),
            owner: cuentaActual(),
            text: texto,
            title: titulo,
            vinylId: diaryVinylPicker.getValue(),
            vinyl: diaryVinylPicker.getVinyl(),
            writtenAt: new Date().toISOString()
        });

        if (status === 'enviado') {
            await vaciarEditor();
            mostrarEstado('Eco guardado.', 'success');
            await cargarEntradas();
        } else if (status === 'pendiente' && stored) {
            await vaciarEditor();
            mostrarEstado(MOTIVOS_PENDIENTE[reason], 'success');
        } else {
            mostrarEstado(message || 'No se pudo guardar el eco. Tu texto sigue en el editor.', 'error');
            await guardarBorrador();
        }
    } catch (error) {
        mostrarEstado(error.message || 'No se pudo guardar el eco.', 'error');
    } finally {
        saveEntryBtn.disabled = false;
    }
}

async function eliminarEntrada(entrada, boton) {
    if (!entrada || !entrada._id) return;

    const confirmado = window.confirm(
        `¿Eliminar "${obtenerEtiqueta(entrada)}"? Esta acción no se puede deshacer.`
    );
    if (!confirmado) return;

    if (boton) boton.disabled = true;
    mostrarEstado('Eliminando eco...');

    try {
        if (entrada.pendiente) {
            await sincronizacion.discard(entrada._id);
        } else {
            await api.eliminarEntradaDiario(entrada._id);
        }

        if (entradaSeleccionada
            && String(entradaSeleccionada._id) === String(entrada._id)) {
            mostrarEditor();
        }

        mostrarEstado('Eco eliminado.', 'success');
        await cargarEntradas();
    } catch (error) {
        avisarDeFallo(error, 'No se pudo eliminar el eco.');
    } finally {
        if (boton) boton.disabled = false;
    }
}

async function ejecutarLogout() {
    // Para que el aviso de salida cuente también lo último que se ha escrito.
    await guardarBorrador();
    await api.logout();
}

/** Lo pendiente y el borrador se quedan en el dispositivo hasta que la misma cuenta vuelva. */
async function volverAEntrar() {
    await guardarBorrador();
    cerrarSesion();
}

window.ejecutarLogout = ejecutarLogout;

async function inicializarDiario() {
    if (!cuentaActual()) {
        window.location.href = 'index.html';
        return;
    }
    if (hayConexion()) {
        try {
            const tieneSesion = await api.checkSession();
            if (!tieneSesion) {
                window.location.href = 'index.html';
                return;
            }
        } catch (error) {
            // Si el servidor no responde se puede seguir escribiendo. La lista dirá que no ha cargado.
        }
    }

    await recuperarBorrador();
    await sincronizacion.refresh();
    await cargarEntradas();
    await sincronizar();
}

async function recuperarConexion() {
    await sincronizacion.refresh();
    if (avisoLista) await cargarEntradas();
    await sincronizar();
}

[diaryTitle, diaryText].forEach((campo) => {
    if (campo) campo.addEventListener('input', programarBorrador);
});

if (syncAction) {
    syncAction.addEventListener('click', () => accionAviso && accionAviso());
}

window.addEventListener('online', recuperarConexion);
window.addEventListener('offline', () => sincronizacion.refresh());
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') guardarBorrador();
    // El navegador no siempre avisa de que ha vuelto la red: al volver a la pestaña se reintenta.
    else if (ecosPendientes.length > 0) recuperarConexion();
});

if (diaryForm) {
    diaryForm.addEventListener('submit', guardarEntrada);
}

if (backToEditorBtn) {
    backToEditorBtn.addEventListener('click', () => {
        mostrarEditor();
    });
}

if (deleteReadingBtn) {
    deleteReadingBtn.addEventListener('click', () => {
        if (entradaSeleccionada) {
            eliminarEntrada(entradaSeleccionada, deleteReadingBtn);
        }
    });
}

document.addEventListener('DOMContentLoaded', inicializarDiario);
