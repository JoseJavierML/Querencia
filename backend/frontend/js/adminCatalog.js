import { api } from './api.js';
import { createThumb, debounce, el, plural } from './dom.js';
import { createYouTubeTester, normalizeText, parseYouTubeId } from './youtubeTester.js';

const PAGE_SIZE = 30;
const UNCLASSIFIED = 'Sin clasificar';
const ISSUE_LABELS = { portada: 'Sin portada', video: 'Sin vídeo', album: 'Sin álbum', anio: 'Sin año' };

const issueLabel = (issue, disc) => {
    if (issue === 'genero') {
        return !disc.genre || disc.genre === UNCLASSIFIED ? 'Sin género' : `Género sin filtro: ${disc.genre}`;
    }
    return ISSUE_LABELS[issue] || issue;
};

const describeReferences = ({ velo = 0, diario = 0, muro = 0 }) => [
    velo && `${plural(velo, 'pista', 'pistas')} de El Velo`,
    diario && `${plural(diario, 'entrada', 'entradas')} de El Diario`,
    muro && `${plural(muro, 'debate', 'debates')} de El Muro`
].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' y $1');

/** Alta, edición y borrado de discos. `onChange` se llama cuando cambia el catálogo. */
export const createCatalogPanel = ({ askConfirmation, showToast, onChange = () => {} }) => {
    const $ = (id) => document.getElementById(id);
    const list = $('catalogList');
    const state = $('catalogState');
    const search = $('catalogSearch');
    const incompleteButton = $('catalogIncompleteBtn');
    const moreButton = $('catalogMoreBtn');
    const editor = $('discEditor');
    const form = $('discForm');
    const message = $('discMessage');
    const saveButton = $('discSaveBtn');
    const deleteButton = $('discDeleteBtn');
    const storeForm = $('storeForm');
    const storeResults = $('storeResults');
    const storeState = $('storeState');
    const duplicate = $('discDuplicate');
    const cover = $('discCoverPreview');
    const fields = {
        title: $('discTitle'),
        artist: $('discArtist'),
        album: $('discAlbum'),
        genre: $('discGenre'),
        year: $('discYear'),
        coverUrl: $('discCoverUrl'),
        youtube: $('discYoutube')
    };

    let discs = [];
    let genres = [];
    let visibleCount = PAGE_SIZE;
    let loadToken = 0;
    let storeToken = 0;
    let openToken = 0;
    let current = null;
    let references = {};
    let source = null;

    const tester = createYouTubeTester({
        frame: $('discVideoFrame'),
        status: $('discVideoStatus'),
        getDiscTitle: () => fields.title.value
    });

    const setMessage = (text, type = '') => {
        message.textContent = text;
        message.className = `form-message ${type && `is-${type}`}`.trim();
    };

    // --- Lista ---
    const buildRow = (disc) => {
        const edit = el('button', {
            type: 'button', className: 'btn-action', text: 'Editar', 'aria-label': `Editar «${disc.title}», de ${disc.artist}`
        });
        edit.addEventListener('click', () => openEditor(disc));
        return el('li', { className: 'content-row', dataset: { id: disc._id } },
            createThumb(disc.coverUrl),
            el('div', { className: 'content-info' },
                el('strong', { text: disc.title }),
                el('span', { className: 'content-detail', text: [disc.artist, disc.album, disc.year].filter(Boolean).join(' · ') }),
                el('div', { className: 'user-meta' },
                    disc.issues.includes('genero') ? null : el('span', { className: 'tag', text: disc.genre }),
                    ...disc.issues.map((issue) => el('span', { className: 'tag tag-pending', text: issueLabel(issue, disc) }))
                )
            ),
            edit
        );
    };

    const renderList = () => {
        list.replaceChildren(...discs.slice(0, visibleCount).map(buildRow));
        moreButton.hidden = discs.length <= visibleCount;
        moreButton.textContent = `Mostrar más (${discs.length - visibleCount})`;
        state.hidden = discs.length > 0;
        state.classList.remove('is-error');
        state.textContent = incompleteButton.getAttribute('aria-pressed') === 'true' && !search.value.trim()
            ? 'No queda ninguna ficha por completar.'
            : 'Ningún disco coincide con la búsqueda.';
    };

    const load = async () => {
        loadToken += 1;
        const token = loadToken;
        const onlyIncomplete = incompleteButton.getAttribute('aria-pressed') === 'true';
        try {
            const data = await api.listarDiscosAdmin({ search: search.value.trim(), onlyIncomplete });
            if (token !== loadToken) return;
            discs = data.discos;
            genres = data.generos;
            $('catalogCount').textContent = plural(data.total, 'disco', 'discos');
            incompleteButton.textContent = `Por completar (${data.porCompletar})`;
            visibleCount = PAGE_SIZE;
            renderList();
        } catch (error) {
            if (token !== loadToken) return;
            discs = [];
            renderList();
            state.textContent = error.message || 'No se pudo cargar el catálogo.';
            state.classList.add('is-error');
        }
    };

    search.addEventListener('input', debounce(load));
    incompleteButton.addEventListener('click', () => {
        const pressed = incompleteButton.getAttribute('aria-pressed') === 'true';
        incompleteButton.setAttribute('aria-pressed', String(!pressed));
        load();
    });
    moreButton.addEventListener('click', () => {
        visibleCount += PAGE_SIZE;
        renderList();
    });

    // --- Editor ---
    const renderGenres = (selected) => {
        const options = [...genres, UNCLASSIFIED];
        if (selected && !options.includes(selected)) options.push(selected);
        fields.genre.replaceChildren(...options.map((genre) => el('option', { value: genre, text: genre })));
        fields.genre.value = selected || UNCLASSIFIED;
    };

    const renderCover = () => {
        cover.replaceChildren(createThumb(fields.coverUrl.value.trim(), 'cover-large'));
    };

    const fillForm = (disc) => {
        fields.title.value = disc.title || '';
        fields.artist.value = disc.artist || '';
        fields.album.value = disc.album || '';
        fields.year.value = disc.year || '';
        fields.coverUrl.value = disc.coverUrl || '';
        renderGenres(disc.genre);
        renderCover();
    };

    const renderReferences = () => {
        const text = describeReferences(references);
        $('discReferences').textContent = text ? `En uso: ${text}.` : '';
    };

    const closeEditor = () => {
        openToken += 1;
        storeToken += 1;
        editor.hidden = true;
        current = null;
        tester.reset();
    };

    const openEditor = async (disc = null) => {
        openToken += 1;
        const token = openToken;
        storeToken += 1;
        current = disc;
        references = {};
        source = null;
        form.reset();
        storeForm.reset();
        storeResults.replaceChildren();
        storeState.textContent = '';
        duplicate.hidden = true;
        tester.reset();
        setMessage('');
        fillForm(disc || {});
        fields.youtube.value = disc && disc.youtubeVideoId ? `https://www.youtube.com/watch?v=${disc.youtubeVideoId}` : '';
        renderReferences();
        $('discEditorTitle').textContent = disc ? `Editar «${disc.title}».` : 'Disco nuevo.';
        saveButton.textContent = disc ? 'Guardar cambios' : 'Añadir a El Archivo';
        saveButton.disabled = false;
        deleteButton.hidden = !disc;
        editor.hidden = false;
        editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
        $(disc ? 'discTitle' : 'storeTerm').focus({ preventScroll: true });

        if (disc) {
            try {
                const data = await api.obtenerDiscoAdmin(disc._id);
                if (token !== openToken) return;
                references = data.referencias;
                renderReferences();
            } catch (error) {
                if (token === openToken) setMessage(error.message, 'error');
            }
        }
    };

    /** Abre un disco por su identificador, esté o no en la lista filtrada. */
    const openById = async (id) => {
        try {
            if (genres.length === 0) await load();
            const { disco } = await api.obtenerDiscoAdmin(id);
            await openEditor(disco);
        } catch (error) {
            showToast(error.message || 'No se pudo abrir el disco.', 'error');
        }
    };

    const showDuplicate = (disc, { exact = true } = {}) => {
        const open = el('button', { type: 'button', className: 'btn-action', text: 'Abrir esa ficha' });
        open.addEventListener('click', () => openById(disc._id));
        const name = `«${disc.title}», de ${disc.artist}`;
        duplicate.replaceChildren(
            el('span', { text: exact ? `${name}, ya está en El Archivo.` : `Puede que ya esté en El Archivo: ${name}.` }),
            open
        );
        duplicate.hidden = false;
    };

    // El servidor vuelve a comprobarlo al guardar; aquí se avisa antes de rellenar el resto.
    const checkDuplicate = async () => {
        const token = openToken;
        const title = fields.title.value.trim();
        const artist = fields.artist.value.trim();
        duplicate.hidden = true;
        if (!title || !artist) return;
        try {
            const { discos } = await api.listarDiscosAdmin({ search: title });
            const wanted = normalizeText(artist);
            const sameTitle = discos.filter((disc) => normalizeText(disc.title) === normalizeText(title)
                && (!current || disc._id !== current._id));
            const twin = sameTitle.find((disc) => normalizeText(disc.artist) === wanted);
            // iTunes puede acreditar a más artistas: «Bebo Valdés & Diego El Cigala» frente a «Bebo Valdés».
            const similar = twin || sameTitle.find((disc) => {
                const stored = normalizeText(disc.artist);
                return stored.includes(wanted) || wanted.includes(stored);
            });
            const unchanged = token === openToken && fields.title.value.trim() === title && fields.artist.value.trim() === artist;
            if (similar && unchanged) showDuplicate(similar, { exact: Boolean(twin) });
        } catch (error) {
            // Es solo un aviso previo: si falla, decide el servidor al guardar.
        }
    };

    fields.title.addEventListener('change', checkDuplicate);
    fields.artist.addEventListener('change', checkDuplicate);
    fields.coverUrl.addEventListener('change', renderCover);
    fields.youtube.addEventListener('input', () => tester.reset());
    $('discTestBtn').addEventListener('click', () => tester.test(fields.youtube.value));
    $('catalogNewBtn').addEventListener('click', () => openEditor());
    $('discCancelBtn').addEventListener('click', closeEditor);

    // --- iTunes ---
    const useStoreResult = (result) => {
        source = result.source;
        fillForm(result);
        setMessage('Datos de iTunes copiados. Revísalos, añade el vídeo y guarda.', 'success');
        checkDuplicate();
        fields.youtube.focus();
    };

    const buildStoreResult = (result) => {
        const button = el('button', { type: 'button', className: 'store-result' },
            createThumb(result.coverUrl),
            el('span', { className: 'content-info' },
                el('strong', { text: result.title }),
                el('span', { className: 'content-detail', text: [result.artist, result.album, result.year].filter(Boolean).join(' · ') }),
                el('span', { className: 'user-meta' },
                    el('span', {
                        className: 'tag',
                        text: result.storeGenre && result.storeGenre !== result.genre ? `${result.storeGenre} → ${result.genre}` : result.genre
                    }),
                    result.inCatalog ? el('span', { className: 'tag tag-pending', text: 'Ya está en El Archivo' }) : null
                )
            )
        );
        button.addEventListener('click', () => useStoreResult(result));
        return el('li', {}, button);
    };

    storeForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        storeToken += 1;
        const token = storeToken;
        storeResults.replaceChildren();
        storeState.className = 'form-message';
        storeState.textContent = 'Buscando en iTunes…';
        try {
            const { resultados } = await api.buscarEnItunes($('storeTerm').value.trim(), $('storeType').value);
            if (token !== storeToken) return;
            storeResults.replaceChildren(...resultados.map(buildStoreResult));
            storeState.textContent = resultados.length > 0
                ? 'Elige un resultado para copiar sus datos al formulario.'
                : 'iTunes no tiene resultados. Prueba con otras palabras o rellena la ficha a mano.';
        } catch (error) {
            if (token !== storeToken) return;
            storeState.textContent = error.message || 'No se pudo buscar en iTunes.';
            storeState.classList.add('is-error');
        }
    });

    // --- Guardar y eliminar ---
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const rawVideo = fields.youtube.value.trim();
        const videoId = parseYouTubeId(rawVideo);
        const tested = tester.getResult();
        if (videoId && tested.state === 'error' && tested.videoId === videoId) {
            const accepted = await askConfirmation({
                title: 'El vídeo no se reproduce.',
                before: 'La prueba ha fallado. Si guardas ',
                subject: fields.title.value.trim(),
                after: ' con este vídeo, no sonará en Querencia.',
                acceptLabel: 'Guardar igualmente'
            });
            if (!accepted) return;
        }

        const token = openToken;
        const disc = {
            title: fields.title.value,
            artist: fields.artist.value,
            album: fields.album.value,
            genre: fields.genre.value,
            year: fields.year.value,
            coverUrl: fields.coverUrl.value.trim(),
            youtube: videoId || rawVideo,
            source
        };
        saveButton.disabled = true;
        duplicate.hidden = true;
        setMessage('Guardando…');
        try {
            const { disco, pistasActualizadas } = current
                ? await api.actualizarDiscoAdmin(current._id, disc)
                : await api.crearDiscoAdmin(disc);
            const tracks = pistasActualizadas > 0
                ? ` También ${plural(pistasActualizadas, 'pista programada', 'pistas programadas')} en El Velo.`
                : '';
            showToast(`«${disco.title}» se ha guardado.${tracks}`);
            if (token === openToken) closeEditor();
            onChange();
            await load();
        } catch (error) {
            if (token !== openToken) return;
            saveButton.disabled = false;
            setMessage(error.message || 'No se pudo guardar el disco.', 'error');
            if (error.code === 'VINYL_DUPLICATED' && error.details.disco) showDuplicate(error.details.disco);
        }
    });

    const removeDisc = async (disc, usedIn) => {
        const usage = describeReferences(usedIn);
        const accepted = await askConfirmation({
            title: 'Eliminar disco.',
            before: 'Vas a eliminar ',
            subject: `«${disc.title}», de ${disc.artist}`,
            after: usage
                ? `. Está en uso en ${usage}: las pistas seguirán sonando, pero las entradas y los debates se quedarán sin su disco. No se puede deshacer.`
                : '. No se usa en ninguna otra vista. No se puede deshacer.',
            acceptLabel: 'Eliminar disco'
        });
        if (!accepted) return;

        try {
            await api.eliminarDiscoAdmin(disc._id, { acceptReferences: Boolean(usage) });
            showToast(`«${disc.title}» se ha eliminado de El Archivo.`);
            closeEditor();
            onChange();
            await load();
        } catch (error) {
            // Alguien lo ha enlazado desde que se abrió la ficha: se vuelve a preguntar con el dato nuevo.
            if (error.code === 'VINYL_IN_USE') {
                await removeDisc(disc, error.details.referencias);
                return;
            }
            showToast(error.message || 'No se pudo eliminar el disco.', 'error');
        }
    };
    deleteButton.addEventListener('click', () => removeDisc(current, references));

    return { load, openById };
};
