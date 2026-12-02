const { planVinylMigration, buildAppleMusicSearchUrl } = require('./migrarDiscosItunes');

const NOW = new Date('2026-12-02T10:00:00.000Z');

const legacyVinyl = {
    _id: 'v1',
    artist: 'Paco de Lucía',
    title: 'Entre dos Aguas',
    genre: 'Sin clasificar',
    coverUrl: 'https://lastfm-img.freetls.fastly.net/i/u/300x300/abc.png',
    lastFmInfo: { mbid: 'mbid-lastfm', url: 'https://www.last.fm/music/Paco', duration: 361000, published: null }
};

const exactMatch = {
    title: 'Entre Dos Aguas',
    artist: 'Paco de Lucía',
    album: 'Fuente y Caudal',
    coverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/x.jpg/600x600bb.jpg',
    genre: 'Flamenco',
    lastFmInfo: {
        mbid: 'itunes:song:1440000001',
        url: 'https://music.apple.com/es/album/entre-dos-aguas/1440000000?i=1440000001',
        duration: null,
        published: '1973',
        tags: ['Flamenco'],
        summary: ''
    }
};

describe('Migración de los discos antiguos a iTunes', () => {
    test('con coincidencia exacta reclasifica el género y trae año, portada y enlace a Apple Music', async () => {
        const itunes = { findExactMatch: jest.fn().mockResolvedValue(exactMatch) };

        const plan = await planVinylMigration(legacyVinyl, { itunes, now: () => NOW });

        expect(itunes.findExactMatch).toHaveBeenCalledWith({ artist: 'Paco de Lucía', title: 'Entre dos Aguas' });
        expect(plan.matched).toBe(true);
        expect(plan.update).toEqual({
            genre: 'Flamenco',
            album: 'Fuente y Caudal',
            coverUrl: exactMatch.coverUrl,
            lastFmInfo: expect.objectContaining({
                mbid: 'itunes:song:1440000001',
                url: exactMatch.lastFmInfo.url,
                published: '1973',
                // Si iTunes no trae duración, se conserva la que había.
                duration: 361000
            })
        });
        expect(plan.update).not.toHaveProperty('title');
        expect(plan.update).not.toHaveProperty('catalogKey');
    });

    test('sin coincidencia exacta conserva los datos y solo cambia el enlace por una búsqueda en Apple Music', async () => {
        const itunes = { findExactMatch: jest.fn().mockResolvedValue(null) };

        const plan = await planVinylMigration(legacyVinyl, { itunes, now: () => NOW });

        expect(plan.matched).toBe(false);
        expect(plan.update).toEqual({
            lastFmInfo: {
                ...legacyVinyl.lastFmInfo,
                mbid: null,
                url: 'https://music.apple.com/es/search?term=Paco+de+Luc%C3%ADa+Entre+dos+Aguas',
                fetchedAt: NOW
            }
        });
    });

    test('es idempotente: un disco que ya tiene identificador de iTunes no se vuelve a consultar', async () => {
        const itunes = { findExactMatch: jest.fn() };

        const plan = await planVinylMigration(
            { ...legacyVinyl, lastFmInfo: { mbid: 'itunes:1436309944' } },
            { itunes }
        );

        expect(plan).toBeNull();
        expect(itunes.findExactMatch).not.toHaveBeenCalled();
    });

    test('el enlace de búsqueda apunta siempre a Apple Music', () => {
        const url = new URL(buildAppleMusicSearchUrl({ artist: 'Enrique Morente', title: 'Omega' }));

        expect(url.hostname).toBe('music.apple.com');
        expect(url.searchParams.get('term')).toBe('Enrique Morente Omega');
    });
});
