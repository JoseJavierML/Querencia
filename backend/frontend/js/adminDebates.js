import { api } from './api.js';
import { createThumb, el, plural } from './dom.js';
import { formatMoment, fromMadridInput, toMadridInput } from './madridTime.js';
import { createVinylPicker } from './vinylPicker.js';

const HOUR_MS = 60 * 60 * 1000;
const STATE_LABELS = { borrador: 'Borrador', programado: 'Programado', publicado: 'Publicado' };
const STATE_CLASSES = { borrador: 'tag-self', programado: 'tag-pending', publicado: 'tag-active' };

const describeDate = ({ state, publishedAt, createdAt }) => ({
    borrador: `Escrito el ${formatMoment(createdAt)}`,
    programado: `Se publicará el ${formatMoment(publishedAt)}`,
    publicado: `Publicado el ${formatMoment(publishedAt || createdAt)}`
}[state]);

/** Debates de El Muro: borradores, programación y vista previa. `authorName` es el alias de la sesión. */
export const createDebatesPanel = ({ askConfirmation, showToast, authorName }) => {
    const $ = (id) => document.getElementById(id);
    const list = $('debatesList');
    const state = $('debatesState');
    const editor = $('debateEditor');
    const form = $('debateForm');
    const title = $('debateTitle');
    const content = $('debateContent');
    const coverUrl = $('debateCoverUrl');
    const anonymous = $('debateAnonymous');
    const schedule = $('debateDate');
    const scheduleField = $('debateDateField');
    const message = $('debateMessage');
    const saveButton = $('debateSaveBtn');
    const nowOption = $('debateNowLabel');
    const preview = $('debatePreview');

    let current = null;
    let editToken = 0;

    const getMode = () => form.elements.debateMode.value;
    const setMessage = (text, type = '') => {
        message.textContent = text;
        message.className = `form-message ${type && `is-${type}`}`.trim();
    };

    const picker = createVinylPicker({
        container: $('debatePicker'),
        label: 'Disco de El Archivo (opcional)',
        hint: 'El debate enlazará su ficha.',
        emptyMessage: 'El Archivo está vacío.',
        onChange: () => renderPreview()
    });

    // --- Vista previa ---
    const previewDate = () => {
        const mode = getMode();
        if (mode === 'borrador') return 'Sin publicar';
        if (mode === 'programar') {
            const publishedAt = fromMadridInput(schedule.value);
            return publishedAt ? formatMoment(publishedAt) : 'Elige una fecha';
        }
        return current && current.state === 'publicado' ? formatMoment(current.publishedAt || current.createdAt) : 'Hace unos instantes';
    };

    function renderPreview() {
        const vinyl = picker.getVinyl();
        const alias = current ? current.authorName || authorName : authorName;
        preview.replaceChildren(
            createThumb(coverUrl.value.trim(), 'preview-cover'),
            el('p', { className: 'preview-meta', text: `${anonymous.checked ? 'Publicado por Anónimo' : `Abierto por ${alias}`} • ${previewDate()}` }),
            el('h4', { text: title.value.trim() || 'Sin título' }),
            el('p', { className: 'preview-text', text: content.value.trim() || 'El texto aparecerá aquí.' }),
            ...(vinyl ? [el('p', { className: 'preview-vinyl', text: `${vinyl.title} — ${vinyl.artist}` })] : [])
        );
    }

    // --- Lista ---
    const buildRow = (debate) => {
        const name = `«${debate.title}»`;
        const edit = el('button', { type: 'button', className: 'btn-action', text: 'Editar', 'aria-label': `Editar ${name}` });
        edit.addEventListener('click', () => openEditor(debate));
        const remove = el('button', { type: 'button', className: 'btn-action is-danger', text: 'Eliminar', 'aria-label': `Eliminar ${name}` });
        remove.addEventListener('click', () => removeDebate(debate));
        return el('li', { className: 'content-row', dataset: { id: debate._id, state: debate.state } },
            createThumb(debate.coverImageUrl),
            el('div', { className: 'content-info' },
                el('strong', { text: debate.title }),
                el('span', { className: 'content-detail', text: `${debate.isAnonymous ? 'Anónimo' : debate.authorName || 'La Administración'} · ${describeDate(debate)}` }),
                el('div', { className: 'user-meta' }, el('span', { className: `tag ${STATE_CLASSES[debate.state]}`, text: STATE_LABELS[debate.state] }))
            ),
            el('div', { className: 'row-actions' }, edit, remove)
        );
    };

    const load = async () => {
        try {
            const debates = await api.listarDebatesAdmin();
            const count = (name) => debates.filter((debate) => debate.state === name).length;
            list.replaceChildren(...debates.map(buildRow));
            $('debatesCount').textContent = [
                plural(count('publicado'), 'publicado', 'publicados'),
                plural(count('programado'), 'programado', 'programados'),
                plural(count('borrador'), 'borrador', 'borradores')
            ].join(' · ');
            state.textContent = 'Todavía no hay ningún debate.';
            state.classList.remove('is-error');
            state.hidden = debates.length > 0;
        } catch (error) {
            state.textContent = error.message || 'No se pudieron cargar los debates.';
            state.classList.add('is-error');
            state.hidden = false;
        }
    };

    // --- Editor ---
    const syncMode = () => {
        const mode = getMode();
        const isPublic = Boolean(current && current.state === 'publicado');
        scheduleField.hidden = mode !== 'programar';
        schedule.required = mode === 'programar';
        saveButton.textContent = {
            borrador: 'Guardar borrador',
            ahora: isPublic ? 'Guardar cambios' : 'Publicar ahora',
            programar: 'Programar publicación'
        }[mode];
        renderPreview();
    };

    const closeEditor = () => {
        editToken += 1;
        editor.hidden = true;
        current = null;
    };

    const openEditor = (debate = null) => {
        editToken += 1;
        current = debate;
        form.reset();
        title.value = debate ? debate.title : '';
        content.value = debate ? debate.content : '';
        coverUrl.value = (debate && debate.coverImageUrl) || '';
        anonymous.checked = Boolean(debate && debate.isAnonymous);
        picker.setValue((debate && debate.vinyl) || null);
        nowOption.textContent = debate && debate.state === 'publicado' ? 'Publicado' : 'Publicar ahora';
        form.elements.debateMode.value = { publicado: 'ahora', programado: 'programar' }[debate && debate.state] || 'borrador';
        schedule.min = toMadridInput(Date.now());
        // Propuesta: mañana, en la próxima hora en punto.
        schedule.value = toMadridInput(debate && debate.state === 'programado'
            ? debate.publishedAt
            : Math.ceil(Date.now() / HOUR_MS) * HOUR_MS + 24 * HOUR_MS);
        $('debateEditorTitle').textContent = debate ? 'Editar debate.' : 'Debate nuevo.';
        saveButton.disabled = false;
        setMessage('');
        syncMode();
        editor.hidden = false;
        editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
        title.focus({ preventScroll: true });
    };

    const readPublication = () => {
        const mode = getMode();
        if (mode === 'borrador') return { status: 'borrador' };
        if (mode === 'ahora') return { status: 'publicado' };
        const publishedAt = fromMadridInput(schedule.value);
        return publishedAt ? { status: 'publicado', publishedAt } : null;
    };

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const publication = readPublication();
        if (!publication) {
            setMessage('Esa fecha y hora no existen en Madrid. Elige otra.', 'error');
            return;
        }
        const token = editToken;
        const editing = current;
        const debate = {
            title: title.value,
            content: content.value,
            coverImageUrl: coverUrl.value.trim(),
            isAnonymous: anonymous.checked,
            vinylId: picker.getValue(),
            ...publication
        };

        if (editing && editing.state === 'publicado' && getMode() !== 'ahora') {
            const accepted = await askConfirmation({
                title: 'Retirar de El Muro.',
                before: 'Los oyentes dejarán de ver ',
                subject: `«${editing.title}»`,
                after: getMode() === 'borrador' ? ' hasta que lo publiques de nuevo.' : ' hasta la fecha programada.',
                acceptLabel: 'Retirar'
            });
            if (!accepted || token !== editToken) return;
        }

        saveButton.disabled = true;
        setMessage('Guardando…');
        try {
            const saved = editing
                ? await api.actualizarDebateAdmin(editing._id, debate)
                : await api.crearDebateAdmin(debate);
            showToast({
                borrador: 'Borrador guardado.',
                programado: `Programado para el ${formatMoment(saved.publishedAt)}.`,
                publicado: 'El debate está en El Muro.'
            }[saved.state]);
            if (token === editToken) closeEditor();
            await load();
        } catch (error) {
            if (token !== editToken) return;
            saveButton.disabled = false;
            setMessage(error.message || 'No se pudo guardar el debate.', 'error');
        }
    });

    async function removeDebate(debate) {
        const accepted = await askConfirmation({
            title: 'Eliminar debate.',
            before: 'Vas a eliminar ',
            subject: `«${debate.title}»`,
            after: ' y sus reacciones. No se puede deshacer.',
            acceptLabel: 'Eliminar debate'
        });
        if (!accepted) return;
        try {
            await api.eliminarDebateAdmin(debate._id);
            if (current && current._id === debate._id) closeEditor();
            showToast('Debate eliminado.');
            await load();
        } catch (error) {
            showToast(error.message || 'No se pudo eliminar el debate.', 'error');
        }
    }

    form.addEventListener('input', syncMode);
    $('debateNewBtn').addEventListener('click', () => openEditor());
    $('debateCancelBtn').addEventListener('click', closeEditor);

    return { load };
};
