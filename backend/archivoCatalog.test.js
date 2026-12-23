const {
    ALL_GENRES,
    UNPLACED,
    WITHOUT_YEAR,
    applyTerritories,
    buildGenreFilters,
    coverSources,
    decadeOf,
    describeCatalog,
    filterCatalog,
    getVideoId,
    isPlayable,
    mergeDisc,
    normalizeCatalog
} = require('./frontend/js/archivoCatalog.js');
const { extractReleaseYear } = require('./archivoUtils');

const VIDEO_ID = 'abc123DEF45';

const payload = {
    total: 4,
    discos: [
        { _id: 'b', title: 'Soleá', artist: 'Paco de Lucía', genre: 'Flamenco', youtubeVideoId: null, playable: false, year: null },
        { _id: 'c', title: 'Kind of Blue', artist: 'Miles Davis', genre: 'Jazz', youtubeVideoId: VIDEO_ID, playable: true, year: 1959 },
        { _id: 'a', title: 'La leyenda del tiempo', artist: 'Camarón de la Isla', genre: 'Flamenco', youtubeVideoId: VIDEO_ID, playable: true, year: 1979 },
        { _id: 'a', title: 'Duplicado', artist: 'Camarón de la Isla', genre: 'Flamenco' },
        { title: 'Sin identificador' }
    ]
};

describe('Catálogo de la galería de El Archivo', () => {
    test('normaliza la lista plana: sin duplicados, sin entradas sin _id y en orden alfabético', () => {
        const discs = normalizeCatalog(payload);

        expect(discs.map((disc) => disc._id)).toEqual(['a', 'c', 'b']);
        expect(discs[0]).toMatchObject({ title: 'La leyenda del tiempo', year: 1979 });
        expect(discs[2].year).toBeNull();
        expect(normalizeCatalog({ discos: [{ _id: 'x', lastFmInfo: { published: '1973' } }] })[0].year).toBe(1973);
        expect(normalizeCatalog({ discos: [{ _id: 'y', year: 1979, lastFmInfo: { published: '1973' } }] })[0].year).toBe(1979);
        expect(normalizeCatalog({ cajones: [] })).toEqual([]);
        expect(normalizeCatalog(null)).toEqual([]);
    });

    test('completa título, artista y género cuando faltan', () => {
        const [disc] = normalizeCatalog({ discos: [{ _id: 7 }] });

        expect(disc).toMatchObject({
            _id: '7',
            title: 'Disco sin título',
            artist: 'Artista desconocido',
            genre: 'Sin clasificar',
            year: null
        });
    });

    test('construye los filtros de género con su recuento, del más poblado al menos', () => {
        const discs = normalizeCatalog(payload);

        expect(buildGenreFilters(discs)).toEqual([
            { label: 'Flamenco', total: 2 },
            { label: 'Jazz', total: 1 }
        ]);
        expect(buildGenreFilters([])).toEqual([]);
    });

    test('filtra por género y devuelve todo el catálogo sin filtro', () => {
        const discs = normalizeCatalog(payload);

        expect(filterCatalog(discs, { genre: 'Jazz' }).map((disc) => disc._id)).toEqual(['c']);
        expect(filterCatalog(discs, { genre: ALL_GENRES })).toHaveLength(3);
        expect(filterCatalog(discs)).not.toBe(discs);
    });

    test('combina género, procedencia y década, y trata aparte lo que no tiene dato', () => {
        const discs = applyTerritories(normalizeCatalog(payload), [
            { _id: 'a', territorios: ['cadiz'] },
            { _id: 'b', territorios: ['cadiz', 'madrid'] }
        ]);
        const ids = (filters) => filterCatalog(discs, filters).map(({ _id }) => _id);

        expect(ids({ territory: 'cadiz' })).toEqual(['a', 'b']);
        expect(ids({ territory: 'madrid' })).toEqual(['b']);
        expect(ids({ territory: UNPLACED })).toEqual(['c']);
        expect(ids({ decade: 1970 })).toEqual(['a']);
        expect(ids({ decade: WITHOUT_YEAR })).toEqual(['b']);
        expect(ids({ genre: 'Flamenco', territory: 'cadiz', decade: 1970 })).toEqual(['a']);
        expect(ids({ genre: 'Jazz', territory: 'cadiz' })).toEqual([]);
        expect(ids({ genre: 'Jazz', territory: UNPLACED, decade: 1950 })).toEqual(['c']);
    });

    test('la década sale del año, sin adivinarla cuando falta', () => {
        expect([1969, 1970, 1979, 2000].map((year) => decadeOf({ year }))).toEqual([1960, 1970, 1970, 2000]);
        expect(decadeOf({ year: null })).toBe(WITHOUT_YEAR);
    });

    test('incorpora el resultado del buscador en su sitio o sustituye la versión anterior', () => {
        const discs = normalizeCatalog(payload);

        const withNew = mergeDisc(discs, { _id: 'd', title: 'Ancestral', artist: 'Arcángel', genre: 'Flamenco' });
        expect(withNew.map((disc) => disc._id)).toEqual(['d', 'a', 'c', 'b']);

        const replaced = mergeDisc(discs, { _id: 'c', title: 'Kind of Blue', artist: 'Miles Davis', genre: 'Jazz', year: 1959, coverUrl: 'x' });
        expect(replaced).toHaveLength(3);
        expect(replaced.find((disc) => disc._id === 'c').coverUrl).toBe('x');

        expect(mergeDisc(discs, null)).toEqual(discs);
    });

    test('pide a Last.fm la portada en JPEG y ofrece la versión grande a pantallas densas', () => {
        expect(coverSources('https://lastfm-img.freetls.fastly.net/i/u/300x300/8f50dadf4d3d2becb1e9cbc1facc5325.png')).toEqual({
            src: 'https://lastfm-img.freetls.fastly.net/i/u/300x300/8f50dadf4d3d2becb1e9cbc1facc5325.jpg',
            srcset: 'https://lastfm-img.freetls.fastly.net/i/u/300x300/8f50dadf4d3d2becb1e9cbc1facc5325.jpg 300w, https://lastfm-img.freetls.fastly.net/i/u/500x500/8f50dadf4d3d2becb1e9cbc1facc5325.jpg 500w'
        });
        expect(coverSources('https://lastfm.freetls.fastly.net/i/u/8f50dadf4d3d2becb1e9cbc1facc5325.png').src)
            .toBe('https://lastfm.freetls.fastly.net/i/u/300x300/8f50dadf4d3d2becb1e9cbc1facc5325.jpg');
        const art = 'https://is1-ssl.mzstatic.com/image/thumb/Music118/v4/77/b4/52/77b45294/00602537646227.rgb.jpg';
        expect(coverSources(`${art}/600x600bb.jpg`)).toEqual({
            src: `${art}/300x300bb.jpg`,
            srcset: `${art}/300x300bb.jpg 300w, ${art}/600x600bb.jpg 600w`
        });
        expect(coverSources('https://example.com/cover.jpg')).toEqual({ src: 'https://example.com/cover.jpg', srcset: '' });
        expect(coverSources('')).toBeNull();
        expect(coverSources(null)).toBeNull();
    });

    test('solo considera reproducible un disco con identificador de YouTube válido', () => {
        expect(getVideoId({ youtubeVideoId: ` ${VIDEO_ID} ` })).toBe(VIDEO_ID);
        expect(getVideoId({ youtubeVideoId: 'corto' })).toBe('');
        expect(isPlayable({ playable: true, youtubeVideoId: VIDEO_ID })).toBe(true);
        expect(isPlayable({ playable: false, youtubeVideoId: VIDEO_ID })).toBe(false);
        expect(isPlayable({ playable: true, youtubeVideoId: null })).toBe(false);
    });

    test('resume el catálogo según el filtro activo', () => {
        expect(describeCatalog({ total: 0, visible: 0, genre: '' })).toBe('El Archivo todavía está vacío.');
        expect(describeCatalog({ total: 1, visible: 1, genre: '' })).toBe('1 disco en El Archivo.');
        expect(describeCatalog({ total: 29, visible: 29, genre: '' })).toBe('29 discos en El Archivo.');
        expect(describeCatalog({ total: 29, visible: 3, genre: 'Jazz' })).toBe('3 discos de Jazz, de 29 en El Archivo.');
        expect(describeCatalog({ total: 29, visible: 1, genre: 'Jazz', territory: 'Cádiz', decade: 'Década de 1990' }))
            .toBe('1 disco de Jazz · Cádiz · Década de 1990, de 29 en El Archivo.');
        expect(describeCatalog({ total: 29, visible: 2, genre: '', territory: 'Sin ubicar' }))
            .toBe('2 discos · Sin ubicar, de 29 en El Archivo.');
    });
});

describe('Año de publicación de Last.fm', () => {
    test('extrae el primer año plausible del texto libre', () => {
        expect(extractReleaseYear('12 Mar 2004, 00:00')).toBe(2004);
        expect(extractReleaseYear('1979')).toBe(1979);
        expect(extractReleaseYear('Reeditado 1999 (orig. 1959)')).toBe(1999);
    });

    test('devuelve null cuando no hay un año reconocible', () => {
        expect(extractReleaseYear('')).toBeNull();
        expect(extractReleaseYear('31415')).toBeNull();
        expect(extractReleaseYear('sin fecha')).toBeNull();
        expect(extractReleaseYear(null)).toBeNull();
        expect(extractReleaseYear(2004)).toBeNull();
    });
});
