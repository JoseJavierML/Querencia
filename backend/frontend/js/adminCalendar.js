import { api } from './api.js';
import { createModal } from './adminUi.js';
import { createThumb, debounce, el, plural } from './dom.js';
import { formatDay } from './madridTime.js';
import { createVinylPicker } from './vinylPicker.js';

const PALETTE_SIZE = 40;

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const shortDay = (dateKey) => formatDay(dateKey, { day: 'numeric', month: 'long' });

const shiftMonth = (month, delta) => {
    const [year, number] = month.split('-').map(Number);
    return new Date(Date.UTC(year, number - 1 + delta, 1)).toISOString().slice(0, 7);
};

// Lunes es la primera columna.
const columnOf = (dateKey) => ((new Date(`${dateKey}T00:00:00.000Z`).getUTCDay() + 6) % 7) + 1;

/** Calendario mensual de El Velo. `onChange` se llama cuando cambia alguna pista. */
export const createCalendarPanel = ({ askConfirmation, showToast, onChange = () => {} }) => {
    const $ = (id) => document.getElementById(id);
    const grid = $('calendarGrid');
    const alert = $('coverageAlert');
    const palette = $('paletteList');
    const paletteSearch = $('paletteSearch');
    const moveForm = $('dayMoveForm');
    const moveDate = $('dayMoveDate');
    const assignButton = $('dayAssignBtn');
    const removeButton = $('dayRemoveBtn');

    let month = '';
    let today = '';
    let days = new Map();
    let loadToken = 0;
    let paletteToken = 0;
    let dragging = null;
    let picker = null;
    let selectedDay = null;

    // --- Cambios. El servidor avisa si el día está ocupado y aquí se pregunta antes de insistir. ---
    const run = async (action, success, { occupied } = {}) => {
        grid.setAttribute('aria-busy', 'true');
        try {
            await action(false);
        } catch (error) {
            grid.removeAttribute('aria-busy');
            if (error.code !== 'DATE_OCCUPIED' || !occupied || !error.details.pista) {
                showToast(error.message || 'No se pudo cambiar el calendario.', 'error');
                await load();
                return;
            }
            if (!await askConfirmation(occupied(error.details.pista))) return;
            try {
                await action(true);
            } catch (retryError) {
                showToast(retryError.message || 'No se pudo cambiar el calendario.', 'error');
                await load();
                return;
            }
        }
        showToast(success);
        onChange();
        await load();
    };

    const describeTrack = ({ title, artist }) => `«${title}», de ${artist}`;

    const assign = (date, vinyl) => run(
        (replace) => api.programarDiaVelo(date, { vinylId: vinyl._id, replace }),
        `«${vinyl.title}» sonará el ${shortDay(date)}.`,
        {
            occupied: (track) => ({
                title: 'Ese día ya tiene pista.',
                before: `El ${shortDay(date)} suena `,
                subject: describeTrack(track),
                after: `. ¿Quieres poner «${vinyl.title}» en su lugar?`,
                acceptLabel: 'Sustituir'
            })
        }
    );

    const move = (from, to) => run(
        (swap) => api.moverDiaVelo(from, { to, swap }),
        `Pista movida al ${shortDay(to)}.`,
        {
            occupied: (track) => ({
                title: 'Ese día ya tiene pista.',
                before: `El ${shortDay(to)} suena `,
                subject: describeTrack(track),
                after: '. Puedes intercambiar las dos pistas.',
                acceptLabel: 'Intercambiar',
                danger: false
            })
        }
    );

    const remove = async (date, track) => {
        const accepted = await askConfirmation({
            title: 'Quitar del calendario.',
            before: `El ${shortDay(date)} se quedará sin `,
            subject: describeTrack(track),
            after: '. El disco sigue en El Archivo.',
            acceptLabel: 'Quitar'
        });
        if (accepted) {
            await run(() => api.quitarDiaVelo(date), `El ${shortDay(date)} ha quedado libre.`);
        }
    };

    // --- Diálogo de un día: la alternativa a arrastrar, en móvil y con teclado ---
    const closePicker = () => {
        if (picker) picker.destroy();
        picker = null;
    };
    const dayModal = createModal($('dayModal'), { onClose: closePicker });

    const openDay = (date) => {
        const { track } = days.get(date);
        const locked = Boolean(track && track.reflectionCount > 0);
        selectedDay = { date, track };
        $('dayTitle').textContent = `${capitalize(formatDay(date))}.`;
        $('dayTrack').replaceChildren(...(track ? [
            createThumb(track.coverUrl),
            el('div', { className: 'content-info' },
                el('strong', { text: track.title }),
                el('span', { className: 'content-detail', text: track.artist })
            )
        ] : [el('p', { text: 'Todavía no hay ninguna pista para este día.' })]));
        $('dayLocked').textContent = locked
            ? `Ya tiene ${plural(track.reflectionCount, 'reflexión', 'reflexiones')}: no se puede cambiar, mover ni quitar.`
            : '';
        $('dayPicker').hidden = locked;
        moveForm.hidden = !track || locked;
        moveDate.min = today;
        moveDate.value = '';
        assignButton.hidden = locked;
        assignButton.disabled = true;
        assignButton.textContent = track ? 'Sustituir' : 'Programar';
        removeButton.hidden = !track || locked;
        closePicker();
        if (!locked) {
            picker = createVinylPicker({
                container: $('dayPicker'),
                label: track ? 'Cambiar por otro disco' : 'Disco de El Archivo',
                hint: 'Busca y elige un disco.',
                emptyMessage: 'El Archivo está vacío.',
                onChange: (vinyl) => { assignButton.disabled = !vinyl; }
            });
        }
        dayModal.open($('dayCloseBtn'));
    };

    assignButton.addEventListener('click', () => {
        const vinyl = picker && picker.getVinyl();
        if (!vinyl) return;
        const { date } = selectedDay;
        dayModal.close();
        assign(date, vinyl);
    });
    removeButton.addEventListener('click', () => {
        dayModal.close();
        remove(selectedDay.date, selectedDay.track);
    });
    moveForm.addEventListener('submit', (event) => {
        event.preventDefault();
        if (!moveDate.value) return;
        dayModal.close();
        move(selectedDay.date, moveDate.value);
    });

    // --- Mes ---
    const buildDay = ({ date, status, track }) => {
        const label = [
            capitalize(formatDay(date)),
            status === 'today' ? 'hoy' : '',
            track ? describeTrack(track) : 'sin pista'
        ].filter(Boolean).join(', ');
        const isPast = status === 'past';
        const button = el('button', {
            type: 'button',
            className: `calendar-day is-${status} ${track ? 'has-track' : 'is-empty'}`,
            dataset: { date },
            title: track ? `${track.title} — ${track.artist}` : null,
            'aria-label': label,
            'aria-current': status === 'today' ? 'date' : null,
            disabled: isPast,
            draggable: track && !isPast && !track.reflectionCount ? 'true' : null
        },
        el('span', { className: 'calendar-number', text: String(Number(date.slice(8))) }),
        track ? createThumb(track.coverUrl, 'calendar-cover') : null,
        track ? el('span', { className: 'calendar-title', text: track.title }) : null);
        button.style.gridColumnStart = date.endsWith('-01') ? String(columnOf(date)) : '';
        return button;
    };

    const renderCoverage = ({ consecutiveDays, firstEmptyDate, minimumDays, isLow, todayCovered }) => {
        $('calendarCoverage').textContent = `${plural(consecutiveDays, 'día seguido', 'días seguidos')} por delante`;
        $('veloTabBadge').hidden = !isLow && todayCovered;
        alert.hidden = !isLow && todayCovered;
        if (alert.hidden) return;

        const target = todayCovered ? firstEmptyDate : today;
        const button = el('button', { type: 'button', className: 'btn-action', text: `Programar el ${shortDay(target)}` });
        button.addEventListener('click', async () => {
            await load(target.slice(0, 7));
            if (days.has(target)) openDay(target);
        });
        const text = todayCovered
            ? `${consecutiveDays === 0 ? 'No hay nada programado para mañana' : `Solo hay ${plural(consecutiveDays, 'día seguido programado', 'días seguidos programados')}`}. Conviene tener al menos ${minimumDays}.`
            : 'Hoy no suena nada en El Velo.';
        alert.replaceChildren(el('span', { text }), button);
    };

    const load = async (targetMonth = month) => {
        loadToken += 1;
        const token = loadToken;
        grid.setAttribute('aria-busy', 'true');
        try {
            const data = await api.obtenerCalendarioVelo(targetMonth);
            if (token !== loadToken) return;
            month = data.month;
            today = data.today;
            days = new Map(data.days.map((day) => [day.date, day]));
            $('calendarMonth').textContent = `${capitalize(formatDay(`${month}-01`, { month: 'long', year: 'numeric' }))}.`;
            grid.replaceChildren(...data.days.map(buildDay));
            renderCoverage(data.coverage);
        } catch (error) {
            if (token !== loadToken) return;
            grid.replaceChildren(el('p', { className: 'panel-state is-error', text: error.message || 'No se pudo cargar el calendario.' }));
        } finally {
            if (token === loadToken) grid.removeAttribute('aria-busy');
        }
    };

    $('calendarPrevBtn').addEventListener('click', () => month && load(shiftMonth(month, -1)));
    $('calendarNextBtn').addEventListener('click', () => month && load(shiftMonth(month, 1)));
    $('calendarTodayBtn').addEventListener('click', () => load(''));

    // --- Arrastrar y soltar ---
    const dayFrom = (event) => {
        const day = event.target instanceof Element ? event.target.closest('.calendar-day') : null;
        return day && !day.disabled ? day : null;
    };
    const clearTarget = () => grid.querySelectorAll('.is-target').forEach((day) => day.classList.remove('is-target'));
    const startDrag = (event, payload, text) => {
        dragging = payload;
        if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', text);
        }
    };
    const endDrag = () => {
        dragging = null;
        clearTarget();
    };

    grid.addEventListener('click', (event) => {
        const day = dayFrom(event);
        if (day) openDay(day.dataset.date);
    });
    grid.addEventListener('dragstart', (event) => {
        const day = dayFrom(event);
        if (day) startDrag(event, { date: day.dataset.date }, days.get(day.dataset.date).track.title);
    });
    grid.addEventListener('dragover', (event) => {
        const day = dayFrom(event);
        clearTarget();
        if (!dragging || !day || day.dataset.date === dragging.date) return;
        // Sin cancelar `dragover`, el navegador no permite soltar.
        event.preventDefault();
        day.classList.add('is-target');
    });
    grid.addEventListener('dragleave', clearTarget);
    grid.addEventListener('drop', (event) => {
        const day = dayFrom(event);
        const dropped = dragging;
        if (!dropped || !day) return;
        event.preventDefault();
        endDrag();
        const { date } = day.dataset;
        if (dropped.vinyl) {
            assign(date, dropped.vinyl);
        } else if (dropped.date !== date) {
            move(dropped.date, date);
        }
    });
    document.addEventListener('dragend', endDrag);

    // --- Discos para arrastrar ---
    const loadPalette = async () => {
        paletteToken += 1;
        const token = paletteToken;
        try {
            const { discos } = await api.listarDiscosAdmin({ search: paletteSearch.value.trim() });
            if (token !== paletteToken) return;
            const playable = discos.filter((disc) => disc.youtubeVideoId);
            palette.replaceChildren(...playable.slice(0, PALETTE_SIZE).map((disc) => {
                const item = el('li', { className: 'palette-item', draggable: 'true', dataset: { id: disc._id } },
                    createThumb(disc.coverUrl),
                    el('span', { className: 'content-info' },
                        el('strong', { text: disc.title }),
                        el('span', { className: 'content-detail', text: disc.artist })
                    )
                );
                item.addEventListener('dragstart', (event) => startDrag(event, { vinyl: disc }, disc.title));
                return item;
            }));
            $('paletteState').textContent = playable.length > PALETTE_SIZE
                ? `Se muestran ${PALETTE_SIZE} de ${playable.length}. Busca para ver otros.`
                : playable.length === 0 ? 'Ningún disco con vídeo coincide.' : '';
        } catch (error) {
            if (token === paletteToken) $('paletteState').textContent = error.message || 'No se pudieron cargar los discos.';
        }
    };
    paletteSearch.addEventListener('input', debounce(loadPalette));

    return { load: () => load(), loadPalette };
};
