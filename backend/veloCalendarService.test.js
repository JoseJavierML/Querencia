const {
    createVeloCalendarService,
    VeloDateOccupiedError
} = require('./veloCalendarService');
const {
    VeloValidationError,
    VeloTrackNotFoundError,
    VeloDuplicateDateError,
    VeloTrackHeardError
} = require('./veloService');

// 23/12/2026 a las 00:30 en Madrid: en UTC todavía es día 22.
const NOW = new Date('2026-12-22T23:30:00.000Z');
const VINYL_ID = 'a'.repeat(24);
const OTHER_VINYL_ID = 'b'.repeat(24);
const VINYLS = {
    [VINYL_ID]: { _id: VINYL_ID, title: 'Volando voy', artist: 'Camarón de la Isla', coverUrl: 'https://example.com/c.jpg', youtubeVideoId: '185796I1VWk' },
    [OTHER_VINYL_ID]: { _id: OTHER_VINYL_ID, title: 'Sin vídeo', artist: 'Alguien', youtubeVideoId: null }
};

const day = (key) => new Date(`${key}T00:00:00.000Z`);
const track = (key, overrides = {}) => ({
    _id: `pista-${key}`, releaseDate: day(key), title: `Canción ${key}`, artist: 'Artista', audioUrl: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', reflections: [], ...overrides
});

// Repositorio en memoria con la fecha única, como la colección.
const createVeloRepository = (tracks) => {
    let rows = tracks.map((row) => ({ ...row }));
    const at = (date) => rows.find((row) => row.releaseDate.getTime() === date.getTime());
    const save = (row, updates) => {
        const occupant = updates.releaseDate && at(updates.releaseDate);
        if (occupant && occupant !== row) {
            throw Object.assign(new Error('E11000'), { code: 11000 });
        }
        return Object.assign(row, updates);
    };
    const unheard = (id) => rows.find((row) => row._id === id && row.reflections.length === 0);
    return {
        dump: () => Object.fromEntries(rows.map((row) => [row.releaseDate.toISOString().slice(0, 10), row.title])),
        findBetween: jest.fn(async (from, to) => rows.filter(({ releaseDate }) => releaseDate >= from && releaseDate < to)),
        findReleaseDatesFrom: jest.fn(async (from) => rows.map(({ releaseDate }) => releaseDate).filter((date) => date >= from)),
        findByReleaseDate: jest.fn(async (date) => { const row = at(date); return row ? { ...row } : null; }),
        create: jest.fn(async (data) => {
            const row = save({ _id: `nueva-${rows.length}`, reflections: [] }, data);
            rows.push(row);
            return row;
        }),
        updateIfUnheard: jest.fn(async (id, updates) => { const row = unheard(id); return row ? save(row, updates) : null; }),
        updateById: jest.fn(async (id, updates) => save(rows.find((row) => row._id === id), updates)),
        deleteIfUnheard: jest.fn(async (id) => { const row = unheard(id); rows = rows.filter((other) => other !== row); return row || null; }),
        updateByVinylIdFrom: jest.fn(async () => 3)
    };
};

const createCalendar = (tracks = []) => {
    const veloRepository = createVeloRepository(tracks);
    const vinylRepository = { findById: jest.fn(async (id) => VINYLS[id] || null) };
    return { veloRepository, calendar: createVeloCalendarService({ veloRepository, vinylRepository, now: () => NOW }) };
};

describe('Mes del calendario', () => {
    test('usa el día de Madrid, no el del servidor', async () => {
        const { calendar } = createCalendar([track('2026-12-22'), track('2026-12-23'), track('2026-12-24')]);

        const { month, today, days } = await calendar.getMonth();

        expect([month, today, days.length]).toEqual(['2026-12', '2026-12-23', 31]);
        expect(days.slice(21, 25).map(({ date, status, track: item }) => [date, status, item && item.title])).toEqual([
            ['2026-12-22', 'past', 'Canción 2026-12-22'],
            ['2026-12-23', 'today', 'Canción 2026-12-23'],
            ['2026-12-24', 'future', 'Canción 2026-12-24'],
            ['2026-12-25', 'future', null]
        ]);
    });

    test('pide solo las pistas del mes, también en febrero y al cambiar de año', async () => {
        const { calendar, veloRepository } = createCalendar();

        expect((await calendar.getMonth({ month: '2028-02' })).days).toHaveLength(29);
        await calendar.getMonth({ month: '2026-12' });
        expect(veloRepository.findBetween).toHaveBeenLastCalledWith(day('2026-12-01'), day('2027-01-01'));
    });

    test('el cambio de hora no repite ni se salta ningún día', async () => {
        const { days } = await createCalendar().calendar.getMonth({ month: '2027-03' });

        expect(days.map(({ date }) => Number(date.slice(8)))).toEqual(Array.from({ length: 31 }, (_, index) => index + 1));
    });

    test.each(['2026-13', '2026-1', 'diciembre', '2026-12-01', ['2026-12']])('rechaza el mes «%s»', async (month) => {
        await expect(createCalendar().calendar.getMonth({ month })).rejects.toBeInstanceOf(VeloValidationError);
    });
});

describe('Días cubiertos', () => {
    const rangeFrom = (first, count) => Array.from({ length: count }, (_, index) => (
        track(new Date(day(first).getTime() + index * 86400000).toISOString().slice(0, 10))
    ));
    const coverageOf = async (tracks) => (await createCalendar(tracks).calendar.getMonth()).coverage;

    test('con 7 días seguidos a partir de mañana no avisa', async () => {
        expect(await coverageOf(rangeFrom('2026-12-23', 8))).toEqual({
            todayCovered: true, futureDays: 7, consecutiveDays: 7, firstEmptyDate: '2026-12-31', minimumDays: 7, isLow: false
        });
    });

    test('con 6 avisa, aunque haya más pistas después de un hueco', async () => {
        const tracks = [...rangeFrom('2026-12-24', 6), ...rangeFrom('2027-01-05', 10)];

        expect(await coverageOf(tracks)).toEqual({
            todayCovered: false, futureDays: 16, consecutiveDays: 6, firstEmptyDate: '2026-12-30', minimumDays: 7, isLow: true
        });
    });

    test('la pista de hoy no cuenta como día futuro', async () => {
        expect(await coverageOf([track('2026-12-23')])).toMatchObject({
            todayCovered: true, futureDays: 0, consecutiveDays: 0, firstEmptyDate: '2026-12-24', isLow: true
        });
    });
});

describe('Programar un disco', () => {
    test('copia los datos del disco en un día vacío', async () => {
        const { calendar, veloRepository } = createCalendar();

        await calendar.assignVinyl({ date: '2027-01-16', vinylId: VINYL_ID });

        expect(veloRepository.create).toHaveBeenCalledWith({
            releaseDate: day('2027-01-16'),
            audioUrl: 'https://www.youtube.com/watch?v=185796I1VWk',
            title: 'Volando voy',
            artist: 'Camarón de la Isla',
            coverUrl: 'https://example.com/c.jpg',
            vinylId: VINYL_ID
        });
    });

    test('no pisa un día ocupado sin confirmarlo y dice qué suena', async () => {
        const { calendar, veloRepository } = createCalendar([track('2027-01-10')]);

        await expect(calendar.assignVinyl({ date: '2027-01-10', vinylId: VINYL_ID }))
            .rejects.toMatchObject({ name: 'VeloDateOccupiedError', track: { title: 'Canción 2027-01-10' } });
        // Solo vale un `true` explícito.
        await expect(calendar.assignVinyl({ date: '2027-01-10', vinylId: VINYL_ID, replace: 'false' }))
            .rejects.toBeInstanceOf(VeloDateOccupiedError);
        expect(veloRepository.dump()).toEqual({ '2027-01-10': 'Canción 2027-01-10' });
    });

    test('al sustituir crea otra pista, para que una reflexión no cambie de canción', async () => {
        const { calendar } = createCalendar([track('2026-12-23')]);

        const result = await calendar.assignVinyl({ date: '2026-12-23', vinylId: VINYL_ID, replace: true });

        expect(result).toMatchObject({ title: 'Volando voy' });
        expect(result._id).not.toBe('pista-2026-12-23');
    });

    test('no sustituye una pista con reflexiones, ni siquiera confirmándolo', async () => {
        const { calendar, veloRepository } = createCalendar([track('2026-12-23', { reflections: [{ text: 'Me ha gustado' }] })]);

        await expect(calendar.assignVinyl({ date: '2026-12-23', vinylId: VINYL_ID, replace: true }))
            .rejects.toBeInstanceOf(VeloTrackHeardError);
        expect(veloRepository.dump()).toEqual({ '2026-12-23': 'Canción 2026-12-23' });
    });

    test('tampoco si la reflexión llega mientras se sustituye', async () => {
        const { calendar, veloRepository } = createCalendar([track('2026-12-23')]);
        veloRepository.deleteIfUnheard.mockResolvedValue(null);

        await expect(calendar.assignVinyl({ date: '2026-12-23', vinylId: VINYL_ID, replace: true }))
            .rejects.toBeInstanceOf(VeloTrackHeardError);
        expect(veloRepository.create).not.toHaveBeenCalled();
    });

    test('si falla al guardar la nueva, repone la que había', async () => {
        const { calendar, veloRepository } = createCalendar([track('2027-01-10')]);
        veloRepository.create.mockRejectedValueOnce(new Error('sin conexión'));

        await expect(calendar.assignVinyl({ date: '2027-01-10', vinylId: VINYL_ID, replace: true })).rejects.toThrow('sin conexión');
        expect(veloRepository.dump()).toEqual({ '2027-01-10': 'Canción 2027-01-10' });
    });

    test.each([
        ['un día pasado', { date: '2026-12-22', vinylId: VINYL_ID }],
        ['una fecha que no existe', { date: '2027-02-30', vinylId: VINYL_ID }],
        ['una fecha con hora', { date: '2027-01-10T10:00', vinylId: VINYL_ID }],
        ['un disco sin vídeo', { date: '2027-01-10', vinylId: OTHER_VINYL_ID }],
        ['un disco que no existe', { date: '2027-01-10', vinylId: 'c'.repeat(24) }],
        ['un identificador que no es un disco', { date: '2027-01-10', vinylId: { $ne: null } }],
        ['ningún disco', { date: '2027-01-10' }]
    ])('rechaza %s', async (_name, input) => {
        const { calendar, veloRepository } = createCalendar();

        await expect(calendar.assignVinyl(input)).rejects.toBeInstanceOf(VeloValidationError);
        expect(veloRepository.create).not.toHaveBeenCalled();
    });
});

describe('Mover y quitar', () => {
    test('mueve una pista a un día vacío y conserva su identificador', async () => {
        const { calendar, veloRepository } = createCalendar([track('2027-01-10')]);

        expect(await calendar.moveTrack({ from: '2027-01-10', to: '2027-01-16' })).toMatchObject({ _id: 'pista-2027-01-10' });
        expect(veloRepository.dump()).toEqual({ '2027-01-16': 'Canción 2027-01-10' });
    });

    test('sobre un día ocupado avisa y, al confirmarlo, intercambia las dos', async () => {
        const { calendar, veloRepository } = createCalendar([track('2027-01-10'), track('2027-01-11')]);

        await expect(calendar.moveTrack({ from: '2027-01-10', to: '2027-01-11' })).rejects.toBeInstanceOf(VeloDateOccupiedError);
        await calendar.moveTrack({ from: '2027-01-10', to: '2027-01-11', swap: true });

        expect(veloRepository.dump()).toEqual({ '2027-01-10': 'Canción 2027-01-11', '2027-01-11': 'Canción 2027-01-10' });
    });

    test('si el intercambio falla a medias, las dos vuelven a su día', async () => {
        const { calendar, veloRepository } = createCalendar([track('2027-01-10'), track('2027-01-11')]);
        const update = veloRepository.updateIfUnheard.getMockImplementation();
        veloRepository.updateIfUnheard
            .mockImplementationOnce(update)
            .mockImplementationOnce(update)
            .mockRejectedValueOnce(new Error('sin conexión'));

        await expect(calendar.moveTrack({ from: '2027-01-10', to: '2027-01-11', swap: true })).rejects.toThrow('sin conexión');
        expect(veloRepository.dump()).toEqual({ '2027-01-10': 'Canción 2027-01-10', '2027-01-11': 'Canción 2027-01-11' });
    });

    test('si otra persona ocupa el destino a la vez, lo dice', async () => {
        const { calendar, veloRepository } = createCalendar([track('2027-01-10')]);
        veloRepository.updateIfUnheard.mockRejectedValue(Object.assign(new Error('E11000'), { code: 11000 }));

        await expect(calendar.moveTrack({ from: '2027-01-10', to: '2027-01-16' })).rejects.toBeInstanceOf(VeloDuplicateDateError);
    });

    test('no mueve, intercambia ni quita una pista con reflexiones', async () => {
        const { calendar, veloRepository } = createCalendar([
            track('2026-12-23', { reflections: [{ text: 'Me ha gustado' }] }), track('2026-12-24')
        ]);

        await expect(calendar.moveTrack({ from: '2026-12-23', to: '2027-01-16' })).rejects.toBeInstanceOf(VeloTrackHeardError);
        await expect(calendar.moveTrack({ from: '2026-12-24', to: '2026-12-23', swap: true })).rejects.toBeInstanceOf(VeloTrackHeardError);
        await expect(calendar.removeTrack({ date: '2026-12-23' })).rejects.toBeInstanceOf(VeloTrackHeardError);
        expect(Object.keys(veloRepository.dump())).toEqual(['2026-12-23', '2026-12-24']);
    });

    test('quita la pista de un día futuro', async () => {
        const { calendar, veloRepository } = createCalendar([track('2027-01-10')]);

        await calendar.removeTrack({ date: '2027-01-10' });
        expect(veloRepository.dump()).toEqual({});
        await expect(calendar.removeTrack({ date: '2027-01-10' })).rejects.toBeInstanceOf(VeloTrackNotFoundError);
    });

    test.each([
        ['desde un día pasado', { from: '2026-12-22', to: '2027-01-10' }],
        ['a un día pasado', { from: '2027-01-10', to: '2026-12-22' }],
        ['al mismo día', { from: '2027-01-10', to: '2027-01-10' }]
    ])('no mueve %s', async (_name, input) => {
        const { calendar } = createCalendar([track('2026-12-22'), track('2027-01-10')]);
        await expect(calendar.moveTrack(input)).rejects.toBeInstanceOf(VeloValidationError);
    });
});

describe('Corrección de un disco ya programado', () => {
    test('actualiza sus pistas de hoy en adelante', async () => {
        const { calendar, veloRepository } = createCalendar();

        expect(await calendar.syncVinyl(VINYLS[VINYL_ID])).toBe(3);
        expect(veloRepository.updateByVinylIdFrom).toHaveBeenCalledWith(VINYL_ID, day('2026-12-23'), {
            title: 'Volando voy',
            artist: 'Camarón de la Isla',
            coverUrl: 'https://example.com/c.jpg',
            audioUrl: 'https://www.youtube.com/watch?v=185796I1VWk'
        });
    });

    test('si el disco se queda sin vídeo, conserva el audio programado', async () => {
        const { calendar, veloRepository } = createCalendar();

        await calendar.syncVinyl(VINYLS[OTHER_VINYL_ID]);
        expect(veloRepository.updateByVinylIdFrom.mock.calls[0][2]).not.toHaveProperty('audioUrl');
    });
});
