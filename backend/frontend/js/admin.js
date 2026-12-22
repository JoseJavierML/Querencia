import { obtenerUsuarioActual } from './auth.js';
import { api } from './api.js';
import { createVinylPicker } from './vinylPicker.js';
import { TIME_ZONE } from './constants.js';
import { handleFocusTrap } from './modal.js';

const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
const TOAST_DURATION_MS = 4200;

const STATUS_LABELS = {
    today: 'Hoy',
    future: 'Programada',
    past: 'Pasada'
};

const ROLE_LABELS = {
    admin: 'Administrador',
    usuario: 'Oyente'
};

const ACCOUNT_LABELS = {
    activo: 'Verificado',
    pendiente: 'Sin verificar'
};

const buildYouTubeUrl = (videoId) => {
    const id = String(videoId || '').trim();
    return YOUTUBE_ID_PATTERN.test(id)
        ? `https://www.youtube.com/watch?v=${id}`
        : '';
};

const getTodayKey = () => {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(new Date());

    const pick = (type) => parts.find((part) => part.type === type).value;
    return `${pick('year')}-${pick('month')}-${pick('day')}`;
};

const formatTrackDate = (releaseDate) => {
    const date = new Date(releaseDate);
    if (Number.isNaN(date.getTime())) {
        return 'Fecha sin definir';
    }

    return date.toLocaleDateString('es-ES', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC'
    });
};

const plural = (count, singular, pluralForm) => `${count} ${count === 1 ? singular : pluralForm}`;

const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

export const roleLabel = (role) => ROLE_LABELS[role] || ROLE_LABELS.usuario;
export const accountLabel = (status) => ACCOUNT_LABELS[status] || ACCOUNT_LABELS.pendiente;

export const summarizeUsers = (users) => ({
    total: users.length,
    admins: users.filter((user) => user.role === 'admin').length,
    pending: users.filter((user) => user.status !== 'activo').length
});

export const filterUsers = (users, query) => {
    const needle = String(query || '').trim().toLowerCase();
    if (!needle) {
        return users;
    }

    return users.filter((user) => [user.email, roleLabel(user.role), accountLabel(user.status)]
        .some((value) => String(value || '').toLowerCase().includes(needle)));
};

function initAdminPage() {
    const $ = (id) => document.getElementById(id);

    const adminGate = $('adminGate');
    const adminGateText = $('adminGateText');
    const adminContent = $('adminContent');
    const usersList = $('usersList');

    if (!adminContent || !usersList) {
        return;
    }

    const currentUser = obtenerUsuarioActual();
    if (!currentUser) {
        window.location.href = 'index.html';
        return;
    }

    const currentEmail = normalizeEmail(currentUser.email);
    const metrics = {
        users: $('metricUsers'),
        admins: $('metricAdmins'),
        pending: $('metricPending'),
        queue: $('metricQueue')
    };

    // --- Avisos ---
    const toast = $('adminToast');
    let toastTimer = null;

    const showToast = (message, type = 'success') => {
        toast.textContent = message;
        toast.classList.toggle('is-error', type === 'error');
        toast.hidden = false;
        window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => {
            toast.hidden = true;
        }, TOAST_DURATION_MS);
    };

    const showGate = (title, message) => {
        adminContent.hidden = true;
        adminGate.hidden = false;
        $('adminGateTitle').textContent = title;
        adminGateText.textContent = message;
    };

    // --- Confirmación integrada para acciones destructivas ---
    const confirmModal = $('confirmModal');
    const confirmDialog = confirmModal.querySelector('[role="alertdialog"]');
    const confirmTitle = $('confirmTitle');
    const confirmText = $('confirmText');
    const confirmAcceptBtn = $('confirmAcceptBtn');
    const confirmCancelBtn = $('confirmCancelBtn');
    let confirmResolver = null;
    let confirmReturnFocus = null;

    const closeConfirm = (accepted) => {
        if (confirmModal.hidden) {
            return;
        }
        confirmModal.hidden = true;
        document.body.classList.remove('admin-modal-open');
        const resolve = confirmResolver;
        confirmResolver = null;
        if (confirmReturnFocus && document.contains(confirmReturnFocus)) {
            confirmReturnFocus.focus();
        }
        if (resolve) {
            resolve(accepted);
        }
    };

    const askConfirmation = ({ title, before, subject, after, acceptLabel }) => new Promise((resolve) => {
        confirmResolver = resolve;
        confirmReturnFocus = document.activeElement;
        confirmTitle.textContent = title;
        const strong = document.createElement('strong');
        strong.textContent = subject;
        confirmText.replaceChildren(before, strong, after);
        confirmAcceptBtn.textContent = acceptLabel;
        confirmAcceptBtn.disabled = false;
        confirmModal.hidden = false;
        document.body.classList.add('admin-modal-open');
        confirmCancelBtn.focus();
    });

    confirmModal.querySelectorAll('[data-confirm-dismiss]').forEach((element) => {
        element.addEventListener('click', () => closeConfirm(false));
    });
    confirmAcceptBtn.addEventListener('click', () => closeConfirm(true));
    confirmModal.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            closeConfirm(false);
            return;
        }
        handleFocusTrap(event, confirmDialog);
    });

    // --- Oyentes ---
    const usersState = $('usersState');
    const usersStateText = $('usersStateText');
    const usersRetryBtn = $('usersRetryBtn');
    const usersCount = $('usersCount');
    const userSearchInput = $('userSearchInput');
    let users = [];

    const setUsersState = (message, { error = false, retry = false } = {}) => {
        usersState.hidden = !message;
        usersStateText.textContent = message || '';
        usersState.classList.toggle('is-error', error);
        usersRetryBtn.hidden = !retry;
    };

    const updateUserMetrics = () => {
        const summary = summarizeUsers(users);
        metrics.users.textContent = String(summary.total);
        metrics.admins.textContent = String(summary.admins);
        metrics.pending.textContent = String(summary.pending);
        usersCount.textContent = plural(summary.total, 'cuenta', 'cuentas');
    };

    const createTag = (text, className) => {
        const tag = document.createElement('span');
        tag.className = `tag ${className}`;
        tag.textContent = text;
        return tag;
    };

    const buildUserRow = (user) => {
        const email = user.email || '';
        const isSelf = normalizeEmail(email) === currentEmail;

        const row = document.createElement('li');
        row.className = 'user-row';
        row.dataset.email = email;

        const avatar = document.createElement('span');
        avatar.className = 'user-avatar';
        avatar.setAttribute('aria-hidden', 'true');
        avatar.textContent = (email.charAt(0) || '?').toUpperCase();

        const info = document.createElement('div');
        const emailLabel = document.createElement('span');
        emailLabel.className = 'user-email';
        emailLabel.textContent = email;
        const meta = document.createElement('div');
        meta.className = 'user-meta';
        meta.append(
            createTag(roleLabel(user.role), user.role === 'admin' ? 'tag-admin' : 'tag-role'),
            createTag(accountLabel(user.status), user.status === 'activo' ? 'tag-active' : 'tag-pending')
        );
        if (isSelf) {
            meta.append(createTag('Tu cuenta', 'tag-self'));
        }
        info.append(emailLabel, meta);

        const actions = document.createElement('div');
        actions.className = 'user-actions';
        if (!isSelf) {
            const deleteButton = document.createElement('button');
            deleteButton.type = 'button';
            deleteButton.className = 'btn-action is-danger';
            deleteButton.textContent = 'Eliminar';
            deleteButton.setAttribute('aria-label', `Eliminar la cuenta ${email}`);
            deleteButton.addEventListener('click', () => deleteUser(email, deleteButton, user.role === 'admin'));
            actions.append(deleteButton);
        }

        row.append(avatar, info, actions);
        return row;
    };

    const renderUsers = () => {
        const visible = filterUsers(users, userSearchInput.value);
        usersList.replaceChildren(...visible.map(buildUserRow));

        if (users.length === 0) {
            setUsersState('Todavía no hay oyentes registrados.');
        } else if (visible.length === 0) {
            setUsersState('Ningún oyente coincide con la búsqueda.');
        } else {
            setUsersState('');
        }

        if (userSearchInput.value.trim() && users.length > 0) {
            usersCount.textContent = `${visible.length} de ${plural(users.length, 'cuenta', 'cuentas')}`;
        } else {
            updateUserMetrics();
        }
    };

    const loadUsers = async () => {
        usersList.replaceChildren();
        setUsersState('Cargando oyentes…');
        usersCount.textContent = 'Cargando…';

        try {
            const data = await api.listarUsuarios();
            users = Array.isArray(data) ? data : [];
            updateUserMetrics();
            renderUsers();
        } catch (error) {
            users = [];
            usersCount.textContent = 'Sin datos';
            setUsersState(error.message || 'No se pudo cargar la lista de oyentes.', { error: true, retry: true });
        }
    };

    async function deleteUser(email, button, isAdminAccount = false) {
        const accepted = await askConfirmation(isAdminAccount
            ? {
                title: 'Eliminar administrador.',
                before: 'Vas a eliminar a un administrador: ',
                subject: email,
                after: '. Perderá el acceso al panel y a Querencia, y esta acción no se puede deshacer.',
                acceptLabel: 'Eliminar administrador'
            }
            : {
                title: 'Eliminar oyente.',
                before: 'Vas a eliminar la cuenta ',
                subject: email,
                after: '. Perderá el acceso a Querencia y esta acción no se puede deshacer.',
                acceptLabel: 'Eliminar cuenta'
            });

        if (!accepted) {
            return;
        }

        button.disabled = true;
        try {
            await api.eliminarUsuario(email);
            users = users.filter((user) => normalizeEmail(user.email) !== normalizeEmail(email));
            updateUserMetrics();
            renderUsers();
            showToast(`La cuenta ${email} se ha eliminado.`);
        } catch (error) {
            button.disabled = false;
            showToast(error.message || 'No se pudo eliminar la cuenta.', 'error');
        }
    }

    userSearchInput.addEventListener('input', renderUsers);
    usersRetryBtn.addEventListener('click', loadUsers);

    // --- La cola de El Velo ---
    const veloForm = $('veloTrackForm');
    const veloTrackId = $('veloTrackId');
    const veloReleaseDate = $('veloReleaseDate');
    const veloTitle = $('veloTitle');
    const veloArtist = $('veloArtist');
    const veloAudioUrl = $('veloAudioUrl');
    const veloCoverUrl = $('veloCoverUrl');
    const veloSubmitBtn = $('veloSubmitBtn');
    const veloCancelEditBtn = $('veloCancelEditBtn');
    const veloFormMessage = $('veloFormMessage');
    const veloTracksBody = $('veloTracksBody');
    const veloQueueStatus = $('veloQueueStatus');
    const veloQueueFooter = $('veloQueueFooter');
    const veloRetryBtn = $('veloRetryBtn');

    veloReleaseDate.min = getTodayKey();

    const veloVinylFields = [veloTitle, veloArtist, veloAudioUrl, veloCoverUrl];

    const setVeloVinylFieldsLocked = (locked) => {
        veloVinylFields.forEach((field) => {
            field.readOnly = locked;
            field.setAttribute('aria-readonly', String(locked));
        });
    };

    const applyVinylToVeloForm = (vinyl) => {
        if (!vinyl) {
            veloVinylFields.forEach((field) => { field.value = ''; });
            setVeloVinylFieldsLocked(false);
            return;
        }

        // El catálogo aún no ha resuelto el ID: conservamos lo que haya escrito
        // el administrador y esperamos a que lleguen los datos oficiales.
        if (vinyl.isPlaceholder) {
            setVeloVinylFieldsLocked(false);
            return;
        }

        veloTitle.value = vinyl.title || '';
        veloArtist.value = vinyl.artist || '';
        veloCoverUrl.value = vinyl.coverUrl || '';
        veloAudioUrl.value = buildYouTubeUrl(vinyl.youtubeVideoId);
        setVeloVinylFieldsLocked(true);
    };

    const veloVinylPicker = createVinylPicker({
        container: $('veloVinylPicker'),
        label: 'Vinilo de El Archivo (opcional)',
        hint: 'Enlaza la pista velada con su ficha oficial de El Archivo.',
        emptyMessage: 'El Archivo aún está vacío. Busca discos en su sección para enlazarlos aquí.',
        onChange: applyVinylToVeloForm
    });

    const setVeloMessage = (message, type = '') => {
        veloFormMessage.textContent = message;
        veloFormMessage.classList.toggle('is-error', type === 'error');
        veloFormMessage.classList.toggle('is-success', type === 'success');
    };

    const resetVeloForm = () => {
        veloForm.reset();
        veloTrackId.value = '';
        veloReleaseDate.min = getTodayKey();
        if (veloVinylPicker) veloVinylPicker.clear();
        setVeloVinylFieldsLocked(false);
        veloSubmitBtn.textContent = 'Programar pista';
        veloSubmitBtn.disabled = false;
        veloCancelEditBtn.hidden = true;
        setVeloMessage('');
    };

    const updateQueueSummary = (tracks) => {
        const activeCount = tracks.filter((track) => track.status !== 'past').length;
        const reflectionTotal = tracks.reduce((total, track) => total + (track.reflectionCount || 0), 0);

        metrics.queue.textContent = String(activeCount);
        veloQueueStatus.textContent = `${plural(tracks.length, 'pista', 'pistas')} en la cola`;
        veloQueueFooter.textContent = `${plural(activeCount, 'pista activa o futura', 'pistas activas o futuras')} · ${plural(reflectionTotal, 'reflexión', 'reflexiones')}`;
        veloRetryBtn.hidden = true;
    };

    const renderEmptyQueue = (message) => {
        const row = document.createElement('tr');
        row.className = 'queue-empty-row';
        const cell = document.createElement('td');
        cell.colSpan = 6;
        cell.className = 'queue-empty';
        cell.textContent = message;
        row.appendChild(cell);
        veloTracksBody.replaceChildren(row);
    };

    let draggedRow = null;
    let orderBeforeDrag = [];
    let dropCommitted = false;
    let isSavingOrder = false;
    let veloTracksById = new Map();

    const getFutureRows = () => Array.from(
        veloTracksBody.querySelectorAll('tr[data-status="future"]')
    );

    const cleanupDragState = () => {
        if (draggedRow) {
            draggedRow.classList.remove('is-dragging');
        }
        draggedRow = null;
        orderBeforeDrag = [];
        dropCommitted = false;
    };

    const restoreFutureRows = (orderedIds) => {
        orderedIds.forEach((trackId) => {
            const row = veloTracksBody.querySelector(`tr[data-track-id="${trackId}"]`);
            if (row) {
                veloTracksBody.appendChild(row);
            }
        });
    };

    const positionDraggedRow = (targetRow, clientY) => {
        if (!draggedRow || !targetRow || targetRow === draggedRow) {
            return;
        }

        const rect = targetRow.getBoundingClientRect();
        const insertAfter = clientY > rect.top + (rect.height / 2);
        const referenceNode = insertAfter ? targetRow.nextElementSibling : targetRow;

        if (referenceNode === draggedRow || draggedRow.nextElementSibling === referenceNode) {
            return;
        }

        veloTracksBody.insertBefore(draggedRow, referenceNode);
    };

    const applyReorderedDates = (tracks) => {
        veloTracksById = new Map(tracks.map((track) => [String(track._id), track]));

        getFutureRows().forEach((row) => {
            const track = veloTracksById.get(row.dataset.trackId);
            const dateCell = row.querySelector('.release-date-cell');
            if (track && dateCell) {
                dateCell.textContent = formatTrackDate(track.releaseDate);
            }
        });
    };

    const handleDragStart = (event) => {
        const row = event.currentTarget;

        if (isSavingOrder || row.dataset.status !== 'future') {
            event.preventDefault();
            return;
        }

        draggedRow = row;
        orderBeforeDrag = getFutureRows().map((futureRow) => futureRow.dataset.trackId);
        dropCommitted = false;
        row.classList.add('is-dragging');

        if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', row.dataset.trackId);
        }
    };

    const getFutureRowFromEvent = (event) => {
        const target = event.target instanceof Element
            ? event.target.closest('tr[data-status="future"]')
            : null;

        return target && veloTracksBody.contains(target) ? target : null;
    };

    const handleDragOver = (event) => {
        if (!draggedRow) {
            return;
        }

        // Sin cancelar dragover, el navegador invalida el drop y la fila vuelve sola.
        event.preventDefault();
        if (event.dataTransfer) {
            event.dataTransfer.dropEffect = 'move';
        }

        const targetRow = getFutureRowFromEvent(event);
        if (targetRow) {
            positionDraggedRow(targetRow, event.clientY);
        }
    };

    const handleDrop = async (event) => {
        if (!draggedRow) {
            return;
        }

        event.preventDefault();
        if (event.dataTransfer) {
            event.dataTransfer.dropEffect = 'move';
        }

        // La fila queda insertada en su posición definitiva antes de persistir.
        const targetRow = getFutureRowFromEvent(event);
        if (targetRow) {
            positionDraggedRow(targetRow, event.clientY);
        }

        const previousOrder = [...orderBeforeDrag];
        const orderedIds = getFutureRows().map((row) => row.dataset.trackId);
        const changed = orderedIds.some((trackId, index) => trackId !== previousOrder[index]);

        if (!changed) {
            return;
        }

        dropCommitted = true;
        isSavingOrder = true;
        veloQueueStatus.textContent = 'Guardando el orden…';

        try {
            const tracks = await api.reordenarPistasVelo(orderedIds);
            const queue = Array.isArray(tracks) ? tracks : [];
            applyReorderedDates(queue);
            updateQueueSummary(queue);
            showToast('Orden de la cola actualizado.');
        } catch (error) {
            restoreFutureRows(previousOrder);
            veloQueueStatus.textContent = 'Error al reordenar';
            showToast(error.message || 'No se pudo guardar el nuevo orden.', 'error');
        } finally {
            isSavingOrder = false;
            cleanupDragState();
        }
    };

    const handleDragEnd = () => {
        if (!dropCommitted) {
            restoreFutureRows(orderBeforeDrag);
        }
        cleanupDragState();
    };

    veloTracksBody.addEventListener('dragover', handleDragOver);
    veloTracksBody.addEventListener('drop', handleDrop);

    const createCell = (className, content) => {
        const cell = document.createElement('td');
        cell.className = className;
        if (typeof content === 'string') {
            cell.textContent = content;
        } else if (content) {
            cell.appendChild(content);
        }
        return cell;
    };

    const createDragHandle = () => {
        const handle = document.createElement('span');
        handle.className = 'drag-handle';
        handle.title = 'Arrastrar para reordenar';
        handle.setAttribute('aria-hidden', 'true');
        handle.innerHTML = `
            <svg viewBox="0 0 12 20">
                <circle cx="4" cy="4" r="1.3"></circle>
                <circle cx="8" cy="4" r="1.3"></circle>
                <circle cx="4" cy="10" r="1.3"></circle>
                <circle cx="8" cy="10" r="1.3"></circle>
                <circle cx="4" cy="16" r="1.3"></circle>
                <circle cx="8" cy="16" r="1.3"></circle>
            </svg>
        `;
        return handle;
    };

    const renderVeloTracks = (tracks) => {
        if (!Array.isArray(tracks) || tracks.length === 0) {
            renderEmptyQueue('No hay pistas programadas. Usa el formulario para programar la primera.');
            return;
        }

        veloTracksById = new Map(tracks.map((track) => [String(track._id), track]));
        const canReorder = tracks.filter((track) => track.status === 'future').length > 1;

        const rows = tracks.map((track) => {
            const row = document.createElement('tr');
            row.dataset.trackId = track._id;
            row.dataset.status = track.status;

            let dragContent;
            if (track.status === 'future' && canReorder) {
                row.draggable = true;
                row.classList.add('is-draggable');
                row.addEventListener('dragstart', handleDragStart);
                row.addEventListener('dragend', handleDragEnd);
                dragContent = createDragHandle();
            } else {
                dragContent = document.createElement('span');
                dragContent.className = 'drag-locked';
                dragContent.textContent = '—';
                dragContent.setAttribute('aria-hidden', 'true');
            }

            const trackInfo = document.createDocumentFragment();
            const trackTitle = document.createElement('strong');
            trackTitle.textContent = track.title;
            const trackArtist = document.createElement('span');
            trackArtist.textContent = track.artist;
            trackInfo.append(trackTitle, trackArtist);

            const reflectionsCell = createCell('reflections-cell', String(track.reflectionCount || 0));
            reflectionsCell.dataset.label = 'Reflexiones';

            const statusKey = STATUS_LABELS[track.status] ? track.status : 'future';
            const status = document.createElement('span');
            status.className = `status-badge status-${statusKey}`;
            status.textContent = STATUS_LABELS[statusKey];

            let action;
            if (track.status === 'past') {
                action = document.createElement('span');
                action.className = 'pill';
                action.textContent = 'Histórica';
            } else {
                action = document.createElement('button');
                action.type = 'button';
                action.className = 'btn-action';
                action.textContent = 'Editar';
                action.setAttribute('aria-label', `Editar la pista del ${formatTrackDate(track.releaseDate)}`);
                action.addEventListener('click', () => {
                    startEditingTrack(veloTracksById.get(String(track._id)) || track);
                });
            }

            row.append(
                createCell('drag-cell', dragContent),
                createCell('release-date-cell', formatTrackDate(track.releaseDate)),
                createCell('track-cell', trackInfo),
                reflectionsCell,
                createCell('status-cell', status),
                createCell('actions-cell', action)
            );
            return row;
        });

        veloTracksBody.replaceChildren(...rows);
    };

    const loadVeloTracks = async () => {
        try {
            const data = await api.listarPistasVelo();
            const tracks = Array.isArray(data) ? data : [];
            renderVeloTracks(tracks);
            updateQueueSummary(tracks);
        } catch (error) {
            renderEmptyQueue('No se pudo cargar la cola de El Velo.');
            metrics.queue.textContent = '—';
            veloQueueStatus.textContent = 'Error de sincronización';
            veloQueueFooter.textContent = error.message || 'Comprueba la conexión e inténtalo de nuevo.';
            veloRetryBtn.hidden = false;
        }
    };

    const startEditingTrack = (track) => {
        veloTrackId.value = track._id;
        veloReleaseDate.value = String(track.releaseDate).slice(0, 10);

        const vinylReference = track.vinyl || track.vinylId || null;
        if (vinylReference) {
            veloVinylPicker.setValue(vinylReference);
        } else {
            veloVinylPicker.clear();
        }

        const selectedVinyl = veloVinylPicker.getVinyl();
        const hasResolvedVinyl = Boolean(selectedVinyl && !selectedVinyl.isPlaceholder);

        if (!hasResolvedVinyl) {
            // Sin vinilo resuelto todavía mostramos los datos reales de la pista.
            // Si el catálogo resuelve el ID después, el picker autocompletará.
            veloTitle.value = track.title || '';
            veloArtist.value = track.artist || '';
            veloAudioUrl.value = track.audioUrl || '';
            veloCoverUrl.value = track.coverUrl || '';
            setVeloVinylFieldsLocked(false);
        }

        veloSubmitBtn.textContent = 'Guardar cambios';
        veloCancelEditBtn.hidden = false;
        setVeloMessage(`Editando la pista del ${formatTrackDate(track.releaseDate)}.`, 'success');
        veloForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
        veloTitle.focus({ preventScroll: true });
    };

    veloCancelEditBtn.addEventListener('click', resetVeloForm);
    veloRetryBtn.addEventListener('click', () => {
        veloRetryBtn.hidden = true;
        veloQueueFooter.textContent = 'Sincronizando con la API…';
        loadVeloTracks();
    });

    veloForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const trackId = veloTrackId.value;
        const payload = {
            releaseDate: veloReleaseDate.value,
            title: veloTitle.value.trim(),
            artist: veloArtist.value.trim(),
            audioUrl: veloAudioUrl.value.trim(),
            coverUrl: veloCoverUrl.value.trim(),
            vinylId: veloVinylPicker.getValue()
        };

        if (!payload.releaseDate || !payload.title || !payload.artist || !payload.audioUrl) {
            setVeloMessage('Completa la fecha, el título, el artista y la URL del audio.', 'error');
            return;
        }

        veloSubmitBtn.disabled = true;
        setVeloMessage(trackId ? 'Guardando los cambios…' : 'Programando la pista…');

        try {
            if (trackId) {
                await api.actualizarPistaVelo(trackId, payload);
            } else {
                await api.crearPistaVelo(payload);
            }

            resetVeloForm();
            showToast(trackId ? 'Pista actualizada.' : 'Pista programada.');
            await loadVeloTracks();
        } catch (error) {
            setVeloMessage(error.message || 'No se pudo guardar la pista.', 'error');
            veloSubmitBtn.disabled = false;
        }
    });

    // --- Arranque: el backend decide si la cuenta puede entrar ---
    const start = async () => {
        try {
            await api.comprobarAccesoAdmin();
        } catch (error) {
            if (error.status === 403) {
                showGate('Acceso reservado.', 'Tu cuenta no tiene permisos de administración. Si crees que es un error, habla con quien gestiona Querencia.');
            } else if (error.status !== 401) {
                showGate('No se pudo abrir el panel.', error.message || 'No se pudo comprobar el acceso al panel. Inténtalo de nuevo en unos minutos.');
            }
            return;
        }

        loadUsers();
        loadVeloTracks();
    };

    start();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAdminPage, { once: true });
} else {
    initAdminPage();
}
