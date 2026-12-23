import { ApiError } from './apiError.js';
import { diaryOutbox } from './diaryOutbox.js';
import { pushDevice } from './pushDevice.js';

const TOKEN_KEYS = ['token', 'querencia_token'];

function obtenerToken() {
    return TOKEN_KEYS.map((key) => localStorage.getItem(key)).find(Boolean) || null;
}

function decodificarPayload(token) {
    try {
        const payload = token.split('.')[1];
        if (!payload) return null;
        const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
        const padding = (4 - (base64.length % 4)) % 4;
        const bytes = Uint8Array.from(atob(base64 + '='.repeat(padding)), (c) => c.charCodeAt(0));
        return JSON.parse(new TextDecoder().decode(bytes));
    } catch (error) {
        console.warn('Token JWT no válido para decodificar:', error);
        return null;
    }
}

export function obtenerUsuarioActual() {
    const token = obtenerToken();
    if (!token) return null;

    try {
        const userRaw = localStorage.getItem('querencia_user');
        if (userRaw) {
            const user = JSON.parse(userRaw);
            if (user && user.email) {
                return {
                    email: user.email || user.username || null,
                    rol: user.rol || user.role || 'user'
                };
            }
        }
    } catch (e) {
        console.warn('Error leyendo querencia_user', e);
    }

    const payload = decodificarPayload(token);
    if (!payload) return null;

    return {
        email: payload.email || payload.username || null,
        rol: payload.rol || payload.role || 'user'
    };
}

export function cerrarSesion() {
    localStorage.removeItem('token');
    localStorage.removeItem('querencia_token');
    localStorage.removeItem('querencia_user');
    window.location.href = 'index.html';
}

const contar = (cantidad, singular, plural) => `${cantidad} ${cantidad === 1 ? singular : plural}`;

const ESPERA_AVISOS_MS = 3000;

/** Este navegador deja de recibir los avisos de la cuenta que sale. */
const retirarAvisos = async () => {
    const suscripcion = await pushDevice.getSubscription();
    if (!suscripcion) return;
    await Promise.allSettled([
        fetchAutenticado('/api/push/unsubscribe', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint: suscripcion.endpoint }),
            skipAuthRedirect: true
        }),
        suscripcion.unsubscribe()
    ]);
};

/**
 * Cierre de sesión que pide el usuario. Borra también lo que El Diario tenga guardado en este
 * dispositivo, y antes avisa si algo no se ha enviado. Devuelve `false` si prefiere no salir.
 */
export async function solicitarCierreSesion() {
    // Sin IndexedDB no hay nada guardado que perder.
    const { pending, drafts } = await diaryOutbox.count().catch(() => ({ pending: 0, drafts: 0 }));
    if (pending + drafts > 0) {
        const sinEnviar = [
            pending > 0 ? contar(pending, 'eco sin sincronizar', 'ecos sin sincronizar') : '',
            drafts > 0 ? contar(drafts, 'borrador sin guardar', 'borradores sin guardar') : ''
        ].filter(Boolean).join(' y ');
        const seguir = window.confirm(
            `En este dispositivo hay ${sinEnviar} en El Diario. Si cierras sesión se borrarán. ¿Cerrar sesión de todos modos?`
        );
        if (!seguir) return false;
    }

    // Antes de cerrar la sesión, que hace falta para darse de baja. Sin red no se espera más de la cuenta.
    await Promise.race([
        retirarAvisos().catch(() => {}),
        new Promise((resolve) => { setTimeout(resolve, ESPERA_AVISOS_MS); })
    ]);
    try {
        await fetchAutenticado('/api/logout', { method: 'POST', skipAuthRedirect: true });
    } catch (error) {
        console.warn('No se pudo cerrar la sesión en el servidor. Se cierra en este dispositivo:', error);
    }
    await diaryOutbox.clear().catch(() => {});
    cerrarSesion();
    return true;
}

export async function fetchAutenticado(url, options = {}) {
    const { skipAuthRedirect = false, ...fetchOptions } = options;
    const token = obtenerToken();
    const headers = {
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...fetchOptions.headers
    };
    const response = await fetch(url, { ...fetchOptions, headers });

    if (response.status === 401 && !skipAuthRedirect) {
        cerrarSesion();
        throw new ApiError(401, 'La sesión ha caducado. Inicia sesión de nuevo.', 'SESSION_EXPIRED');
    }

    return response;
}

export function renderHeader() {
    const container = document.querySelector('[data-auth-header]');
    if (!container) return;
    const isIndex = window.location.pathname.endsWith('index.html') || window.location.pathname === '/';
    if (isIndex) {
        return; 
    }

    const usuario = obtenerUsuarioActual();
    
    if (!usuario) {
        container.innerHTML = `
            <a class="nav-link" href="index.html#login-form">Iniciar sesión</a>
            <a class="nav-link" href="index.html#register-form">Registrarse</a>
        `;
        return;
    }

    const emailStr = usuario.email || 'oyente@querencia.es';
    const inicial = emailStr.charAt(0).toUpperCase();
    const isAdmin = usuario.rol === 'admin';

    container.innerHTML = `
        <div id="userProfileBadge" style="display: inline-flex; align-items: center; gap: 0.65rem; padding: 0.3rem 0.85rem 0.3rem 0.4rem; border-radius: 9999px; background: rgba(255, 255, 255, 0.03); border: 1px solid rgba(184, 147, 69, 0.2); backdrop-filter: blur(8px);">
            <div data-user-initial style="width: 26px; height: 26px; border-radius: 50%; background: linear-gradient(135deg, rgba(184, 147, 69, 0.25), rgba(58, 10, 10, 0.6)); border: 1px solid rgba(234, 221, 179, 0.4); display: flex; align-items: center; justify-content: center; font-family: 'Playfair Display', serif; font-size: 0.8rem; font-weight: 600; color: var(--gold-light); text-shadow: 0 0 8px rgba(234, 221, 179, 0.4);"></div>
            <div style="display: flex; flex-direction: column; text-align: left; line-height: 1.15;">
                <span data-user-role style="font-size: 0.65rem; text-transform: uppercase; letter-spacing: 1px; color: var(--gold-dark); font-family: -apple-system, sans-serif;"></span>
                <span id="currentUserEmail" style="font-family: 'Lora', serif; font-size: 0.82rem; color: var(--gold-light); font-style: italic; max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;"></span>
            </div>
        </div>
        <button class="logout-btn" id="logoutBtn" type="button">Cerrar sesión</button>
    `;

    // Para un administrador, la insignia de perfil es la entrada al panel de administración.
    const badge = container.querySelector('#userProfileBadge');
    const isAdminPage = window.location.pathname.endsWith('admin.html');
    if (isAdmin && badge && !isAdminPage) {
        const link = document.createElement('a');
        link.href = 'admin.html';
        link.id = badge.id;
        link.title = 'Abrir el panel de administración';
        link.setAttribute('style', `${badge.getAttribute('style')} text-decoration: none;`);
        link.append(...badge.childNodes);
        badge.replaceWith(link);
    }

    const initialElement = container.querySelector('[data-user-initial]');
    const roleElement = container.querySelector('[data-user-role]');
    const emailElement = container.querySelector('#currentUserEmail');

    if (initialElement) initialElement.textContent = inicial;
    if (roleElement) roleElement.textContent = isAdmin ? 'Admin' : 'Oyente';
    if (emailElement) emailElement.textContent = emailStr;

    const btnLogout = container.querySelector('#logoutBtn');
    if (btnLogout) {
        btnLogout.addEventListener('click', (e) => {
            e.preventDefault();
            if (window.ejecutarLogout) {
                window.ejecutarLogout();
            } else {
                solicitarCierreSesion();
            }
        });
    }
}

document.addEventListener('DOMContentLoaded', renderHeader);