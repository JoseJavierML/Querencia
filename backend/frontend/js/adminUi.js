import { handleFocusTrap } from './modal.js';

const TOAST_DURATION_MS = 4200;

/** Ventana modal del panel: devuelve el foco a donde estaba y se cierra con Escape o el fondo. */
export const createModal = (modal, { onClose = () => {} } = {}) => {
    const dialog = modal.querySelector('.admin-dialog');
    let returnFocus = null;

    const close = (result) => {
        if (modal.hidden) {
            return;
        }
        modal.hidden = true;
        document.body.classList.remove('admin-modal-open');
        if (returnFocus && document.contains(returnFocus)) {
            returnFocus.focus();
        }
        onClose(result);
    };

    const open = (focusTarget) => {
        returnFocus = document.activeElement;
        modal.hidden = false;
        document.body.classList.add('admin-modal-open');
        focusTarget.focus();
    };

    modal.querySelectorAll('[data-modal-dismiss]').forEach((element) => {
        element.addEventListener('click', () => close());
    });
    modal.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            close();
            return;
        }
        handleFocusTrap(event, dialog);
    });

    return { open, close };
};

/** Avisos y confirmaciones que comparten todas las secciones del panel. */
export const createAdminUi = () => {
    const $ = (id) => document.getElementById(id);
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

    const acceptButton = $('confirmAcceptBtn');
    let resolveConfirmation = () => {};
    const confirmModal = createModal($('confirmModal'), {
        onClose: (accepted = false) => resolveConfirmation(accepted)
    });
    acceptButton.addEventListener('click', () => confirmModal.close(true));

    /** Pregunta antes de una acción y resuelve a `true` solo si se acepta. */
    const askConfirmation = ({ title, before = '', subject = '', after = '', acceptLabel, danger = true }) => (
        new Promise((resolve) => {
            resolveConfirmation = resolve;
            $('confirmTitle').textContent = title;
            const strong = document.createElement('strong');
            strong.textContent = subject;
            $('confirmText').replaceChildren(before, strong, after);
            acceptButton.textContent = acceptLabel;
            acceptButton.className = danger ? 'btn-danger' : 'btn-primary';
            confirmModal.open($('confirmCancelBtn'));
        })
    );

    return { askConfirmation, showToast };
};
