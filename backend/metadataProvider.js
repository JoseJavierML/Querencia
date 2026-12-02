// Elige de dónde salen los metadatos de El Archivo.
// iTunes (catálogo de Apple Music) es el proveedor principal: no necesita clave
// y clasifica mejor género, año, duración y portada. Last.fm queda como respaldo
// opcional, desactivado salvo que se habilite expresamente.
const { LASTFM_RETRY_AFTER_MS } = require('./archivoConstants');
const {
    ArchivoConfigurationError,
    ArchivoNotFoundError
} = require('./archivoErrors');
const { isItunesVinyl } = require('./itunesClient');

const createMetadataProvider = ({
    itunes = null,
    lastFm = null,
    lastFmEnabled = false,
    logger,
    now,
    lastFmRetryAfterMs = LASTFM_RETRY_AFTER_MS
}) => {
    let lastFmBlockedUntil = 0;

    const lastFmUsable = () => Boolean(lastFm && lastFmEnabled && lastFm.isConfigured())
        && now().getTime() >= lastFmBlockedUntil;

    // Una clave rechazada no se arregla sola: se deja de consultar Last.fm un
    // tiempo para no gastar una petición fallida en cada búsqueda.
    const callLastFm = async (method, argument) => {
        try {
            return await lastFm[method](argument);
        } catch (error) {
            if (error instanceof ArchivoConfigurationError) {
                lastFmBlockedUntil = now().getTime() + lastFmRetryAfterMs;
                logger.warn(`Last.fm no está disponible (${error.message}); se deja de consultar durante un tiempo`);
            }
            throw error;
        }
    };

    const noProvider = (params) => {
        // Con Last.fm habilitado pero sin clave, su propio error explica qué falta.
        if (lastFm && lastFmEnabled && !lastFm.isConfigured()) {
            return lastFm.findCandidate(params);
        }
        throw new ArchivoConfigurationError('No hay ningún proveedor de metadatos activo');
    };

    const findCandidate = async (params) => {
        let itunesError = null;
        if (itunes) {
            try {
                return await itunes.findCandidate(params);
            } catch (error) {
                if (!lastFmUsable()) throw error;
                itunesError = error;
                if (!(error instanceof ArchivoNotFoundError)) {
                    logger.warn(`iTunes falló (${error.message}); se intenta con Last.fm`);
                }
            }
        }

        if (lastFmUsable()) {
            try {
                return await callLastFm('findCandidate', params);
            } catch (error) {
                // Si el respaldo tampoco responde, el error útil es el de iTunes.
                throw itunesError || error;
            }
        }
        return noProvider(params);
    };

    // Toda ficha se refresca primero con iTunes. Una ficha antigua de Last.fm sin
    // coincidencia exacta en iTunes solo vuelve a Last.fm si está habilitado.
    const refreshCandidate = async (cached) => {
        if (itunes) {
            try {
                return await itunes.refreshCandidate(cached);
            } catch (error) {
                if (isItunesVinyl(cached) || !lastFmUsable()) throw error;
            }
        }

        if (lastFmUsable()) {
            return callLastFm('refreshCandidate', cached);
        }
        throw new ArchivoConfigurationError('No hay ningún proveedor de metadatos activo para refrescar la ficha');
    };

    return {
        findCandidate,
        refreshCandidate
    };
};

module.exports = {
    createMetadataProvider
};
