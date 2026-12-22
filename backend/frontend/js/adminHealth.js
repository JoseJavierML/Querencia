import { api } from './api.js';
import { el, plural } from './dom.js';
import { formatMoment } from './madridTime.js';

const MINUTE_MS = 60 * 1000;
const ROLE_NAMES = { admin: ['administrador', 'administradores'], usuario: ['oyente', 'oyentes'] };
const COUNTER_NAMES = {
    cuenta: 'Inicio de sesión en una cuenta',
    red: 'Inicio de sesión desde una red',
    registro: 'Altas desde una red'
};
const LEVEL_TAGS = {
    fallo: ['tag-failure', 'Falla'],
    aviso: ['tag-pending', 'Por revisar'],
    sin_comprobar: ['tag-self', 'Sin comprobar']
};

const describeDetail = ({ reason, detail }) => {
    if (!detail) return '';
    return reason === 'video_otro_titulo' ? `: «${detail}»` : ` (${detail.toLowerCase()})`;
};

/** «12 min» o «3 h 5 min» hasta `date`. */
export const formatRemaining = (date, now = Date.now()) => {
    const minutes = Math.max(1, Math.ceil((new Date(date).getTime() - now) / MINUTE_MS));
    const hours = Math.floor(minutes / 60);
    return [hours > 0 && `${hours} h`, (minutes % 60 > 0 || hours === 0) && `${minutes % 60} min`].filter(Boolean).join(' ');
};

/** Salud operativa: sesiones, límites de acceso, contenido y enlaces. `openDisc(id)` abre su ficha. */
export const createHealthPanel = ({ askConfirmation, showToast, openDisc }) => {
    const $ = (id) => document.getElementById(id);
    const reviewButton = $('linksReviewBtn');
    const refreshButton = $('healthRefreshBtn');
    const accountSelect = $('sessionAccount');
    const linksState = $('linksState');
    const badge = $('saludTabBadge');

    const fact = (value, label) => el('li', {}, el('strong', { text: String(value) }), el('span', { text: label }));
    const setFacts = (id, items) => $(id).replaceChildren(...items);
    const unavailable = (id) => setFacts(id, [el('li', { className: 'is-error', text: 'No se ha podido consultar.' })]);

    // --- Sesiones ---
    const showSessions = (sessions) => {
        if (!sessions) {
            unavailable('sessionFacts');
            return;
        }
        setFacts('sessionFacts', [
            fact(sessions.active, sessions.active === 1 ? 'sesión abierta' : 'sesiones abiertas'),
            ...sessions.byRole.map(({ role, sessions: open, accounts }) => {
                const [one, many] = ROLE_NAMES[role] || ROLE_NAMES.usuario;
                return fact(open, `de ${plural(accounts, one, many)}`);
            }),
            fact(sessions.expired, sessions.expired === 1 ? 'caducada por borrar' : 'caducadas por borrar')
        ]);
    };

    const closeSessions = async (request, { button, confirmation, none }) => {
        if (confirmation && !await askConfirmation(confirmation)) {
            return;
        }
        button.disabled = true;
        try {
            const { cerradas } = await api.cerrarSesionesAdmin(request);
            showToast(cerradas === 0 ? none : `${plural(cerradas, 'sesión cerrada', 'sesiones cerradas')}.`);
            await loadSummary();
        } catch (error) {
            showToast(error.message || 'No se pudieron cerrar las sesiones.', 'error');
        } finally {
            button.disabled = false;
        }
    };

    $('sessionsExpiredBtn').addEventListener('click', ({ currentTarget }) => closeSessions(
        { alcance: 'caducadas' },
        { button: currentTarget, none: 'No había ninguna sesión caducada.' }
    ));
    $('sessionsOwnBtn').addEventListener('click', ({ currentTarget }) => closeSessions({ alcance: 'propias' }, {
        button: currentTarget,
        none: 'No tenías ninguna otra sesión abierta.',
        confirmation: {
            title: 'Cerrar tus otras sesiones.',
            before: 'Se cerrará tu sesión en los demás navegadores y dispositivos. ',
            subject: 'Esta seguirá abierta',
            after: '.',
            acceptLabel: 'Cerrar las demás'
        }
    }));
    $('sessionForm').addEventListener('submit', (event) => {
        event.preventDefault();
        const email = accountSelect.value;
        if (!email) return;
        closeSessions({ alcance: 'cuenta', email }, {
            button: $('sessionsAccountBtn'),
            none: 'Esa cuenta no tenía ninguna sesión que cerrar.',
            confirmation: {
                title: 'Cerrar las sesiones de una cuenta.',
                before: 'Se cerrarán todas las sesiones de ',
                subject: email,
                after: '. Podrá volver a entrar con su contraseña o con Google.',
                acceptLabel: 'Cerrar sesiones'
            }
        });
    });

    /** Cuentas que se pueden elegir. Son las de la sección Oyentes: la API de salud no da correos. */
    const setAccounts = (users) => {
        const selected = accountSelect.value;
        accountSelect.replaceChildren(
            el('option', { value: '', text: 'Elige una cuenta' }),
            ...users.map(({ email }) => el('option', { value: email, text: email }))
        );
        accountSelect.value = users.some(({ email }) => email === selected) ? selected : '';
    };

    // --- Límites ---
    const showLimits = (limits) => {
        const list = $('limitList');
        list.replaceChildren();
        if (!limits) {
            unavailable('limitFacts');
            return;
        }
        setFacts('limitFacts', [
            fact(limits.blocked, limits.blocked === 1 ? 'bloqueo activo' : 'bloqueos activos'),
            fact(limits.near, 'cerca del límite'),
            fact(limits.open, limits.open === 1 ? 'contador abierto' : 'contadores abiertos')
        ]);
        list.replaceChildren(...limits.counters.map(({ kind, count, max, blocked, expiresAt }) => el('li', {},
            el('span', { className: `tag ${blocked ? 'tag-failure' : 'tag-pending'}`, text: blocked ? 'Bloqueo' : 'Cerca' }),
            el('span', { text: `${COUNTER_NAMES[kind]}: ${count} de ${max}. ${blocked ? 'Se libera' : 'Vence'} en ${formatRemaining(expiresAt)}.` })
        )));
    };

    // --- Contenido ---
    const showContent = (content) => {
        if (!content) {
            unavailable('contentFacts');
            return;
        }
        const { vinyls, incompleteVinyls, velo, debates } = content;
        setFacts('contentFacts', [
            fact(vinyls, `discos en El Archivo, ${incompleteVinyls} por completar`),
            fact(velo.consecutiveDays, `días seguidos programados en El Velo${velo.isLow ? `. Conviene tener al menos ${velo.minimumDays}` : ''}`),
            fact(debates.scheduled, `${debates.scheduled === 1 ? 'programado' : 'programados'} en El Muro${debates.nextAt ? `, ${debates.scheduled === 1 ? 'para' : 'el próximo,'} el ${formatMoment(debates.nextAt)}` : ''}`),
            fact(debates.drafts, debates.drafts === 1 ? 'borrador en El Muro' : 'borradores en El Muro')
        ]);
    };

    async function loadSummary() {
        refreshButton.disabled = true;
        try {
            const health = await api.obtenerSaludAdmin();
            showSessions(health.sessions);
            showLimits(health.limits);
            showContent(health.content);
            $('healthChecked').textContent = `Datos del ${formatMoment(health.checkedAt)}`;
        } catch (error) {
            ['sessionFacts', 'limitFacts', 'contentFacts'].forEach(unavailable);
            showToast(error.message || 'No se pudo obtener el estado.', 'error');
        } finally {
            refreshButton.disabled = false;
        }
    }

    // --- Enlaces ---
    const buildIssue = (issue) => {
        const [className, label] = LEVEL_TAGS[issue.level];
        const name = `«${issue.title}»`;
        const edit = !issue.removed && issue.vinylId
            && el('button', { type: 'button', className: 'btn-action', text: 'Editar disco', 'aria-label': `Editar ${name}` });
        if (edit) {
            edit.addEventListener('click', () => openDisc(issue.vinylId));
        }
        return el('li', { className: 'content-row link-issue', dataset: { level: issue.level } },
            el('span', { className: `tag ${className}`, text: label }),
            el('div', { className: 'content-info' },
                el('strong', { text: issue.title }),
                el('span', { className: 'content-detail', text: issue.artist }),
                el('span', { className: 'issue-reason', text: `${issue.message}${describeDetail(issue)}.` }),
                (issue.edited || issue.removed) && el('span', {
                    className: 'content-detail',
                    text: issue.removed ? 'El disco ya no está en El Archivo.' : 'Editado después de esta revisión.'
                })
            ),
            el('div', { className: 'row-actions' }, edit)
        );
    };

    const showLinks = ({ running, report }) => {
        $('linksList').replaceChildren(...(report ? report.issues.map(buildIssue) : []));
        $('linksChecked').textContent = report ? `Revisado el ${formatMoment(report.finishedAt)}` : 'Sin revisar';
        $('linksSummary').textContent = report
            ? `${report.videos} vídeos y ${report.covers} portadas. ${report.failures} con fallo, ${report.warnings} por revisar y ${report.unchecked} sin comprobar.`
            : 'Comprueba los vídeos de YouTube y las portadas de todos los discos. Tarda unos segundos.';
        const broken = report ? report.issues.filter(({ level, edited, removed }) => level === 'fallo' && !edited && !removed).length : 0;
        badge.hidden = broken === 0;
        linksState.classList.remove('is-error');
        linksState.textContent = {
            true: 'Hay una revisión en marcha.',
            false: report ? 'Todos los enlaces responden bien.' : 'Todavía no se ha hecho ninguna revisión.'
        }[running];
        linksState.hidden = !running && Boolean(report && report.issues.length > 0);
    };

    const showLinksError = (message) => {
        linksState.textContent = message;
        linksState.classList.add('is-error');
        linksState.hidden = false;
    };

    /** Última revisión guardada. También decide si la pestaña lleva aviso. */
    const loadLinks = async () => {
        try {
            showLinks(await api.obtenerEnlacesAdmin());
        } catch (error) {
            showLinksError(error.message || 'No se pudo obtener la última revisión.');
        }
    };

    reviewButton.addEventListener('click', async () => {
        reviewButton.disabled = true;
        reviewButton.textContent = 'Revisando…';
        linksState.classList.remove('is-error');
        linksState.textContent = 'Comprobando vídeos y portadas…';
        linksState.hidden = false;
        try {
            const audit = await api.revisarEnlacesAdmin();
            showLinks(audit);
            showToast(audit.report.failures > 0
                ? `${plural(audit.report.failures, 'enlace falla', 'enlaces fallan')}.`
                : 'Revisión terminada: ningún enlace falla.');
        } catch (error) {
            showLinksError(error.message || 'No se pudieron revisar los enlaces.');
        } finally {
            reviewButton.disabled = false;
            reviewButton.textContent = 'Revisar ahora';
        }
    });
    refreshButton.addEventListener('click', () => Promise.all([loadSummary(), loadLinks()]));

    return { load: loadSummary, loadLinks, setAccounts };
};
