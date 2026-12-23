import { api } from './api.js';
import { obtenerUsuarioActual } from './auth.js';
import { pushDevice } from './pushDevice.js';

// Avisos diarios de El Velo. Si el servidor no los tiene activados o el navegador no los admite, el
// control no se enseña.
const TEXTS = {
    inactivo: {
        text: 'Un aviso al día cuando haya pista nueva en El Velo.',
        hint: 'El navegador te pedirá permiso. Es solo para este dispositivo y puedes desactivarlo aquí cuando quieras.',
        action: 'Activar avisos'
    },
    activo: {
        text: 'Avisos activados en este dispositivo.',
        hint: 'Recibirás uno al día como máximo, solo si hay pista. Se desactivan también al cerrar sesión.',
        action: 'Desactivar avisos'
    },
    bloqueado: {
        text: 'Los avisos están bloqueados en este navegador.',
        hint: 'Para recibirlos, permite las notificaciones en los ajustes de este sitio y vuelve a cargar la página.',
        action: ''
    }
};

export const initVeloNotices = async (root = document) => {
    const section = root.getElementById('veloNotices');
    if (!section) return;
    const text = root.getElementById('noticesText');
    const hint = root.getElementById('noticesHint');
    const status = root.getElementById('noticesStatus');
    const toggle = root.getElementById('noticesToggle');
    const test = root.getElementById('noticesTest');
    const isAdmin = (obtenerUsuarioActual() || {}).rol === 'admin';
    let state;
    let publicKey;

    const show = (next) => {
        state = next;
        const { text: label, hint: detail, action } = TEXTS[state];
        text.textContent = label;
        hint.textContent = detail;
        toggle.textContent = action;
        toggle.hidden = !action;
        test.hidden = !(isAdmin && state === 'activo');
        section.hidden = false;
    };

    const subscribe = async () => {
        const subscription = await pushDevice.subscribe(publicKey);
        try {
            await api.activarAvisos(subscription.toJSON());
        } catch (error) {
            // El servidor no la tiene: dejarla en el navegador enseñaría unos avisos que no llegan.
            await subscription.unsubscribe().catch(() => {});
            throw error;
        }
        show('activo');
    };

    const activate = async () => {
        const permission = await pushDevice.requestPermission();
        if (permission === 'granted') {
            await subscribe();
            status.textContent = 'Listo.';
        } else if (permission === 'denied') {
            show('bloqueado');
        } else {
            status.textContent = 'Sin permiso no se pueden enviar avisos.';
        }
    };

    const deactivate = async () => {
        const subscription = await pushDevice.getSubscription();
        if (subscription) {
            await api.desactivarAvisos(subscription.endpoint);
            await subscription.unsubscribe();
        }
        show('inactivo');
        status.textContent = 'Avisos desactivados.';
    };

    const sendTest = async () => {
        const subscription = await pushDevice.getSubscription();
        const { sent } = await api.probarAvisos(subscription ? subscription.endpoint : undefined);
        status.textContent = sent > 0 ? 'Aviso de prueba enviado.' : 'El aviso de prueba no se pudo entregar.';
    };

    const run = (action, failure) => async () => {
        toggle.disabled = test.disabled = true;
        status.textContent = '';
        try {
            await action();
        } catch (error) {
            // Los errores del navegador llegan en inglés; los de la API ya explican qué pasa.
            status.textContent = error.name === 'ApiError' ? error.message : failure;
        } finally {
            toggle.disabled = test.disabled = false;
        }
    };

    toggle.addEventListener('click', () => (state === 'activo'
        ? run(deactivate, 'No se pudieron desactivar los avisos.')
        : run(activate, 'No se pudieron activar los avisos en este navegador.'))());
    test.addEventListener('click', run(sendTest, 'No se pudo enviar el aviso de prueba.'));

    try {
        const config = await api.configuracionAvisos();
        const permission = config.pushEnabled ? await pushDevice.getPermission() : 'unsupported';
        if (permission === 'unsupported') return;
        publicKey = config.publicKey;
        if (permission === 'denied') {
            show('bloqueado');
            return;
        }

        const current = await pushDevice.getSubscription();
        if (!current) {
            show('inactivo');
            return;
        }
        // Ya los había activado: se confirma en el servidor, y si la clave cambió se renueva.
        if (pushDevice.usesKey(current, publicKey)) {
            await api.activarAvisos(current.toJSON());
            show('activo');
        } else {
            await current.unsubscribe();
            await subscribe();
        }
    } catch (error) {
        // Los avisos son opcionales: si algo falla, El Velo se usa igual sin ellos.
        section.hidden = true;
    }
};
