import { fetchAutenticado, solicitarCierreSesion } from './auth.js';
import { ApiError } from './apiError.js';

const BASE_URL = '/api';

async function readResponseBody(response) {
    const contentType = response.headers.get('content-type') || '';

    if (contentType.includes('application/json')) {
        try {
            return await response.json();
        } catch (error) {
            throw new ApiError(response.status, 'La respuesta del servidor no es válida.', 'INVALID_RESPONSE');
        }
    }

    const text = await response.text();
    if (!response.ok) {
        return { message: 'Error en la petición al servidor.' };
    }
    return text ? { message: text } : {};
}

async function fetchAPI(endpoint, options = {}) {
    try {
        const response = await fetchAutenticado(`${BASE_URL}${endpoint}`, {
            ...options,
            headers: {
                'Content-Type': 'application/json',
                ...options.headers
            }
        });

        const data = await readResponseBody(response);
        if (!response.ok) {
            const message = data && (data.message || data.error)
                ? (data.message || data.error)
                : 'Error en la petición al servidor.';
            throw new ApiError(response.status, message, data && data.code ? data.code : undefined, data || {});
        }

        return data;
    } catch (error) {
        console.error('Error de comunicación con la API:', error);
        // Sin `status`: la petición no llegó al servidor. El navegador lo dice en inglés («Failed to fetch»).
        throw error instanceof ApiError
            ? error
            : new Error('No hay conexión con el servidor. Comprueba tu red e inténtalo de nuevo.', { cause: error });
    }
}

// Parámetros de consulta sin los vacíos.
const withQuery = (path, params) => {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value)).toString();
    return query ? `${path}?${query}` : path;
};

export const api = {
    registro: (email, password) => fetchAPI('/registro', {
        method: 'POST',
        body: JSON.stringify({ email, password })
    }),

    login: async (email, password) => {
        const data = await fetchAPI('/login', {
            method: 'POST',
            body: JSON.stringify({ email, password }),
            skipAuthRedirect: true
        });

        if (data.token) {
            localStorage.setItem('token', data.token);
            localStorage.setItem('querencia_token', data.token);
            localStorage.setItem('querencia_user', JSON.stringify(data.user));
        }

        return data;
    },

    // En El Diario, una sesión caducada no saca de la página: puede haber un texto a medias.
    crearEntradaDiario: (text, title = '', vinylId = null, { clientRequestId, writtenAt } = {}) => fetchAPI('/diario', {
        method: 'POST',
        body: JSON.stringify({ text, title, vinylId, clientRequestId, writtenAt }),
        skipAuthRedirect: true
    }),

    listarDiario: () => fetchAPI('/diario', { method: 'GET', skipAuthRedirect: true }),

    eliminarEntradaDiario: (id) => fetchAPI(`/diario/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        skipAuthRedirect: true
    }),

    crearDebate: (title, content, coverImageUrl = '', isAnonymous = false, vinylId = null) => fetchAPI('/debates', {
        method: 'POST',
        body: JSON.stringify({ title, content, coverImageUrl, isAnonymous, vinylId })
    }),

    eliminarDebate: (id) => fetchAPI(`/debates/${encodeURIComponent(id)}`, {
        method: 'DELETE'
    }),

    listarDebates: () => fetchAPI('/debates', { method: 'GET' }),

    reaccionarDebate: (id, reaction) => fetchAPI(`/debates/${encodeURIComponent(id)}/react`, {
        method: 'POST',
        body: JSON.stringify({ reaction })
    }),

    obtenerVeloDelDia: () => fetchAPI('/velo/today', { method: 'GET' }),

    reflexionarVelo: (text, trackId) => fetchAPI('/velo/today/reflect', {
        method: 'POST',
        body: JSON.stringify({ text, trackId })
    }),

    crearPistaVelo: ({ releaseDate, audioUrl, title, artist, coverUrl, vinylId }) => fetchAPI('/velo/tracks', {
        method: 'POST',
        body: JSON.stringify({ releaseDate, audioUrl, title, artist, coverUrl, vinylId })
    }),

    listarPistasVelo: () => fetchAPI('/velo/tracks', { method: 'GET' }),

    reordenarPistasVelo: (trackIds) => fetchAPI('/velo/tracks/order', {
        method: 'PATCH',
        body: JSON.stringify({ trackIds })
    }),

    actualizarPistaVelo: (id, { releaseDate, audioUrl, title, artist, coverUrl, vinylId }) => fetchAPI(
        `/velo/tracks/${encodeURIComponent(id)}`,
        {
            method: 'PUT',
            body: JSON.stringify({ releaseDate, audioUrl, title, artist, coverUrl, vinylId })
        }
    ),

    comprobarAccesoAdmin: () => fetchAPI('/admin/dashboard', { method: 'GET' }),

    listarUsuarios: () => fetchAPI('/users', { method: 'GET' }),

    eliminarUsuario: (email) => fetchAPI(`/users/${encodeURIComponent(email)}`, {
        method: 'DELETE'
    }),

    // --- Gestión de contenidos: solo para administradores ---
    listarDiscosAdmin: ({ search, onlyIncomplete } = {}) => fetchAPI(
        withQuery('/admin/discos', { buscar: search, revision: onlyIncomplete ? '1' : '' })
    ),

    obtenerDiscoAdmin: (id) => fetchAPI(`/admin/discos/${encodeURIComponent(id)}`),

    crearDiscoAdmin: (disc) => fetchAPI('/admin/discos', { method: 'POST', body: JSON.stringify(disc) }),

    actualizarDiscoAdmin: (id, disc) => fetchAPI(`/admin/discos/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(disc)
    }),

    eliminarDiscoAdmin: (id, { acceptReferences = false } = {}) => fetchAPI(
        withQuery(`/admin/discos/${encodeURIComponent(id)}`, { confirmar: acceptReferences ? '1' : '' }),
        { method: 'DELETE' }
    ),

    buscarEnItunes: (term, type) => fetchAPI(withQuery('/admin/itunes', { termino: term, tipo: type })),

    obtenerCalendarioVelo: (month) => fetchAPI(withQuery('/admin/velo/calendario', { mes: month })),

    programarDiaVelo: (date, { vinylId, replace = false }) => fetchAPI(`/admin/velo/calendario/${date}`, {
        method: 'PUT',
        body: JSON.stringify({ vinylId, replace })
    }),

    moverDiaVelo: (date, { to, swap = false }) => fetchAPI(`/admin/velo/calendario/${date}/mover`, {
        method: 'POST',
        body: JSON.stringify({ to, swap })
    }),

    quitarDiaVelo: (date) => fetchAPI(`/admin/velo/calendario/${date}`, { method: 'DELETE' }),

    listarDebatesAdmin: () => fetchAPI('/admin/debates'),

    crearDebateAdmin: (debate) => fetchAPI('/admin/debates', { method: 'POST', body: JSON.stringify(debate) }),

    actualizarDebateAdmin: (id, debate) => fetchAPI(`/admin/debates/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(debate)
    }),

    eliminarDebateAdmin: (id) => fetchAPI(`/admin/debates/${encodeURIComponent(id)}`, { method: 'DELETE' }),

    obtenerSaludAdmin: () => fetchAPI('/admin/salud', { method: 'GET' }),

    /** `alcance`: `caducadas`, `propias` (menos la actual) o `cuenta`, con su `email`. */
    cerrarSesionesAdmin: ({ alcance, email }) => fetchAPI('/admin/salud/sesiones/cerrar', {
        method: 'POST',
        body: JSON.stringify({ alcance, email })
    }),

    obtenerEnlacesAdmin: () => fetchAPI('/admin/salud/enlaces', { method: 'GET' }),

    revisarEnlacesAdmin: () => fetchAPI('/admin/salud/enlaces/revisar', { method: 'POST' }),

    listarCatalogoArchivo: ({ genre, artist } = {}) => {
        const params = new URLSearchParams();
        if (genre) params.set('genero', genre);
        if (artist) params.set('artista', artist);
        const query = params.toString();

        return fetchAPI(`/archivo/discos${query ? `?${query}` : ''}`, { method: 'GET' });
    },

    obtenerDiscoArchivo: (id) => fetchAPI(
        `/archivo/disco/${encodeURIComponent(id)}`,
        { method: 'GET' }
    ),

    buscarArchivo: ({ query, artist, title } = {}) => {
        const body = {};

        if (query !== undefined && query !== null) {
            body.query = query;
        }
        if (artist !== undefined && artist !== null) {
            body.artist = artist;
        }
        if (title !== undefined && title !== null) {
            body.title = title;
        }

        return fetchAPI('/archivo/buscar', {
            method: 'POST',
            body: JSON.stringify(body)
        });
    },

    checkSession: async () => {
        if (!localStorage.getItem('token') && !localStorage.getItem('querencia_token')) {
            return false;
        }

        try {
            await fetchAPI('/session', { method: 'GET' });
            return true;
        } catch (error) {
            if (error.status === 401) return false;
            throw error;
        }
    },

    // Los avisos son opcionales: un fallo aquí nunca saca de la página.
    configuracionAvisos: () => fetchAPI('/push/config', { method: 'GET', skipAuthRedirect: true }),
    activarAvisos: (subscription) => fetchAPI('/push/subscribe', {
        method: 'POST',
        body: JSON.stringify(subscription),
        skipAuthRedirect: true
    }),
    desactivarAvisos: (endpoint) => fetchAPI('/push/unsubscribe', {
        method: 'DELETE',
        body: JSON.stringify({ endpoint }),
        skipAuthRedirect: true
    }),
    probarAvisos: (endpoint) => fetchAPI('/push/test', {
        method: 'POST',
        body: JSON.stringify({ endpoint }),
        skipAuthRedirect: true
    }),

    logout: solicitarCierreSesion
};
