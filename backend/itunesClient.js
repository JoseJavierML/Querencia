// Adaptador de la API pública de búsqueda de iTunes (catálogo de Apple Music).
// No necesita clave y es el proveedor principal de metadatos de El Archivo.
// Busca álbumes y los traduce al mismo formato que produce lastfmClient.js,
// de modo que el resto del servicio, la caché y la API no distinguen el origen.
const {
    MAX_TITLE_LENGTH,
    MAX_ARTIST_LENGTH,
    MAX_ALBUM_LENGTH,
    MAX_COVER_URL_LENGTH,
    MAX_LASTFM_ID_LENGTH,
    MAX_LASTFM_URL_LENGTH,
    MAX_TAGS,
    MAX_TAG_LENGTH,
    ITUNES_SEARCH_URL,
    ITUNES_LOOKUP_URL,
    DEFAULT_ITUNES_COUNTRY,
    ITUNES_SEARCH_LIMIT,
    ITUNES_ARTWORK_SIZE
} = require('./archivoConstants');
const {
    asArray,
    normalizeForComparison,
    normalizeGenreFromTags,
    normalizeTags,
    sanitizeUrl
} = require('./archivoUtils');
const {
    ArchivoNotFoundError,
    ArchivoUpstreamError
} = require('./archivoErrors');

const ITUNES_ID_PREFIX = 'itunes:';
// Las fichas creadas a partir de una canción guardan el identificador de la
// pista; las de un álbum, el de la colección.
const ITUNES_SONG_PREFIX = 'itunes:song:';
const ITUNES_HOSTS = ['music.apple.com', 'itunes.apple.com'];

// Sufijos de edición que iTunes añade al nombre del álbum y que no forman parte
// del título del disco: «(Remastered 2018)», «[feat. …]», «- Single», etc.
const EDITION_SUFFIX = /\s*[([][^)\]]*(remaster|edici|edition|deluxe|aniversario|anniversary|feat\.|ft\.|expanded|bonus|versi[oó]n|version)[^)\]]*[)\]]\s*$/i;
const RELEASE_TYPE_SUFFIX = /\s+-\s+(single|ep)\s*$/i;

const toSafeText = (value, maxLength) => {
    if (typeof value !== 'string') {
        return '';
    }
    return value.trim().replace(/\s+/g, ' ').slice(0, maxLength);
};

const cleanAlbumTitle = (value) => {
    let title = toSafeText(value, MAX_ALBUM_LENGTH);
    let previous;
    do {
        previous = title;
        title = title.replace(RELEASE_TYPE_SUFFIX, '').replace(EDITION_SUFFIX, '').trim();
    } while (title && title !== previous);
    return title || toSafeText(value, MAX_ALBUM_LENGTH);
};

// iTunes entrega la portada a 100 px; el mismo recurso existe a mayor tamaño.
const toLargeArtwork = (url, size = ITUNES_ARTWORK_SIZE) => {
    const safe = sanitizeUrl(url, MAX_COVER_URL_LENGTH);
    if (!safe) {
        return null;
    }
    return safe.replace(/\/\d+x\d+bb\.(jpg|png)$/i, `/${size}x${size}bb.jpg`);
};

// El enlace a Apple Music lleva un parámetro de seguimiento que no aporta nada.
const cleanStoreUrl = (url) => {
    const safe = sanitizeUrl(url, MAX_LASTFM_URL_LENGTH);
    if (!safe) {
        return null;
    }
    const parsed = new URL(safe);
    parsed.searchParams.delete('uo');
    return parsed.toString();
};

const extractYear = (releaseDate) => {
    const match = typeof releaseDate === 'string' ? releaseDate.match(/^(\d{4})/) : null;
    return match ? match[1] : null;
};

const isItunesVinyl = (vinyl) => {
    const info = vinyl && vinyl.lastFmInfo ? vinyl.lastFmInfo : {};
    if (typeof info.mbid === 'string' && info.mbid.startsWith(ITUNES_ID_PREFIX)) {
        return true;
    }
    try {
        return ITUNES_HOSTS.includes(new URL(info.url).hostname);
    } catch (error) {
        return false;
    }
};

const tokens = (value) => normalizeForComparison(value).split(' ').filter(Boolean);

// Para comparar títulos se ignoran los añadidos finales entre paréntesis o
// corchetes: «MALAMENTE (Cap.1: Augurio)» y «Despierta (feat. …) [Bulería]»
// son la misma canción que «MALAMENTE» y «Despierta».
const TRAILING_GROUP = /\s*[([][^()[\]]*[)\]]\s*$/;
const baseTitle = (value) => {
    let title = cleanAlbumTitle(value);
    let previous;
    do {
        previous = title;
        title = title.replace(RELEASE_TYPE_SUFFIX, '').replace(TRAILING_GROUP, '').trim();
    } while (title && title !== previous);
    return normalizeForComparison(title || value);
};

const sameTitle = (left, right) => {
    const a = baseTitle(left);
    const b = baseTitle(right);
    return Boolean(a) && a === b;
};

// «Bebo Valdés & Diego El Cigala» cuenta como Bebo Valdés.
const sameArtist = (candidate, wanted) => {
    const a = normalizeForComparison(candidate);
    const b = normalizeForComparison(wanted);
    if (!a || !b) return false;
    return a === b || ` ${a} `.includes(` ${b} `) || ` ${b} `.includes(` ${a} `);
};

const createItunesClient = ({
    requestJson,
    now,
    country = DEFAULT_ITUNES_COUNTRY,
    searchUrl = ITUNES_SEARCH_URL,
    lookupUrl = ITUNES_LOOKUP_URL
}) => {
    const storeCountry = typeof country === 'string' && /^[a-z]{2}$/i.test(country.trim())
        ? country.trim().toUpperCase()
        : DEFAULT_ITUNES_COUNTRY;

    const requestItunes = (baseUrl, params) => {
        const url = new URL(baseUrl);
        Object.entries({ country: storeCountry, ...params }).forEach(([key, value]) => {
            url.searchParams.set(key, String(value));
        });
        return requestJson(url.toString(), { Accept: 'application/json' }, 'iTunes');
    };

    const normalizeAlbum = (album, { durationMs = null } = {}) => {
        if (!album || typeof album !== 'object' || album.wrapperType !== 'collection') {
            return null;
        }

        const artist = toSafeText(album.artistName, MAX_ARTIST_LENGTH);
        const fullAlbum = toSafeText(album.collectionName, MAX_ALBUM_LENGTH);
        const title = cleanAlbumTitle(fullAlbum).slice(0, MAX_TITLE_LENGTH);
        if (!artist || !title) {
            return null;
        }

        const tags = normalizeTags([album.primaryGenreName], { maxTags: MAX_TAGS, maxTagLength: MAX_TAG_LENGTH });
        const collectionId = Number(album.collectionId);
        const id = Number.isInteger(collectionId) && collectionId > 0
            ? `${ITUNES_ID_PREFIX}${collectionId}`.slice(0, MAX_LASTFM_ID_LENGTH)
            : null;

        return {
            title,
            artist,
            album: fullAlbum || null,
            coverUrl: toLargeArtwork(album.artworkUrl100 || album.artworkUrl60),
            genre: normalizeGenreFromTags(tags),
            // Se conserva el subdocumento lastFmInfo para no cambiar el modelo ni el
            // contrato HTTP: iTunes no tiene oyentes, reproducciones ni sinopsis.
            lastFmInfo: {
                mbid: id,
                url: cleanStoreUrl(album.collectionViewUrl),
                listeners: 0,
                playcount: 0,
                duration: Number.isFinite(durationMs) && durationMs > 0 ? durationMs : null,
                published: extractYear(album.releaseDate),
                summary: '',
                tags,
                album: fullAlbum || null,
                fetchedAt: now()
            }
        };
    };

    const normalizeSong = (song) => {
        if (!song || typeof song !== 'object' || song.wrapperType !== 'track' || song.kind !== 'song') {
            return null;
        }

        const artist = toSafeText(song.artistName, MAX_ARTIST_LENGTH);
        const title = cleanAlbumTitle(toSafeText(song.trackName, MAX_TITLE_LENGTH)).slice(0, MAX_TITLE_LENGTH);
        if (!artist || !title) {
            return null;
        }

        const album = toSafeText(song.collectionName, MAX_ALBUM_LENGTH) || null;
        const tags = normalizeTags([song.primaryGenreName], { maxTags: MAX_TAGS, maxTagLength: MAX_TAG_LENGTH });
        const trackId = Number(song.trackId);
        const durationMs = Number(song.trackTimeMillis);

        return {
            title,
            artist,
            album,
            coverUrl: toLargeArtwork(song.artworkUrl100 || song.artworkUrl60),
            genre: normalizeGenreFromTags(tags),
            lastFmInfo: {
                mbid: Number.isInteger(trackId) && trackId > 0
                    ? `${ITUNES_SONG_PREFIX}${trackId}`.slice(0, MAX_LASTFM_ID_LENGTH)
                    : null,
                url: cleanStoreUrl(song.trackViewUrl || song.collectionViewUrl),
                listeners: 0,
                playcount: 0,
                duration: Number.isFinite(durationMs) && durationMs > 0 ? durationMs : null,
                published: extractYear(song.releaseDate),
                summary: '',
                tags,
                album,
                fetchedAt: now()
            }
        };
    };

    // Puntúa cada álbum frente a lo que se buscó. Ante un empate gana el primero,
    // que es el que iTunes considera más relevante.
    const scoreAlbum = (album, candidate, { query, artist, title }) => {
        const candidateTitle = normalizeForComparison(candidate.title);
        const candidateArtist = normalizeForComparison(candidate.artist);
        let score = 0;

        if (artist && title) {
            const wantedTitle = normalizeForComparison(title);
            const wantedArtist = normalizeForComparison(artist);
            if (candidateTitle === wantedTitle) score += 4;
            else if (candidateTitle.includes(wantedTitle) || wantedTitle.includes(candidateTitle)) score += 2;
            if (candidateArtist === wantedArtist) score += 4;
            else if (candidateArtist.includes(wantedArtist) || wantedArtist.includes(candidateArtist)) score += 2;
        }

        if (query) {
            const wanted = tokens(query);
            const available = new Set(tokens(`${candidate.artist} ${candidate.title}`));
            const covered = wanted.filter((token) => available.has(token)).length;
            score += wanted.length > 0 ? (3 * covered) / wanted.length : 0;
            if (candidateTitle === normalizeForComparison(query)) score += 2;
        }

        // A igualdad de coincidencia, un álbum completo antes que un sencillo.
        if (Number(album.trackCount) > 1 && !RELEASE_TYPE_SUFFIX.test(album.collectionName || '')) {
            score += 1;
        }
        return score;
    };

    // Suma la duración de las pistas del álbum; si la consulta falla, la ficha
    // simplemente no muestra la duración.
    const fetchAlbumDuration = async (collectionId) => {
        try {
            const data = await requestItunes(lookupUrl, { id: collectionId, entity: 'song' });
            const total = asArray(data && data.results)
                .filter((item) => item && item.wrapperType === 'track')
                .reduce((sum, track) => sum + (Number(track.trackTimeMillis) || 0), 0);
            return total > 0 ? total : null;
        } catch (error) {
            return null;
        }
    };

    const findCandidate = async ({ query, artist, title }) => {
        const term = artist && title ? `${artist} ${title}` : query;
        const data = await requestItunes(searchUrl, {
            term,
            media: 'music',
            entity: 'album',
            limit: ITUNES_SEARCH_LIMIT
        });

        let best = null;
        asArray(data && data.results).forEach((album) => {
            const candidate = normalizeAlbum(album);
            if (!candidate) return;
            const score = scoreAlbum(album, candidate, { query, artist, title });
            if (!best || score > best.score) {
                best = { album, candidate, score };
            }
        });

        if (!best) {
            throw new ArchivoNotFoundError('No se encontró ningún vinilo para esa búsqueda');
        }

        const durationMs = await fetchAlbumDuration(best.album.collectionId);
        return durationMs ? normalizeAlbum(best.album, { durationMs }) : best.candidate;
    };

    // Busca una coincidencia exacta de artista y título, primero entre las
    // canciones y después entre los álbumes. Devuelve null si no la hay: a
    // diferencia de findCandidate, nunca se conforma con el resultado más parecido.
    const findExactMatch = async ({ artist, title }) => {
        if (!artist || !title) {
            return null;
        }
        const term = `${artist} ${title}`;

        const songs = await requestItunes(searchUrl, { term, media: 'music', entity: 'song', limit: 25 });
        const song = asArray(songs && songs.results)
            .find((item) => item && sameArtist(item.artistName, artist) && sameTitle(item.trackName, title));
        const fromSong = normalizeSong(song);
        if (fromSong) {
            return fromSong;
        }

        const albums = await requestItunes(searchUrl, { term, media: 'music', entity: 'album', limit: ITUNES_SEARCH_LIMIT });
        const album = asArray(albums && albums.results)
            .find((item) => item && sameArtist(item.artistName, artist) && sameTitle(item.collectionName, title));
        if (!normalizeAlbum(album)) {
            return null;
        }
        const durationMs = await fetchAlbumDuration(album.collectionId);
        return normalizeAlbum(album, { durationMs });
    };

    // Varias opciones para que una persona elija. A diferencia de findCandidate, no decide cuál
    // es la buena ni consulta la duración de cada álbum.
    const searchCatalog = async ({ term, type = 'song', limit = ITUNES_SEARCH_LIMIT }) => {
        const isAlbum = type === 'album';
        const data = await requestItunes(searchUrl, {
            term,
            media: 'music',
            entity: isAlbum ? 'album' : 'song',
            limit
        });

        return asArray(data && data.results)
            .map((item) => (isAlbum ? normalizeAlbum(item) : normalizeSong(item)))
            .filter(Boolean);
    };

    const refreshSong = async (trackId) => {
        const data = await requestItunes(lookupUrl, { id: trackId });
        const song = asArray(data && data.results).find((item) => item && item.wrapperType === 'track');
        const normalized = normalizeSong(song);
        if (!normalized) {
            throw new ArchivoUpstreamError('iTunes no devolvió metadatos válidos para refrescar el vinilo');
        }
        return normalized;
    };

    const refreshCandidate = async (cached) => {
        const info = cached && cached.lastFmInfo ? cached.lastFmInfo : {};
        const mbid = typeof info.mbid === 'string' ? info.mbid : '';

        if (mbid.startsWith(ITUNES_SONG_PREFIX)) {
            return refreshSong(mbid.slice(ITUNES_SONG_PREFIX.length));
        }

        const id = mbid.startsWith(ITUNES_ID_PREFIX) ? mbid.slice(ITUNES_ID_PREFIX.length) : '';
        if (!id) {
            // Ficha sin identificador de iTunes (por ejemplo, una antigua de
            // Last.fm): solo se reemplaza si hay una coincidencia exacta.
            const exact = await findExactMatch({ artist: cached.artist, title: cached.title });
            if (!exact) {
                throw new ArchivoNotFoundError('iTunes no tiene una coincidencia exacta para este vinilo');
            }
            return exact;
        }

        const data = await requestItunes(lookupUrl, { id, entity: 'song' });
        const results = asArray(data && data.results);
        const album = results.find((item) => item && item.wrapperType === 'collection');
        const durationMs = results
            .filter((item) => item && item.wrapperType === 'track')
            .reduce((sum, track) => sum + (Number(track.trackTimeMillis) || 0), 0);
        const normalized = normalizeAlbum(album, { durationMs });

        if (!normalized) {
            throw new ArchivoUpstreamError('iTunes no devolvió metadatos válidos para refrescar el vinilo');
        }
        return normalized;
    };

    return {
        findCandidate,
        findExactMatch,
        searchCatalog,
        refreshCandidate,
        normalizeAlbum,
        normalizeSong
    };
};

module.exports = {
    createItunesClient,
    cleanAlbumTitle,
    isSameTitle: sameTitle,
    isItunesVinyl,
    toLargeArtwork,
    cleanStoreUrl,
    ITUNES_HOSTS
};
