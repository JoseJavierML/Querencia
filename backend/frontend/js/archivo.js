import { api } from './api.js';
import { loadYouTubeApi } from './youtubeApi.js';
import { VINYL_MIME } from './constants.js';
import { handleFocusTrap } from './modal.js';
import {
    ALL_GENRES,
    UNPLACED,
    applyTerritories,
    buildGenreFilters,
    coverSources,
    describeCatalog,
    filterCatalog,
    getVideoId,
    isPlayable,
    mergeDisc,
    normalizeCatalog
} from './archivoCatalog.js';
import { createArchiveMap, describeDecade } from './archiveMap.js';
import { createRelatedDiscs } from './relatedDiscs.js';
import { renderGallery, renderSkeleton, setQueueButtonState } from './archivoGallery.js';
import { createTurntableDeck } from './turntableDeck.js';
import {
    SHELF_LIMIT,
    SHELF_MIME,
    createListeningQueue,
    dropIndexFromPoint,
    markDropIndex,
    ordinal,
    renderShelf
} from './listeningShelf.js';

const galleryList = document.getElementById('archiveGallery');
const genreFilters = document.getElementById('genreFilters');
const archiveSummary = document.getElementById('archiveSummary');
const emptyState = document.getElementById('emptyState');
const filterEmptyState = document.getElementById('filterEmptyState');
const filterEmptyMessage = document.getElementById('filterEmptyMessage');
const showAllBtn = document.getElementById('showAllBtn');
const errorState = document.getElementById('errorState');
const loadError = document.getElementById('loadError');
const retryBtn = document.getElementById('retryBtn');

const mapToggle = document.getElementById('mapToggle');
const mapToggleText = document.getElementById('mapToggleText');
const mapPanel = document.getElementById('archiveMap');
const mapState = document.getElementById('mapState');
const mapMessage = document.getElementById('mapMessage');
const mapRetry = document.getElementById('mapRetry');
const mapBody = document.getElementById('mapBody');

const archiveSearchForm = document.getElementById('archiveSearchForm');
const archiveSearchInput = document.getElementById('archiveSearchInput');
const archiveSearchSubmit = document.getElementById('archiveSearchSubmit');
const archiveSearchLive = document.getElementById('archiveSearchLive');
const archiveSearchLoading = document.getElementById('archiveSearchLoading');
const archiveSearchOutcome = document.getElementById('archiveSearchOutcome');
const archiveSearchKicker = document.getElementById('archiveSearchKicker');
const archiveSearchHeading = document.getElementById('archiveSearchHeading');
const archiveSearchMessage = document.getElementById('archiveSearchMessage');
const archiveSearchNote = document.getElementById('archiveSearchNote');
const archiveSearchRetry = document.getElementById('archiveSearchRetry');

const turntableDock = document.getElementById('turntableDock');
const turntable = document.getElementById('turntable');
const tonearm = document.getElementById('tonearm');
const record = document.getElementById('record');
const recordCover = document.getElementById('recordCover');
const turntableTrack = document.getElementById('turntableTrack');
const turntableTitle = document.getElementById('turntableTitle');
const turntableArtist = document.getElementById('turntableArtist');
const turntableStatus = document.getElementById('turntableStatus');
const playToggle = document.getElementById('playToggle');

const miniDeck = document.getElementById('miniDeck');
const miniLabel = document.getElementById('miniLabel');
const miniCover = document.getElementById('miniCover');
const miniTitle = document.getElementById('miniTitle');
const miniArtist = document.getElementById('miniArtist');
const miniToggle = document.getElementById('miniToggle');

const discoModal = document.getElementById('discoModal');
const discoDialog = document.getElementById('discoDialog');
const discoClose = document.getElementById('discoClose');
const discoModalTitle = document.getElementById('discoModalTitle');
const discoGenre = document.getElementById('discoGenre');
const discoArtist = document.getElementById('discoArtist');
const discoAlbum = document.getElementById('discoAlbum');
const discoCover = document.getElementById('discoCover');
const discoCoverFallback = document.getElementById('discoCoverFallback');
const discoLoading = document.getElementById('discoLoading');
const discoError = document.getElementById('discoError');
const discoRetry = document.getElementById('discoRetry');
const discoSummary = document.getElementById('discoSummary');
const discoStats = document.getElementById('discoStats');
const discoTags = document.getElementById('discoTags');
const discoPlay = document.getElementById('discoPlay');
const discoExternal = document.getElementById('discoExternal');
const discoQueue = document.getElementById('discoQueue');

const listeningShelf = document.getElementById('listeningShelf');
const shelfList = document.getElementById('shelfList');
const shelfEmpty = document.getElementById('shelfEmpty');
const shelfCount = document.getElementById('shelfCount');
const shelfStatus = document.getElementById('shelfStatus');

const PUT_LABEL = 'Poner en el tocadiscos';
const SHELF_NOTICE_MS = 4000;

const deck = createTurntableDeck({
    deck: turntableDock,
    plinth: turntable,
    arm: tonearm,
    spinners: [record, miniLabel],
    covers: [recordCover, miniCover]
});

const state = {
    discs: [],
    vinyls: new Map(),
    genre: ALL_GENRES,
    territory: '',
    decade: null,
    mapData: null,
    highlightId: null,
    loaded: false,
    dragging: false,
    dragSource: null,
    shelfDropIndex: null,
    suppressClickUntil: 0,
    modalOpener: null,
    modalVinylId: null,
    modalVinyl: null,
    detailRequestId: 0,
    previousScrollY: 0,
    deckInView: true
};

let loadRequestId = 0;
let mapRequestId = 0;
let searchRequestId = 0;
let lastSearchQuery = '';
let youtubePlayer = null;
let youtubePlayerPromise = null;
let youtubeReady = false;
let youtubeNamespace = null;
let currentVinyl = null;
let currentVideoId = '';
let playbackMode = 'idle';
let playbackRequestId = 0;
let autoplayHintTimer = null;
let progressTimer = null;
let shelfNoticeTimer = null;

const queue = createListeningQueue();

const matches = (query) => typeof window.matchMedia === 'function' && window.matchMedia(query).matches;

const idleMessage = () => (
    matches('(pointer: coarse)')
        ? `Pulsa «${PUT_LABEL}» en cualquier portada.`
        : `Arrastra una portada hasta el plato o pulsa «${PUT_LABEL}».`
);

const formatNumber = (value) => {
    const number = Number(value);
    if (!Number.isFinite(number)) return '0';
    return new Intl.NumberFormat('es-ES').format(number);
};

/* ---------- Galería ---------- */

const rememberDiscs = () => {
    state.vinyls.clear();
    state.discs.forEach((disc) => state.vinyls.set(disc._id, disc));
};

const renderFilters = () => {
    // Cada recuento cumple los demás filtros: con Cádiz elegida, los géneros cuentan discos de Cádiz.
    const counted = filterCatalog(state.discs, { territory: state.territory, decade: state.decade });
    const totals = new Map(buildGenreFilters(counted).map(({ label, total }) => [label, total]));
    const options = [{ label: 'Todo', value: ALL_GENRES, total: counted.length }]
        .concat(buildGenreFilters(state.discs).map(({ label }) => ({ label, value: label, total: totals.get(label) || 0 })));
    const hadFocus = genreFilters.contains(document.activeElement);

    const fragment = document.createDocumentFragment();
    options.forEach(({ label, value, total }) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'genre-chip';
        button.dataset.genre = value;
        button.setAttribute('aria-pressed', String(value === state.genre));

        const name = document.createElement('span');
        name.textContent = label;
        const count = document.createElement('span');
        count.className = 'genre-count';
        count.textContent = formatNumber(total);

        button.appendChild(name);
        button.appendChild(count);
        fragment.appendChild(button);
    });

    genreFilters.replaceChildren(fragment);
    if (hadFocus) {
        genreFilters.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
    }
    genreFilters.hidden = state.discs.length === 0 && state.loaded;
};

const showGalleryState = (view) => {
    emptyState.hidden = view !== 'empty';
    errorState.hidden = view !== 'error';
    filterEmptyState.hidden = view !== 'filter-empty';
    galleryList.hidden = view === 'empty' || view === 'error' || view === 'filter-empty';
};

const territoryName = () => {
    if (state.territory === UNPLACED) return 'Sin ubicar';
    const territory = state.mapData && state.mapData.territorios.find(({ id }) => id === state.territory);
    return territory ? territory.nombre : '';
};

const renderMap = () => {
    if (!state.mapData) return;
    const { genre, territory, decade } = state;
    archiveMap.update({
        forTerritories: filterCatalog(state.discs, { genre, decade }),
        forDecades: filterCatalog(state.discs, { genre, territory }),
        territory,
        decade
    });
};

const renderCatalog = () => {
    const { genre, territory, decade } = state;
    const visible = filterCatalog(state.discs, { genre, territory, decade });

    archiveSummary.textContent = describeCatalog({
        total: state.discs.length,
        visible: visible.length,
        genre,
        territory: territoryName(),
        decade: decade === null ? '' : describeDecade(decade)
    });

    renderMap();

    if (state.discs.length === 0) {
        galleryList.replaceChildren();
        showGalleryState('empty');
        renderFilters();
        return;
    }

    renderFilters();

    if (visible.length === 0) {
        galleryList.replaceChildren();
        filterEmptyMessage.textContent = 'Ningún disco de El Archivo cumple esos filtros.';
        showGalleryState('filter-empty');
        return;
    }

    renderGallery(galleryList, visible, { highlightId: state.highlightId, isQueued: queue.has });
    showGalleryState('list');
};

const setGenre = (genre) => {
    state.genre = genre || ALL_GENRES;
    renderCatalog();
};

const clearFilters = () => {
    state.genre = ALL_GENRES;
    state.territory = '';
    state.decade = null;
};

/* ---------- El Mapa ---------- */

const MAP_HASH = '#mapa';

const archiveMap = createArchiveMap({
    stage: document.getElementById('mapStage'),
    select: document.getElementById('mapTerritory'),
    timeline: document.getElementById('mapTimeline'),
    detail: document.getElementById('mapDetail'),
    note: document.getElementById('mapNote'),
    onTerritory: (territory) => {
        state.territory = territory;
        renderCatalog();
    },
    onDecade: (decade) => {
        state.decade = decade;
        renderCatalog();
    }
});

const placeDiscs = () => {
    if (!state.mapData) return;
    state.discs = applyTerritories(state.discs, state.mapData.discos);
    rememberDiscs();
};

// Necesita los dos: los discos de la galería y la procedencia que trae El Mapa.
const paintMap = () => {
    if (!state.mapData || !state.loaded) return;
    placeDiscs();
    archiveMap.setData(state.mapData);
    mapState.hidden = true;
    mapBody.hidden = false;
    // La galería solo cambia si ya había una procedencia elegida; repintarla sin motivo perdería el foco.
    if (state.territory) {
        renderCatalog();
    } else {
        renderMap();
    }
};

const loadMap = async () => {
    const requestId = ++mapRequestId;
    mapMessage.textContent = 'Abriendo El Mapa...';
    mapRetry.hidden = true;
    mapState.hidden = Boolean(state.mapData);

    try {
        const data = await api.obtenerMapa();
        if (requestId !== mapRequestId) return;
        state.mapData = data;
        paintMap();
    } catch (error) {
        // Si ya había un mapa pintado, se queda con los datos de antes.
        if (requestId !== mapRequestId || state.mapData) return;
        mapMessage.textContent = error.message || 'No se pudo abrir El Mapa.';
        mapRetry.hidden = false;
    }
};

const setMapOpen = (open) => {
    mapPanel.hidden = !open;
    mapToggle.setAttribute('aria-expanded', String(open));
    mapToggleText.textContent = open ? 'Cerrar El Mapa' : 'Abrir El Mapa';
    // La dirección recuerda si está abierto, para enlazarlo o recargar.
    window.history.replaceState(null, '', open ? MAP_HASH : window.location.pathname + window.location.search);

    if (open && !state.mapData) {
        loadMap();
    } else if (!open && (state.territory || state.decade !== null)) {
        // Cerrado, sus filtros no se ven: no pueden seguir escondiendo discos.
        state.territory = '';
        state.decade = null;
        renderCatalog();
    }
};

const loadCatalog = async () => {
    const requestId = ++loadRequestId;

    showGalleryState('list');
    renderSkeleton(galleryList, 6);
    galleryList.setAttribute('aria-busy', 'true');
    archiveSummary.textContent = 'Abriendo El Archivo...';

    try {
        const data = await api.listarCatalogoArchivo();
        if (requestId !== loadRequestId) return;

        state.discs = normalizeCatalog(data);
        rememberDiscs();
        state.loaded = true;
        paintMap();
        queue.sync(state.vinyls);
        renderShelfView();
        renderCatalog();
    } catch (error) {
        if (requestId !== loadRequestId) return;
        galleryList.replaceChildren();
        loadError.textContent = error.message || 'No se pudo consultar El Archivo.';
        showGalleryState('error');
        genreFilters.hidden = true;
        archiveSummary.textContent = 'No se pudo abrir El Archivo.';
    } finally {
        if (requestId === loadRequestId) {
            galleryList.setAttribute('aria-busy', 'false');
        }
    }
};

const findCardVinyl = (target) => {
    if (!(target instanceof Element)) return { item: null, vinyl: null };
    const item = target.closest('.sleeve-item[data-vinyl-id]');
    return { item, vinyl: item ? state.vinyls.get(item.dataset.vinylId) : null };
};

const handleGalleryClick = (event) => {
    if (Date.now() < state.suppressClickUntil) return;

    const action = event.target instanceof Element ? event.target.closest('[data-action]') : null;
    if (!action) return;

    const { vinyl } = findCardVinyl(action);
    if (!vinyl) return;

    if (action.dataset.action === 'put') {
        playVinyl(vinyl);
        return;
    }

    if (action.dataset.action === 'queue') {
        addToShelf(vinyl);
        return;
    }

    openDetail(vinyl, action);
};

/* ---------- Estante de escucha ---------- */

const describeShelfCount = (total) => {
    if (total === 0) return 'Vacío';
    return total === 1 ? '1 disco en espera' : `${total} discos en espera`;
};

const setShelfNotice = (message, tone = 'idle') => {
    clearTimeout(shelfNoticeTimer);
    shelfStatus.textContent = message;
    shelfStatus.classList.toggle('is-alert', tone === 'alert');
    if (message) {
        shelfNoticeTimer = window.setTimeout(() => {
            shelfStatus.textContent = '';
            shelfStatus.classList.remove('is-alert');
        }, SHELF_NOTICE_MS);
    }
};

// Las marcas «+» / «✓» de la galería siguen a la cola sin repintar las portadas.
const syncQueueMarks = () => {
    galleryList.querySelectorAll('.sleeve-item[data-vinyl-id]').forEach((item) => {
        const button = item.querySelector('.sleeve-queue');
        const vinyl = state.vinyls.get(item.dataset.vinylId);
        if (button && vinyl) {
            setQueueButtonState(button, vinyl.title, queue.has(vinyl._id));
        }
    });
    if (!discoModal.hidden && state.modalVinyl) {
        setDiscoQueue(state.modalVinyl);
    }
};

const renderShelfView = () => {
    const entries = queue.list();
    renderShelf(shelfList, entries);
    shelfCount.textContent = describeShelfCount(entries.length);
    shelfEmpty.textContent = matches('(pointer: coarse)')
        ? 'Pulsa + en una portada para dejarla aquí en espera.'
        : 'Arrastra aquí las portadas que quieras escuchar después.';
    syncQueueMarks();
};

const shelfItem = (vinylId) => Array.from(shelfList.children)
    .find((item) => item.dataset.vinylId === String(vinylId)) || null;

const flashShelfItem = (vinylId) => {
    const item = shelfItem(vinylId);
    if (!item) return;
    item.classList.remove('is-flash');
    void item.offsetWidth;
    item.classList.add('is-flash');
    // Solo se desplaza el estante en horizontal: la página no salta en móvil.
    if (typeof shelfList.scrollTo === 'function') {
        shelfList.scrollTo({ left: Math.max(0, item.offsetLeft - shelfList.offsetLeft - 8) });
    }
};

const addToShelf = (vinyl, position) => {
    const title = vinyl && vinyl.title ? vinyl.title : 'Este disco';
    const result = queue.add(vinyl, position);

    if (result.status === 'added') {
        renderShelfView();
        flashShelfItem(vinyl._id);
        setShelfNotice(`«${title}» espera en el estante, ${ordinal(result.index + 1)}.`);
    } else if (result.status === 'duplicate') {
        flashShelfItem(vinyl._id);
        setShelfNotice(`«${title}» ya está en el estante.`, 'alert');
    } else if (result.status === 'full') {
        setShelfNotice(`El estante admite ${SHELF_LIMIT} discos. Retira alguno para hacer sitio.`, 'alert');
    } else if (result.status === 'unplayable') {
        setShelfNotice(`«${title}» no tiene audio disponible y no puede esperar turno.`, 'alert');
    }
    return result.status;
};

// La cola guarda título, portada y vídeo, así que el disco puede sonar aunque
// el catálogo todavía no haya llegado.
const resolveVinyl = (entry) => state.vinyls.get(entry._id) || entry;

const focusShelfControl = (vinylId, action) => {
    const item = shelfItem(vinylId);
    if (!item) return;
    // Si la flecha pulsada queda desactivada (la funda llegó a un extremo),
    // el foco pasa a la flecha contraria para seguir moviéndola con el teclado.
    const opposite = { left: 'right', right: 'left' }[action];
    const candidates = [action, opposite]
        .filter(Boolean)
        .map((name) => item.querySelector(`[data-shelf-action="${name}"]`));
    const target = candidates.find((button) => button && !button.disabled)
        || item.querySelector('.shelf-control:not(:disabled)');
    if (target) target.focus();
};

const handleShelfClick = (event) => {
    if (Date.now() < state.suppressClickUntil) return;

    const action = event.target instanceof Element ? event.target.closest('[data-shelf-action]') : null;
    const item = action ? action.closest('.shelf-item') : null;
    if (!item) return;

    const entries = queue.list();
    const index = entries.findIndex((entry) => entry._id === item.dataset.vinylId);
    if (index === -1) return;
    const entry = entries[index];

    switch (action.dataset.shelfAction) {
        case 'play':
            playVinyl(resolveVinyl(entry));
            break;
        case 'left':
        case 'right': {
            const target = action.dataset.shelfAction === 'left' ? index - 1 : index + 2;
            if (!queue.move(entry._id, target)) return;
            renderShelfView();
            const position = queue.list().findIndex((candidate) => candidate._id === entry._id);
            setShelfNotice(`«${entry.title}» pasa a ser el ${ordinal(position + 1)}.`);
            focusShelfControl(entry._id, action.dataset.shelfAction);
            break;
        }
        case 'remove': {
            queue.remove(entry._id);
            renderShelfView();
            setShelfNotice(`«${entry.title}» sale del estante.`);
            const neighbour = shelfList.children[Math.min(index, shelfList.children.length - 1)];
            if (neighbour) {
                focusShelfControl(neighbour.dataset.vinylId, 'remove');
            }
            break;
        }
        default:
            break;
    }
};

const handleShelfDragStart = (event) => {
    const item = event.target instanceof Element ? event.target.closest('.shelf-item') : null;
    if (!item) return;

    state.dragging = true;
    state.dragSource = 'shelf';
    state.suppressClickUntil = Date.now() + 400;
    item.classList.add('is-dragging');
    document.body.classList.add('dragging-vinyl');

    if (event.dataTransfer) {
        // copyMove: la funda puede reordenarse en el estante o caer en el plato.
        event.dataTransfer.effectAllowed = 'copyMove';
        try {
            event.dataTransfer.setData('text/plain', item.dataset.vinylId);
            event.dataTransfer.setData(SHELF_MIME, item.dataset.vinylId);
        } catch (error) {
            // text/plain basta para identificar el disco.
        }
    }
};

const clearShelfDropMarks = () => {
    state.shelfDropIndex = null;
    listeningShelf.classList.remove('is-drag-over');
    markDropIndex(shelfList, null);
};

const handleShelfDragOver = (event) => {
    // El estante vive dentro del tocadiscos: el plato no debe tratar este arrastre.
    event.stopPropagation();
    if (!state.dragging) return;

    event.preventDefault();
    if (event.dataTransfer) {
        event.dataTransfer.dropEffect = state.dragSource === 'shelf' ? 'move' : 'copy';
    }
    deck.setDragOver(false);
    listeningShelf.classList.add('is-drag-over');

    state.shelfDropIndex = dropIndexFromPoint(shelfList, event.clientX);
    markDropIndex(shelfList, state.shelfDropIndex);
};

const handleShelfDragLeave = (event) => {
    event.stopPropagation();
    if (event.relatedTarget instanceof Node && listeningShelf.contains(event.relatedTarget)) {
        return;
    }
    clearShelfDropMarks();
};

const readDraggedId = (event) => {
    if (!event.dataTransfer) return '';
    try {
        return event.dataTransfer.getData(SHELF_MIME) || event.dataTransfer.getData('text/plain') || '';
    } catch (error) {
        return '';
    }
};

const handleShelfDrop = (event) => {
    event.stopPropagation();
    event.preventDefault();

    const source = state.dragSource;
    const position = Number.isInteger(state.shelfDropIndex) ? state.shelfDropIndex : queue.size();
    const vinylId = readDraggedId(event);
    clearShelfDropMarks();
    resetDragState(true);

    if (source === 'shelf') {
        const entry = queue.list().find((candidate) => candidate._id === vinylId);
        if (!entry || !queue.move(vinylId, position)) return;
        renderShelfView();
        const index = queue.list().findIndex((candidate) => candidate._id === vinylId);
        setShelfNotice(`«${entry.title}» pasa a ser el ${ordinal(index + 1)}.`);
        return;
    }

    const vinyl = state.vinyls.get(vinylId);
    if (!vinyl) {
        setShelfNotice('No se ha podido identificar el vinilo. Inténtalo de nuevo.', 'alert');
        return;
    }
    addToShelf(vinyl, position);
};

/* ---------- Arrastre ---------- */

const resetDragState = (suppressClick = false) => {
    state.dragging = false;
    state.dragSource = null;
    document.body.classList.remove('dragging-vinyl');
    deck.setDragOver(false);
    clearShelfDropMarks();

    document.querySelectorAll('.sleeve-item.is-dragging, .shelf-item.is-dragging').forEach((item) => {
        item.classList.remove('is-dragging');
    });

    if (suppressClick) {
        state.suppressClickUntil = Date.now() + 250;
    }
};

const handleDragStart = (event) => {
    const { item, vinyl } = findCardVinyl(event.target);
    if (!item) return;
    if (!vinyl) {
        event.preventDefault();
        return;
    }

    state.dragging = true;
    state.dragSource = 'gallery';
    state.suppressClickUntil = Date.now() + 400;
    item.classList.add('is-dragging');
    document.body.classList.add('dragging-vinyl');

    if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'copy';
        const jacket = item.querySelector('.sleeve-jacket');
        if (jacket && typeof event.dataTransfer.setDragImage === 'function') {
            event.dataTransfer.setDragImage(jacket, jacket.offsetWidth / 2, jacket.offsetHeight / 2);
        }
        try {
            event.dataTransfer.setData('text/plain', vinyl._id);
            event.dataTransfer.setData(VINYL_MIME, JSON.stringify({
                id: vinyl._id,
                videoId: vinyl.youtubeVideoId || null
            }));
        } catch (error) {
            // Algunos navegadores limitan los tipos personalizados; text/plain sigue disponible.
        }
    }
};

const handleDragEnd = () => {
    resetDragState(true);
};

const handleTurntableDragOver = (event) => {
    if (!state.dragging) return;

    event.preventDefault();
    if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'copy';
    }
    deck.setDragOver(true);
};

const handleTurntableDragLeave = (event) => {
    if (event.relatedTarget instanceof Node && turntableDock.contains(event.relatedTarget)) {
        return;
    }
    deck.setDragOver(false);
};

const handleTurntableDrop = (event) => {
    event.preventDefault();
    deck.setDragOver(false);

    let vinylId = '';

    if (event.dataTransfer) {
        try {
            vinylId = event.dataTransfer.getData('text/plain') || '';
        } catch (error) {
            vinylId = '';
        }

        if (!state.vinyls.has(vinylId)) {
            try {
                const payload = JSON.parse(event.dataTransfer.getData(VINYL_MIME));
                vinylId = payload && payload.id ? payload.id : vinylId;
            } catch (error) {
                // Se conserva el identificador de text/plain.
            }
        }
    }

    const queued = queue.list().find((entry) => entry._id === vinylId);
    const vinyl = state.vinyls.get(vinylId) || queued;
    resetDragState(true);

    if (!vinyl) {
        setTurntableMessage('No se ha podido identificar el vinilo. Inténtalo de nuevo.', 'alert');
        return;
    }

    playVinyl(vinyl);
};

/* ---------- Tocadiscos ---------- */

const setTurntableMessage = (message, tone = 'idle') => {
    turntableStatus.textContent = message;
    turntableStatus.classList.remove('is-alert', 'is-ok');
    if (tone === 'alert') {
        turntableStatus.classList.add('is-alert');
    } else if (tone === 'ok') {
        turntableStatus.classList.add('is-ok');
    }
};

const updateMiniDeck = () => {
    const wanted = Boolean(currentVinyl) && !state.deckInView && matches('(max-width: 900px)');
    miniDeck.classList.toggle('is-visible', wanted);
    miniDeck.setAttribute('aria-hidden', String(!wanted));
    miniToggle.tabIndex = wanted ? 0 : -1;
};

const stopProgressPolling = () => {
    clearInterval(progressTimer);
    progressTimer = null;
};

const readProgress = () => {
    if (!youtubePlayer || typeof youtubePlayer.getDuration !== 'function') return;
    const duration = Number(youtubePlayer.getDuration());
    const current = Number(youtubePlayer.getCurrentTime());
    if (duration > 0 && Number.isFinite(current)) {
        deck.setProgress(current / duration);
    }
};

const startProgressPolling = () => {
    stopProgressPolling();
    readProgress();
    progressTimer = window.setInterval(readProgress, 1000);
};

const setPlaybackState = (mode) => {
    const playing = mode === 'playing';
    const canPlay = Boolean(getVideoId(currentVinyl));

    playbackMode = mode;
    deck.setMode(mode);
    turntable.classList.toggle('is-playing', playing);
    miniDeck.dataset.state = mode;

    playToggle.dataset.state = mode;
    miniToggle.dataset.state = mode;
    playToggle.setAttribute('aria-pressed', String(playing));
    playToggle.disabled = !canPlay;
    miniToggle.disabled = !canPlay;

    const label = playing ? 'Pausar el vinilo' : 'Reproducir el vinilo';
    [playToggle, miniToggle].forEach((button) => {
        button.setAttribute('aria-label', label);
        button.title = label;
    });

    if (playing) {
        startProgressPolling();
    } else {
        stopProgressPolling();
    }
};

const updateTurntableRecord = (vinyl) => {
    const title = vinyl.title || 'Disco sin título';
    const artist = vinyl.artist || 'Artista desconocido';

    turntableTrack.hidden = false;
    turntableTitle.textContent = title;
    turntableArtist.textContent = artist;
    miniTitle.textContent = title;
    miniArtist.textContent = artist;
    deck.setRecord(vinyl);
    updateMiniDeck();
};

const ensureYouTubePlayer = () => {
    if (youtubeReady && youtubePlayer) {
        return Promise.resolve(youtubePlayer);
    }
    if (youtubePlayerPromise) {
        return youtubePlayerPromise;
    }

    youtubePlayerPromise = loadYouTubeApi().then((YT) => new Promise((resolve, reject) => {
        youtubeNamespace = YT;

        try {
            youtubePlayer = new YT.Player('youtubeHost', {
                width: 320,
                height: 180,
                playerVars: {
                    autoplay: 0,
                    controls: 0,
                    disablekb: 1,
                    fs: 0,
                    modestbranding: 1,
                    playsinline: 1,
                    rel: 0,
                    origin: window.location.origin
                },
                events: {
                    onReady: () => {
                        youtubeReady = true;
                        const iframe = typeof youtubePlayer.getIframe === 'function'
                            ? youtubePlayer.getIframe()
                            : null;
                        if (iframe) {
                            iframe.setAttribute('tabindex', '-1');
                            iframe.setAttribute('aria-hidden', 'true');
                        }
                        resolve(youtubePlayer);
                    },
                    onStateChange: handleYouTubeStateChange,
                    onError: handleYouTubeError
                }
            });
        } catch (error) {
            youtubePlayerPromise = null;
            reject(error);
        }
    })).catch((error) => {
        youtubePlayerPromise = null;
        throw error;
    });

    return youtubePlayerPromise;
};

const getPlayerState = () => {
    if (!youtubePlayer || typeof youtubePlayer.getPlayerState !== 'function') {
        return null;
    }
    return youtubePlayer.getPlayerState();
};

const handleYouTubeStateChange = (event) => {
    if (!youtubeNamespace) return;
    if (!currentVinyl || !getVideoId(currentVinyl)) return;

    const states = youtubeNamespace.PlayerState;

    if (event.data === states.PLAYING) {
        clearTimeout(autoplayHintTimer);
        setPlaybackState('playing');
        setTurntableMessage('Sonando en el tocadiscos.', 'ok');
        return;
    }

    if (event.data === states.PAUSED) {
        setPlaybackState('paused');
        setTurntableMessage('En pausa.', 'idle');
        return;
    }

    if (event.data === states.ENDED) {
        clearTimeout(autoplayHintTimer);
        setPlaybackState('ended');
        setTurntableMessage('El disco ha llegado a su final.', 'idle');

        // Avance automático: el primero del estante sube al plato.
        const [next] = queue.list();
        if (next) {
            setShelfNotice(`Sube al plato «${next.title}», el ${ordinal(1)} del estante.`);
            playVinyl(resolveVinyl(next));
        }
        return;
    }

    if (event.data === states.BUFFERING) {
        setTurntableMessage('Cargando el audio...', 'idle');
    }
};

const handleYouTubeError = () => {
    if (!currentVinyl || !getVideoId(currentVinyl)) return;

    clearTimeout(autoplayHintTimer);
    currentVideoId = ''; // Elegirlo otra vez lo carga de nuevo.
    setPlaybackState('idle');
    setTurntableMessage('No se pudo reproducir este vinilo. Prueba con otro disco.', 'alert');
};

const resumePlayback = () => {
    setTurntableMessage('Reanudando la escucha...', 'idle');
    youtubePlayer.playVideo();
};

// Elegir otra vez el disco del plato no lo corta: si suena no cambia nada, ni siquiera el estante,
// y si está en pausa sigue donde iba. Devuelve false cuando hay que cargarlo: es otro disco,
// aún no ha empezado, falló o ya había terminado.
const continueCurrentVinyl = (vinyl) => {
    const videoId = getVideoId(vinyl);
    if (!videoId || !youtubeReady || !youtubeNamespace || !currentVinyl) return false;
    if (currentVinyl._id !== vinyl._id || currentVideoId !== videoId) return false;

    if (playbackMode === 'playing' || getPlayerState() === youtubeNamespace.PlayerState.BUFFERING) {
        return true;
    }
    if (playbackMode === 'paused') {
        resumePlayback();
        return true;
    }
    return false;
};

const playVinyl = (vinyl) => {
    if (!vinyl || continueCurrentVinyl(vinyl)) return;

    const requestId = ++playbackRequestId;
    clearTimeout(autoplayHintTimer);

    currentVinyl = vinyl;
    updateTurntableRecord(vinyl);

    // Un disco que sube al plato deja su hueco en el estante.
    if (queue.remove(vinyl._id)) {
        renderShelfView();
    }

    const videoId = getVideoId(vinyl);
    currentVideoId = videoId;

    if (!videoId) {
        if (youtubeReady && youtubePlayer) {
            try {
                if (typeof youtubePlayer.stopVideo === 'function') {
                    youtubePlayer.stopVideo();
                } else if (typeof youtubePlayer.pauseVideo === 'function') {
                    youtubePlayer.pauseVideo();
                }
            } catch (error) {
                console.warn('No se pudo detener el vinilo anterior:', error);
            }
        }

        setPlaybackState('idle');
        setTurntableMessage('Este vinilo no tiene audio disponible. Abre su ficha para consultarlo.', 'alert');
        return;
    }

    setPlaybackState('idle');
    setTurntableMessage('Colocando el vinilo en el plato...', 'idle');

    ensureYouTubePlayer().then((player) => {
        if (requestId !== playbackRequestId) return;

        setTurntableMessage('Preparando la escucha...', 'idle');
        player.loadVideoById(videoId);
        player.playVideo();

        autoplayHintTimer = window.setTimeout(() => {
            if (requestId !== playbackRequestId || !youtubeNamespace) return;

            const playerState = getPlayerState();
            if (playerState !== youtubeNamespace.PlayerState.PLAYING
                && playerState !== youtubeNamespace.PlayerState.BUFFERING) {
                setTurntableMessage('Pulsa reproducir para escuchar el vinilo.', 'idle');
            }
        }, 2800);
    }).catch((error) => {
        if (requestId !== playbackRequestId) return;
        console.error('No se pudo preparar el reproductor de YouTube:', error);
        setPlaybackState('idle');
        setTurntableMessage('No se pudo cargar el reproductor de YouTube. Inténtalo de nuevo.', 'alert');
    });
};

const togglePlayback = () => {
    if (!currentVinyl) return;

    const videoId = getVideoId(currentVinyl);
    if (!videoId) return;

    if (!youtubeReady || !youtubePlayer || !youtubeNamespace) {
        playVinyl(currentVinyl);
        return;
    }

    const playerState = getPlayerState();
    const states = youtubeNamespace.PlayerState;

    if (playerState === states.PLAYING) {
        youtubePlayer.pauseVideo();
        return;
    }

    if (currentVideoId !== videoId) {
        currentVideoId = videoId;
        youtubePlayer.loadVideoById(videoId);
    } else if (playerState === states.ENDED) {
        youtubePlayer.seekTo(0, true);
    }

    resumePlayback();
};

/* ---------- Ficha del disco ---------- */

const cleanSummary = (summary) => {
    if (typeof summary !== 'string') return '';
    return summary
        .trim()
        .replace(/\s*Read more on Last\.fm\.?\s*$/i, '')
        .replace(/\s*Leer más en Last\.fm\.?\s*$/i, '')
        .trim();
};

const formatDuration = (rawDuration) => {
    const numeric = Number(rawDuration);
    if (!Number.isFinite(numeric) || numeric <= 0) return '';

    // La duración llega en milisegundos (p. ej. 275000 para 04:35).
    // Algunos orígenes ya la entregan en segundos; un valor superior a cuatro
    // horas en segundos es imposible para una pista, así que delata milisegundos.
    const seconds = numeric > 14400 ? numeric / 1000 : numeric;
    const total = Math.max(0, Math.round(seconds));

    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const remainingSeconds = total % 60;

    if (hours > 0) {
        return `${hours}:${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`;
    }

    return `${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`;
};

// La portada de la ficha se descarga fuera del DOM y solo se pinta cuando ha
// cargado. Cada apertura o cierre incrementa coverToken, de modo que un
// load/error tardío de un disco anterior nunca llega a la imagen visible.
let coverToken = 0;
let pendingCover = null;

const cancelPendingCover = () => {
    if (!pendingCover) return;
    pendingCover.onload = null;
    pendingCover.onerror = null;
    pendingCover.removeAttribute('src');
    pendingCover = null;
};

const clearDiscoCover = () => {
    coverToken += 1;
    cancelPendingCover();
    discoCover.hidden = true;
    discoCover.removeAttribute('src');
    discoCover.removeAttribute('srcset');
    discoCover.alt = '';
    delete discoCover.dataset.coverUrl;
    discoCoverFallback.hidden = false;
};

const showDiscoCover = (src, title) => {
    discoCover.src = src;
    discoCover.alt = title ? `Portada de ${title}` : 'Portada del disco';
    discoCover.hidden = false;
    discoCoverFallback.hidden = true;
};

// La portada de 300 px que ya muestra la galería sirve de vista previa
// instantánea mientras llega la de 600 px.
const galleryPreview = (vinylId) => {
    const item = [...galleryList.querySelectorAll('.sleeve-item')]
        .find((node) => node.dataset.vinylId === String(vinylId));
    const jacket = item && item.querySelector('.sleeve-jacket.has-cover');
    const image = jacket && jacket.querySelector('img');
    return image ? image.currentSrc || image.getAttribute('src') || '' : '';
};

const updateDiscoCover = (coverUrl, title, { preview = '' } = {}) => {
    // renderDetail vuelve a pedir la misma portada: no se reinicia la descarga.
    if (coverUrl && discoCover.dataset.coverUrl === coverUrl) return;

    clearDiscoCover();
    if (!coverUrl) return;

    const token = coverToken;
    discoCover.dataset.coverUrl = coverUrl;
    if (preview) {
        showDiscoCover(preview, title);
    }

    // Si el tamaño grande falla, se prueba una vez la versión pequeña.
    const small = coverSources(coverUrl);
    const candidates = small && small.src !== coverUrl ? [coverUrl, small.src] : [coverUrl];

    const load = (index) => {
        if (token !== coverToken || index >= candidates.length) return;
        const loader = new window.Image();
        pendingCover = loader;
        loader.onload = () => {
            if (token !== coverToken) return;
            pendingCover = null;
            showDiscoCover(candidates[index], title);
        };
        loader.onerror = () => {
            if (token !== coverToken) return;
            pendingCover = null;
            load(index + 1);
        };
        loader.src = candidates[index];
    };
    load(0);
};

const createStat = (label, value) => {
    const wrapper = document.createElement('div');
    wrapper.className = 'disco-stat';

    const term = document.createElement('dt');
    term.textContent = label;

    const description = document.createElement('dd');
    description.textContent = value;

    wrapper.appendChild(term);
    wrapper.appendChild(description);
    return wrapper;
};

const setDiscoPlay = (canPlay) => {
    discoPlay.disabled = !canPlay;
    discoPlay.textContent = canPlay ? PUT_LABEL : 'Sin audio disponible';
};

const setDiscoQueue = (vinyl) => {
    const canQueue = Boolean(getVideoId(vinyl));
    const queued = canQueue && queue.has(vinyl._id);
    discoQueue.hidden = !canQueue;
    discoQueue.disabled = queued;
    discoQueue.textContent = queued ? 'Ya está en el estante' : 'Añadir al estante';
};

const fillQuickDetail = (vinyl) => {
    const title = vinyl.title || 'Disco sin título';
    const artist = vinyl.artist || 'Artista desconocido';
    const album = vinyl.album || '';

    discoModalTitle.textContent = title;
    discoArtist.textContent = artist;
    discoGenre.textContent = vinyl.genre || 'Sin clasificar';
    discoAlbum.textContent = album;
    discoAlbum.hidden = !album;
    updateDiscoCover(vinyl.coverUrl, title, { preview: galleryPreview(vinyl._id) });
    setDiscoPlay(Boolean(getVideoId(vinyl)));
    setDiscoQueue(vinyl);
};

const resetDetailState = () => {
    discoLoading.hidden = false;
    discoError.hidden = true;
    discoError.textContent = '';
    discoRetry.hidden = true;
    discoSummary.hidden = true;
    discoSummary.textContent = '';
    discoStats.hidden = true;
    discoStats.replaceChildren();
    discoTags.hidden = true;
    discoTags.replaceChildren();
    discoExternal.hidden = true;
    discoExternal.removeAttribute('href');
    discoDialog.setAttribute('aria-busy', 'true');
};

// El enlace solo se muestra cuando lleva a la ficha del disco en Apple Music.
const isAppleMusicHost = (hostname) => /(^|\.)(music|itunes)\.apple\.com$/i.test(hostname);

const renderDetail = (disco) => {
    const title = disco.title || 'Disco sin título';
    const artist = disco.artist || 'Artista desconocido';
    const album = disco.album || '';
    const info = disco.lastFmInfo || {};

    discoModalTitle.textContent = title;
    discoArtist.textContent = artist;
    discoGenre.textContent = disco.genre || 'Sin clasificar';
    discoAlbum.textContent = album;
    discoAlbum.hidden = !album;
    updateDiscoCover(disco.coverUrl, title);

    const summary = cleanSummary(info.summary);
    discoSummary.textContent = summary || 'No hay una sinopsis disponible para este disco.';
    discoSummary.hidden = false;

    discoStats.replaceChildren();
    const stats = [];
    const listeners = Number(info.listeners);
    const playcount = Number(info.playcount);
    const duration = Number(info.duration);

    if (Number.isFinite(listeners) && listeners > 0) {
        stats.push(['Oyentes', formatNumber(listeners)]);
    }
    if (Number.isFinite(playcount) && playcount > 0) {
        stats.push(['Reproducciones', formatNumber(playcount)]);
    }
    if (Number.isFinite(duration) && duration > 0) {
        stats.push(['Duración', formatDuration(duration)]);
    }
    if (typeof info.published === 'string' && info.published.trim()) {
        stats.push(['Publicado', info.published.trim()]);
    }

    stats.forEach(([label, value]) => {
        discoStats.appendChild(createStat(label, value));
    });
    discoStats.hidden = stats.length === 0;

    const tags = Array.isArray(info.tags)
        ? info.tags.filter((tag) => typeof tag === 'string' && tag.trim())
        : [];

    discoTags.replaceChildren();
    tags.slice(0, 12).forEach((tag) => {
        const chip = document.createElement('span');
        chip.className = 'disco-tag';
        chip.textContent = tag.trim();
        discoTags.appendChild(chip);
    });
    discoTags.hidden = tags.length === 0;

    discoExternal.hidden = true;
    discoExternal.removeAttribute('href');

    if (typeof info.url === 'string') {
        try {
            const externalUrl = new URL(info.url);
            if (externalUrl.protocol === 'https:' && isAppleMusicHost(externalUrl.hostname)) {
                discoExternal.href = externalUrl.href;
                discoExternal.hidden = false;
            }
        } catch (error) {
            discoExternal.hidden = true;
        }
    }

    setDiscoPlay(isPlayable(disco));
    setDiscoQueue(disco);

    discoLoading.hidden = true;
    discoError.hidden = true;
    discoRetry.hidden = true;
    discoDialog.setAttribute('aria-busy', 'false');
};

const loadDetail = async (vinylId, requestId) => {
    try {
        const disco = await api.obtenerDiscoArchivo(vinylId);
        if (requestId !== state.detailRequestId || discoModal.hidden) return;

        state.modalVinyl = disco;
        renderDetail(disco);
    } catch (error) {
        if (requestId !== state.detailRequestId || discoModal.hidden) return;

        discoLoading.hidden = true;
        discoError.textContent = error.message || 'No se pudo consultar la ficha del disco.';
        discoError.hidden = false;
        discoRetry.hidden = false;
        discoDialog.setAttribute('aria-busy', 'false');
    }
};

const relatedDiscs = createRelatedDiscs({
    section: document.getElementById('discoRelated'),
    state: document.getElementById('relatedState'),
    retry: document.getElementById('relatedRetry'),
    body: document.getElementById('relatedBody'),
    filters: document.getElementById('relatedFilters'),
    graph: document.getElementById('relatedGraph'),
    caption: document.getElementById('relatedCaption'),
    list: document.getElementById('relatedList'),
    load: (id) => api.obtenerRelacionados(id),
    // Se salta de ficha en ficha sin cerrar: al salir, el foco vuelve a la portada del principio.
    onOpen: (disc) => openDetail(disc, state.modalOpener)
});

const openDetail = (vinyl, opener) => {
    if (!vinyl || !vinyl._id) return;

    state.modalOpener = opener || document.activeElement;
    state.previousScrollY = window.scrollY;
    state.modalVinylId = vinyl._id;
    state.modalVinyl = vinyl;
    state.detailRequestId += 1;

    const requestId = state.detailRequestId;

    fillQuickDetail(vinyl);
    resetDetailState();

    document.body.classList.add('modal-open');
    discoModal.hidden = false;
    discoDialog.scrollTop = 0;
    discoClose.focus({ preventScroll: true });

    loadDetail(vinyl._id, requestId);
    relatedDiscs.show(vinyl._id);
};

const closeDetail = ({ focusPlay = false } = {}) => {
    if (discoModal.hidden) return;

    state.detailRequestId += 1;
    relatedDiscs.cancel();
    clearDiscoCover();
    discoModal.hidden = true;
    discoDialog.setAttribute('aria-busy', 'false');
    document.body.classList.remove('modal-open');
    window.scrollTo(0, state.previousScrollY);

    const opener = state.modalOpener;
    state.modalOpener = null;
    state.modalVinyl = null;

    if (focusPlay) {
        const target = state.deckInView || !miniDeck.classList.contains('is-visible') ? playToggle : miniToggle;
        target.focus({ preventScroll: true });
    } else if (opener && typeof opener.focus === 'function' && opener.isConnected) {
        opener.focus({ preventScroll: true });
    }
};

const handleModalKeydown = (event) => {
    if (discoModal.hidden) return;

    if (event.key === 'Escape') {
        event.preventDefault();
        closeDetail();
        return;
    }

    handleFocusTrap(event, discoDialog);
};

/* ---------- Buscador ---------- */

const MAX_SEARCH_LENGTH = 200;

const SEARCH_FAILURES = {
    400: {
        kicker: 'Revisa la consulta',
        heading: 'La búsqueda no es válida.',
        fallback: 'Revisa el texto e inténtalo de nuevo.'
    },
    404: {
        kicker: 'Sin coincidencias',
        heading: 'No se encontró ese vinilo.',
        fallback: 'Prueba con otro título o con el nombre del artista.'
    },
    502: {
        kicker: 'La búsqueda se detuvo',
        heading: 'El catálogo musical no respondió.',
        fallback: 'El Archivo no pudo consultar la ficha. Puedes intentarlo de nuevo.'
    },
    503: {
        kicker: 'La búsqueda se detuvo',
        heading: 'El Archivo no puede consultar ahora.',
        fallback: 'La búsqueda externa no está disponible. Puedes intentarlo más tarde.'
    },
    504: {
        kicker: 'La búsqueda se detuvo',
        heading: 'La consulta tardó demasiado.',
        fallback: 'El catálogo musical no respondió a tiempo. Puedes intentarlo de nuevo.'
    }
};

const describeSearchOrigin = ({ created, cached, stale }) => {
    if (stale) {
        return 'Se conserva la ficha guardada: el catálogo musical no pudo actualizarla.';
    }
    if (created) {
        return 'El disco entra en El Archivo.';
    }
    if (cached) {
        return 'Este vinilo ya formaba parte de El Archivo.';
    }
    return 'El disco queda listo para consultarse en El Archivo.';
};

const setSearchBusy = (busy) => {
    archiveSearchForm.setAttribute('aria-busy', String(busy));
    archiveSearchSubmit.disabled = busy;
    archiveSearchSubmit.textContent = busy ? 'Buscando...' : 'Buscar';
};

const showSearchLoading = () => {
    archiveSearchLive.hidden = false;
    archiveSearchLoading.hidden = false;
    archiveSearchOutcome.hidden = true;
    archiveSearchNote.hidden = true;
    archiveSearchRetry.hidden = true;
    setSearchBusy(true);
};

const showSearchOutcome = ({
    kicker,
    heading,
    message,
    note = '',
    showRetry = false,
    tone = 'idle'
}) => {
    archiveSearchLive.hidden = false;
    archiveSearchLoading.hidden = true;
    archiveSearchOutcome.hidden = false;
    archiveSearchKicker.textContent = kicker;
    archiveSearchHeading.textContent = heading;
    archiveSearchMessage.textContent = message;
    archiveSearchMessage.classList.toggle('is-alert', tone === 'alert');
    setSearchBusy(false);

    if (note) {
        archiveSearchNote.hidden = false;
        archiveSearchNote.textContent = note;
    } else {
        archiveSearchNote.hidden = true;
        archiveSearchNote.textContent = '';
    }

    archiveSearchRetry.hidden = !showRetry;
};

const showSearchFailure = (error) => {
    const status = Number(error && error.status);
    const known = SEARCH_FAILURES[status] || {
        kicker: 'La búsqueda se detuvo',
        heading: 'No se pudo completar la búsqueda.',
        fallback: 'Ha ocurrido un error al consultar El Archivo.'
    };
    const backendMessage = error && typeof error.message === 'string'
        ? error.message.trim()
        : '';
    const isNetworkFailure = !status && /failed to fetch|networkerror|load failed/i.test(backendMessage);
    // Un 503 es un problema de configuración del servidor: su detalle no se
    // enseña al usuario, que solo necesita saber que puede volver a intentarlo.
    const hideBackendDetail = status === 503;
    let message = known.fallback;
    if (isNetworkFailure) {
        message = 'No se pudo contactar con El Archivo. Comprueba la conexión e inténtalo de nuevo.';
    } else if (!hideBackendDetail && backendMessage && `${backendMessage.replace(/\.$/, '')}.` !== known.heading) {
        message = backendMessage;
    }

    showSearchOutcome({
        kicker: known.kicker,
        heading: known.heading,
        message,
        showRetry: true,
        tone: 'alert'
    });
    archiveSearchRetry.focus();
};

// El disco encontrado se incorpora a la galería en su sitio alfabético y se
// resalta; si el filtro activo lo ocultaría, se vuelve a mostrar todo.
const revealInGallery = (disc) => {
    state.discs = mergeDisc(state.discs, disc);
    rememberDiscs();
    placeDiscs();
    state.highlightId = disc._id;
    if (!filterCatalog(state.discs, state).some(({ _id }) => _id === disc._id)) {
        clearFilters();
    }
    renderCatalog();
    // Si el disco es nuevo, su procedencia la dice el servidor.
    if (state.mapData && !state.mapData.discos.some(({ _id }) => _id === disc._id)) {
        loadMap();
    }

    const card = Array.from(galleryList.children).find((item) => item.dataset.vinylId === disc._id);
    if (!card) return null;

    card.scrollIntoView({
        block: 'center',
        behavior: matches('(prefers-reduced-motion: reduce)') ? 'auto' : 'smooth'
    });
    return card;
};

const runSearch = async (rawQuery) => {
    const query = typeof rawQuery === 'string' ? rawQuery.trim() : '';

    if (!query) {
        searchRequestId += 1;
        archiveSearchInput.setAttribute('aria-invalid', 'true');
        showSearchOutcome({
            kicker: 'La búsqueda espera un texto',
            heading: 'Escribe qué disco quieres encontrar.',
            message: 'Indica un título, un artista o una frase.',
            tone: 'alert'
        });
        archiveSearchInput.focus();
        return;
    }

    if (query.length > MAX_SEARCH_LENGTH) {
        searchRequestId += 1;
        archiveSearchInput.setAttribute('aria-invalid', 'true');
        showSearchOutcome({
            kicker: 'Revisa la consulta',
            heading: 'La búsqueda no es válida.',
            message: `La búsqueda no puede superar los ${MAX_SEARCH_LENGTH} caracteres.`,
            tone: 'alert'
        });
        archiveSearchInput.focus();
        return;
    }

    archiveSearchInput.removeAttribute('aria-invalid');
    lastSearchQuery = query;

    const requestId = ++searchRequestId;
    showSearchLoading();

    try {
        const data = await api.buscarArchivo({ query });
        if (requestId !== searchRequestId) return;

        const disco = data && data.disco;
        if (!disco || !disco._id) {
            showSearchFailure({
                status: 502,
                message: 'La búsqueda no devolvió un disco utilizable.'
            });
            return;
        }

        disco._id = String(disco._id);

        showSearchOutcome({
            kicker: 'Resultado de la búsqueda',
            heading: disco.title || 'Disco sin título',
            message: disco.artist || 'Artista desconocido',
            note: `${describeSearchOrigin(data)} Lo tienes resaltado en la galería.`
        });

        const card = revealInGallery(disco);
        const sleeve = card && card.querySelector('.sleeve');
        if (sleeve) {
            sleeve.focus({ preventScroll: true });
        }
    } catch (error) {
        if (requestId !== searchRequestId) return;
        showSearchFailure(error);
    } finally {
        if (requestId === searchRequestId) {
            setSearchBusy(false);
        }
    }
};

/* ---------- Arranque ---------- */

// En escritorio, la columna del tocadiscos acompaña el desplazamiento. Si con
// el estante no cabe en la ventana, se fija por su borde inferior (top negativo)
// para que nunca quede cortada.
const DECK_STICKY_TOP = 106;
const DECK_BOTTOM_GAP = 16;

const fitStickyDeck = () => {
    const available = window.innerHeight - turntableDock.offsetHeight - DECK_BOTTOM_GAP;
    turntableDock.style.setProperty('--deck-top', `${Math.min(DECK_STICKY_TOP, available)}px`);
};

const observeDeckSize = () => {
    fitStickyDeck();
    window.addEventListener('resize', fitStickyDeck, { passive: true });
    if (typeof window.ResizeObserver === 'function') {
        new ResizeObserver(fitStickyDeck).observe(turntableDock);
    }
};

const observeDeck = () => {
    if (typeof window.IntersectionObserver !== 'function') return;

    const observer = new IntersectionObserver(([entry]) => {
        state.deckInView = entry.isIntersecting;
        updateMiniDeck();
    }, { threshold: 0.25 });
    observer.observe(turntable);
    window.addEventListener('resize', updateMiniDeck, { passive: true });
};

const initArchivoPage = () => {
    genreFilters.addEventListener('click', (event) => {
        const chip = event.target instanceof Element ? event.target.closest('.genre-chip') : null;
        if (!chip || chip.dataset.genre === state.genre) return;
        setGenre(chip.dataset.genre);
    });

    showAllBtn.addEventListener('click', () => {
        clearFilters();
        renderCatalog();
    });
    mapToggle.addEventListener('click', () => setMapOpen(mapPanel.hidden));
    mapRetry.addEventListener('click', loadMap);
    retryBtn.addEventListener('click', () => loadCatalog());

    archiveSearchForm.addEventListener('submit', (event) => {
        event.preventDefault();
        runSearch(archiveSearchInput.value);
    });

    archiveSearchRetry.addEventListener('click', () => {
        if (!lastSearchQuery) {
            archiveSearchInput.focus();
            return;
        }
        archiveSearchInput.value = lastSearchQuery;
        runSearch(lastSearchQuery);
    });

    archiveSearchInput.addEventListener('input', () => {
        if (archiveSearchInput.value.trim()) {
            archiveSearchInput.removeAttribute('aria-invalid');
        }
    });

    galleryList.addEventListener('click', handleGalleryClick);
    galleryList.addEventListener('dragstart', handleDragStart);
    document.addEventListener('dragend', handleDragEnd);

    turntableDock.addEventListener('dragenter', handleTurntableDragOver);
    turntableDock.addEventListener('dragover', handleTurntableDragOver);
    turntableDock.addEventListener('dragleave', handleTurntableDragLeave);
    turntableDock.addEventListener('drop', handleTurntableDrop);

    shelfList.addEventListener('click', handleShelfClick);
    shelfList.addEventListener('dragstart', handleShelfDragStart);
    listeningShelf.addEventListener('dragenter', handleShelfDragOver);
    listeningShelf.addEventListener('dragover', handleShelfDragOver);
    listeningShelf.addEventListener('dragleave', handleShelfDragLeave);
    listeningShelf.addEventListener('drop', handleShelfDrop);

    playToggle.addEventListener('click', togglePlayback);
    miniToggle.addEventListener('click', togglePlayback);

    discoClose.addEventListener('click', () => closeDetail());
    discoModal.addEventListener('click', (event) => {
        if (event.target instanceof Element && event.target.closest('[data-close-detail]')) {
            closeDetail();
        }
    });

    discoRetry.addEventListener('click', () => {
        if (!state.modalVinylId) return;

        state.detailRequestId += 1;
        const requestId = state.detailRequestId;
        discoRetry.hidden = true;
        discoError.hidden = true;
        discoLoading.hidden = false;
        discoDialog.setAttribute('aria-busy', 'true');
        discoClose.focus({ preventScroll: true });

        loadDetail(state.modalVinylId, requestId);
    });

    discoQueue.addEventListener('click', () => {
        if (!state.modalVinyl) return;
        addToShelf(state.modalVinyl);
        setDiscoQueue(state.modalVinyl);
    });

    discoPlay.addEventListener('click', () => {
        if (!state.modalVinyl) return;
        const vinyl = state.modalVinyl;
        if (!getVideoId(vinyl)) return;

        playVinyl(vinyl);
        closeDetail({ focusPlay: true });
    });

    document.addEventListener('keydown', handleModalKeydown);
    setPlaybackState('idle');
    setTurntableMessage(idleMessage(), 'idle');
    observeDeck();
    observeDeckSize();
    updateMiniDeck();
    renderShelfView();

    loadCatalog();
    if (window.location.hash === MAP_HASH) {
        setMapOpen(true);
        mapPanel.scrollIntoView();
    }
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initArchivoPage, { once: true });
} else {
    initArchivoPage();
}
