const {
    ArchivoTimeoutError,
    ArchivoUpstreamError
} = require('./archivoErrors');

const createHttpJsonClient = ({ fetchImpl, timeoutMs }) => {
    const fetchWithTimeout = async (url, options = {}) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);

        try {
            return await fetchImpl(url, {
                ...options,
                signal: controller.signal
            });
        } catch (error) {
            if (error && (error.name === 'AbortError' || error.name === 'TimeoutError' || controller.signal.aborted)) {
                throw new ArchivoTimeoutError();
            }
            throw new ArchivoUpstreamError('No se pudo contactar con el servicio externo', { cause: error });
        } finally {
            clearTimeout(timer);
        }
    };

    // readErrorBody permite leer el cuerpo de una respuesta de error cuando el
    // proveedor explica en él la causa (Last.fm responde 403 con su código de error).
    const requestJson = async (url, headers, serviceName, { readErrorBody = false } = {}) => {
        const response = await fetchWithTimeout(url, { headers });

        if (!response || typeof response.ok !== 'boolean') {
            throw new ArchivoUpstreamError(`${serviceName} no devolvió una respuesta válida`);
        }
        if (!response.ok) {
            if (readErrorBody && typeof response.json === 'function') {
                const body = await Promise.resolve()
                    .then(() => response.json())
                    .catch(() => null);
                if (body && typeof body === 'object' && body.error !== undefined) {
                    return body;
                }
            }
            throw new ArchivoUpstreamError(`${serviceName} respondió con estado ${response.status}`);
        }

        try {
            return await response.json();
        } catch (error) {
            throw new ArchivoUpstreamError(`${serviceName} devolvió una respuesta JSON no válida`, { cause: error });
        }
    };

    return {
        fetchWithTimeout,
        requestJson
    };
};

module.exports = {
    createHttpJsonClient
};
