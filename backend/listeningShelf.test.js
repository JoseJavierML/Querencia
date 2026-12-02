/**
 * @jest-environment jsdom
 */
const {
    SHELF_LIMIT,
    SHELF_STORAGE_KEY,
    createListeningQueue,
    ordinal,
    renderShelf
} = require('./frontend/js/listeningShelf.js');

const disc = (id, overrides = {}) => ({
    _id: id,
    title: `Disco ${id}`,
    artist: 'Artista',
    coverUrl: null,
    youtubeVideoId: `vid${id}`.padEnd(11, 'x'),
    playable: true,
    ...overrides
});

const memoryStorage = (initial = {}) => {
    const data = { ...initial };
    return {
        data,
        getItem: jest.fn((key) => (key in data ? data[key] : null)),
        setItem: jest.fn((key, value) => { data[key] = String(value); })
    };
};

const ids = (queue) => queue.list().map((entry) => entry._id);

describe('Estante de escucha: modelo de la cola', () => {
    test('añade discos al final o en el hueco indicado y numera con ordinales', () => {
        const queue = createListeningQueue({ storage: memoryStorage() });

        expect(queue.add(disc('a'))).toEqual({ status: 'added', index: 0 });
        expect(queue.add(disc('b'))).toEqual({ status: 'added', index: 1 });
        expect(queue.add(disc('c'), 1)).toEqual({ status: 'added', index: 1 });

        expect(ids(queue)).toEqual(['a', 'c', 'b']);
        expect(ordinal(1)).toBe('1.º');
        expect(ordinal(3)).toBe('3.º');
    });

    test('rechaza duplicados, discos sin audio y un estante lleno', () => {
        const queue = createListeningQueue({ storage: memoryStorage(), limit: 2 });

        queue.add(disc('a'));
        expect(queue.add(disc('a'))).toEqual({ status: 'duplicate', index: 0 });
        expect(queue.add(disc('s', { youtubeVideoId: null }))).toEqual({ status: 'unplayable' });
        queue.add(disc('b'));
        expect(queue.add(disc('c'))).toEqual({ status: 'full' });
        expect(queue.add(null)).toEqual({ status: 'invalid' });

        expect(ids(queue)).toEqual(['a', 'b']);
    });

    test('reordena hacia delante y hacia atrás con el hueco de destino', () => {
        const queue = createListeningQueue({ storage: memoryStorage() });
        ['a', 'b', 'c', 'd'].forEach((id) => queue.add(disc(id)));

        expect(queue.move('d', 0)).toBe(true);
        expect(ids(queue)).toEqual(['d', 'a', 'b', 'c']);

        // Hueco 3 = entre «b» y «c»: «d» queda tercero.
        expect(queue.move('d', 3)).toBe(true);
        expect(ids(queue)).toEqual(['a', 'b', 'd', 'c']);

        expect(queue.move('a', 4)).toBe(true);
        expect(ids(queue)).toEqual(['b', 'd', 'c', 'a']);

        // Soltar en su propio hueco no cambia nada.
        expect(queue.move('d', 1)).toBe(false);
        expect(queue.move('d', 2)).toBe(false);
        expect(queue.move('x', 0)).toBe(false);
    });

    test('retira discos y saca el primero para el avance automático', () => {
        const queue = createListeningQueue({ storage: memoryStorage() });
        ['a', 'b', 'c'].forEach((id) => queue.add(disc(id)));

        expect(queue.remove('b')).toBe(true);
        expect(queue.remove('b')).toBe(false);
        expect(queue.shift()._id).toBe('a');
        expect(ids(queue)).toEqual(['c']);
        expect(queue.shift()._id).toBe('c');
        expect(queue.shift()).toBeNull();
    });

    test('guarda la cola en el almacenamiento y la recupera depurada', () => {
        const storage = memoryStorage();
        const queue = createListeningQueue({ storage });
        queue.add(disc('a', { title: 'Omega' }));
        queue.add(disc('b'));

        const saved = JSON.parse(storage.data[SHELF_STORAGE_KEY]);
        expect(saved.map((entry) => entry._id)).toEqual(['a', 'b']);
        expect(saved[0]).toEqual({
            _id: 'a',
            title: 'Omega',
            artist: 'Artista',
            coverUrl: null,
            youtubeVideoId: 'vidaxxxxxxx',
            playable: true
        });

        // Entradas repetidas, sin vídeo o con basura se descartan al leer.
        storage.data[SHELF_STORAGE_KEY] = JSON.stringify([
            saved[0], saved[0], { _id: 'z' }, 'texto', saved[1]
        ]);
        expect(ids(createListeningQueue({ storage }))).toEqual(['a', 'b']);

        storage.data[SHELF_STORAGE_KEY] = '{no es json';
        expect(ids(createListeningQueue({ storage }))).toEqual([]);
    });

    test('se sincroniza con el catálogo: retira discos desaparecidos y refresca datos', () => {
        const queue = createListeningQueue({ storage: memoryStorage() });
        ['a', 'b', 'c'].forEach((id) => queue.add(disc(id)));

        const catalog = new Map([
            ['a', disc('a', { title: 'Nuevo título' })],
            ['c', disc('c', { youtubeVideoId: '' })]
        ]);

        expect(queue.sync(catalog)).toBe(true);
        expect(queue.list()).toHaveLength(1);
        expect(queue.list()[0].title).toBe('Nuevo título');
        expect(queue.sync(catalog)).toBe(false);
    });

    test('funciona en memoria si el almacenamiento falla', () => {
        const storage = {
            getItem: () => { throw new Error('bloqueado'); },
            setItem: () => { throw new Error('sin espacio'); }
        };
        const queue = createListeningQueue({ storage });
        expect(queue.add(disc('a')).status).toBe('added');
        expect(ids(queue)).toEqual(['a']);
        expect(SHELF_LIMIT).toBe(12);
    });
});

describe('Estante de escucha: pintado', () => {
    test('pinta cada funda con su orden, título y controles accesibles', () => {
        const list = document.createElement('ol');
        const queue = createListeningQueue({ storage: memoryStorage() });
        queue.add(disc('a', { title: '<b>Volver</b>' }));
        queue.add(disc('b', { coverUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music/x/600x600bb.jpg' }));

        renderShelf(list, queue.list());

        const items = list.querySelectorAll('.shelf-item');
        expect(items).toHaveLength(2);
        expect(items[0].querySelector('.shelf-order').textContent).toBe('1.º');
        expect(items[1].querySelector('.shelf-order').textContent).toBe('2.º');
        expect(items[0].querySelector('.shelf-title').textContent).toBe('<b>Volver</b>');
        expect(items[0].querySelector('b')).toBeNull();
        expect(items[0].draggable).toBe(true);

        expect(items[0].querySelector('[data-shelf-action="left"]').disabled).toBe(true);
        expect(items[1].querySelector('[data-shelf-action="right"]').disabled).toBe(true);
        expect(items[0].querySelector('[data-shelf-action="remove"]').getAttribute('aria-label'))
            .toBe('Retirar <b>Volver</b> del estante');
        expect(items[1].querySelector('.shelf-sleeve img').getAttribute('src'))
            .toBe('https://is1-ssl.mzstatic.com/image/thumb/Music/x/300x300bb.jpg');
        expect(items[0].querySelector('.shelf-print').textContent).toBe('<b>Volver</b>');
    });
});
