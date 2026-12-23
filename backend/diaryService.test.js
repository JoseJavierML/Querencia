const {
    createDiaryService,
    DiaryValidationError,
    DiaryUserNotFoundError,
    DiaryEntryNotFoundError
} = require('./diaryService');

const createFakes = () => ({
    diaryRepository: {
        create: jest.fn(),
        findByUserId: jest.fn(),
        deleteByIdForUser: jest.fn()
    },
    userRepository: {
        findByEmail: jest.fn()
    }
});

describe('Servicio del diario', () => {
    let diaryRepository;
    let userRepository;
    let service;

    beforeEach(() => {
        const fakes = createFakes();
        diaryRepository = fakes.diaryRepository;
        userRepository = fakes.userRepository;
        service = createDiaryService({ diaryRepository, userRepository });
    });

    test('crea una entrada recortando el texto y usando el ObjectId del usuario', async () => {
        const userId = 'usuario-1';
        const entry = { _id: 'entrada-1', text: 'Hoy escuché un disco', title: '', userId };
        userRepository.findByEmail.mockResolvedValue({ _id: userId });
        diaryRepository.create.mockResolvedValue(entry);

        const result = await service.createEntry({
            email: 'ana@uclm.es',
            text: '  Hoy escuché un disco  '
        });

        expect(userRepository.findByEmail).toHaveBeenCalledWith('ana@uclm.es');
        expect(diaryRepository.create).toHaveBeenCalledWith({
            text: 'Hoy escuché un disco',
            title: '',
            userId
        });
        expect(result).toBe(entry);
    });

    test('crea una entrada recortando también el título', async () => {
        const entry = { _id: 'entrada-1', text: 'Hoy escuché un disco', title: 'Mi primer eco', userId: 'usuario-1' };
        userRepository.findByEmail.mockResolvedValue({ _id: 'usuario-1' });
        diaryRepository.create.mockResolvedValue(entry);

        const result = await service.createEntry({
            email: 'ana@uclm.es',
            text: 'Hoy escuché un disco',
            title: '  Mi primer eco  '
        });

        expect(diaryRepository.create).toHaveBeenCalledWith({
            text: 'Hoy escuché un disco',
            title: 'Mi primer eco',
            userId: 'usuario-1'
        });
        expect(result).toBe(entry);
    });

    test('rechaza un texto ausente o que no sea string', async () => {
        await expect(service.createEntry({ email: 'ana@uclm.es' }))
            .rejects.toBeInstanceOf(DiaryValidationError);
        await expect(service.createEntry({ email: 'ana@uclm.es', text: 42 }))
            .rejects.toBeInstanceOf(DiaryValidationError);

        expect(userRepository.findByEmail).not.toHaveBeenCalled();
        expect(diaryRepository.create).not.toHaveBeenCalled();
    });

    test('rechaza un texto vacío o formado solo por espacios', async () => {
        await expect(service.createEntry({ email: 'ana@uclm.es', text: '   ' }))
            .rejects.toThrow('El texto no puede estar vacío');

        expect(diaryRepository.create).not.toHaveBeenCalled();
    });

    test('rechaza un texto que supera el límite configurado', async () => {
        service = createDiaryService({
            diaryRepository,
            userRepository,
            maxTextLength: 10
        });

        await expect(service.createEntry({ email: 'ana@uclm.es', text: 'a'.repeat(11) }))
            .rejects.toThrow('no puede superar los 10 caracteres');

        expect(diaryRepository.create).not.toHaveBeenCalled();
    });

    test('acepta un texto que cabe exactamente en el límite configurado', async () => {
        service = createDiaryService({
            diaryRepository,
            userRepository,
            maxTextLength: 10
        });
        userRepository.findByEmail.mockResolvedValue({ _id: 'usuario-1' });
        diaryRepository.create.mockResolvedValue({ text: 'a'.repeat(10) });

        await service.createEntry({ email: 'ana@uclm.es', text: 'a'.repeat(10) });

        expect(diaryRepository.create).toHaveBeenCalledWith({
            text: 'a'.repeat(10),
            title: '',
            userId: 'usuario-1'
        });
    });

    test('usa 5000 caracteres como límite por defecto', async () => {
        userRepository.findByEmail.mockResolvedValue({ _id: 'usuario-1' });
        diaryRepository.create.mockResolvedValue({ text: 'a'.repeat(5000) });

        await service.createEntry({ email: 'ana@uclm.es', text: 'a'.repeat(5000) });
        expect(diaryRepository.create).toHaveBeenCalled();

        await expect(service.createEntry({ email: 'ana@uclm.es', text: 'a'.repeat(5001) }))
            .rejects.toThrow('no puede superar los 5000 caracteres');
    });

    test('rechaza un título que no sea string', async () => {
        await expect(service.createEntry({
            email: 'ana@uclm.es',
            text: 'hola',
            title: 42
        })).rejects.toThrow('El título debe ser texto');

        expect(diaryRepository.create).not.toHaveBeenCalled();
    });

    test('rechaza un título de más de 50 caracteres', async () => {
        await expect(service.createEntry({
            email: 'ana@uclm.es',
            text: 'hola',
            title: 'a'.repeat(51)
        })).rejects.toThrow('no puede superar los 50 caracteres');

        expect(diaryRepository.create).not.toHaveBeenCalled();
    });

    test('acepta un título de exactamente 50 caracteres', async () => {
        userRepository.findByEmail.mockResolvedValue({ _id: 'usuario-1' });
        diaryRepository.create.mockResolvedValue({ title: 'a'.repeat(50) });

        await service.createEntry({
            email: 'ana@uclm.es',
            text: 'hola',
            title: 'a'.repeat(50)
        });

        expect(diaryRepository.create).toHaveBeenCalledWith({
            text: 'hola',
            title: 'a'.repeat(50),
            userId: 'usuario-1'
        });
    });

    test('lanza un error de dominio si el usuario de la sesión no existe', async () => {
        userRepository.findByEmail.mockResolvedValue(null);

        await expect(service.createEntry({ email: 'fantasma@uclm.es', text: 'hola' }))
            .rejects.toBeInstanceOf(DiaryUserNotFoundError);
        expect(diaryRepository.create).not.toHaveBeenCalled();
    });

    test('lista las entradas del usuario autenticado', async () => {
        const entries = [
            { _id: 'entrada-2', text: 'Segunda', title: '', userId: 'usuario-1' },
            { _id: 'entrada-1', text: 'Primera', title: '', userId: 'usuario-1' }
        ];
        userRepository.findByEmail.mockResolvedValue({ _id: 'usuario-1' });
        diaryRepository.findByUserId.mockResolvedValue(entries);

        const result = await service.listEntries({ email: 'ana@uclm.es' });

        expect(userRepository.findByEmail).toHaveBeenCalledWith('ana@uclm.es');
        expect(diaryRepository.findByUserId).toHaveBeenCalledWith('usuario-1');
        expect(result).toBe(entries);
    });

    test('no lista entradas si el usuario de la sesión no existe', async () => {
        userRepository.findByEmail.mockResolvedValue(null);

        await expect(service.listEntries({ email: 'fantasma@uclm.es' }))
            .rejects.toBeInstanceOf(DiaryUserNotFoundError);
        expect(diaryRepository.findByUserId).not.toHaveBeenCalled();
    });

    test('elimina una entrada del usuario autenticado', async () => {
        const entry = { _id: 'entrada-1', text: 'Primera', userId: 'usuario-1' };
        userRepository.findByEmail.mockResolvedValue({ _id: 'usuario-1' });
        diaryRepository.deleteByIdForUser.mockResolvedValue(entry);

        const result = await service.deleteEntry({
            email: 'ana@uclm.es',
            id: 'entrada-1'
        });

        expect(diaryRepository.deleteByIdForUser).toHaveBeenCalledWith('entrada-1', 'usuario-1');
        expect(result).toBe(entry);
    });

    test('lanza un error de dominio si el eco no existe o es de otro usuario', async () => {
        userRepository.findByEmail.mockResolvedValue({ _id: 'usuario-1' });
        diaryRepository.deleteByIdForUser.mockResolvedValue(null);

        await expect(service.deleteEntry({ email: 'ana@uclm.es', id: 'entrada-ajena' }))
            .rejects.toBeInstanceOf(DiaryEntryNotFoundError);
    });

    test('no intenta borrar si el usuario de la sesión no existe', async () => {
        userRepository.findByEmail.mockResolvedValue(null);

        await expect(service.deleteEntry({ email: 'fantasma@uclm.es', id: 'entrada-1' }))
            .rejects.toBeInstanceOf(DiaryUserNotFoundError);
        expect(diaryRepository.deleteByIdForUser).not.toHaveBeenCalled();
    });
});

describe('Envíos repetidos', () => {
    const REQUEST_ID = '3f0c2f0e-6f0a-4c55-9f43-0b9d6f1f2a11';
    const SAVED = { _id: 'eco-1', text: 'Escrito en el tren', userId: 'usuario-1', clientRequestId: REQUEST_ID };
    let diaryRepository;
    let vinylRepository;
    let service;

    beforeEach(() => {
        diaryRepository = { create: jest.fn(async (entry) => ({ _id: 'eco-1', ...entry })), findByClientRequestId: jest.fn(async () => null) };
        vinylRepository = { findById: jest.fn(async () => null) };
        service = createDiaryService({ diaryRepository, vinylRepository, userRepository: { findByEmail: async () => ({ _id: 'usuario-1' }) } });
    });

    const create = (overrides) => service.createEntry({ email: 'ana@uclm.es', text: 'Escrito en el tren', clientRequestId: REQUEST_ID, ...overrides });

    test('la primera vez guarda el eco con su identificador', async () => {
        expect((await create()).repeated).toBeUndefined();
        expect(diaryRepository.create).toHaveBeenCalledWith({ text: 'Escrito en el tren', title: '', userId: 'usuario-1', clientRequestId: REQUEST_ID });
    });

    test('si ya estaba guardado devuelve ese eco, aunque su disco ya no exista', async () => {
        diaryRepository.findByClientRequestId.mockResolvedValue(SAVED);

        expect(await create({ vinylId: '64b000000000000000000001' })).toEqual({ ...SAVED, repeated: true });
        expect(diaryRepository.findByClientRequestId).toHaveBeenCalledWith('usuario-1', REQUEST_ID);
        expect(diaryRepository.create).not.toHaveBeenCalled();
    });

    test('si dos envíos llegan a la vez, el que pierde devuelve el eco del otro', async () => {
        diaryRepository.create.mockRejectedValue(Object.assign(new Error('E11000'), { code: 11000 }));
        diaryRepository.findByClientRequestId.mockResolvedValueOnce(null).mockResolvedValueOnce(SAVED);

        expect(await create()).toEqual({ ...SAVED, repeated: true });
    });

    test('cualquier otro fallo al guardar no se disfraza de repetición', async () => {
        diaryRepository.create.mockRejectedValue(new Error('Sin conexión'));
        await expect(create()).rejects.toThrow('Sin conexión');
        expect(diaryRepository.findByClientRequestId).toHaveBeenCalledTimes(1);
    });

    test.each(['', 'corto', 'x'.repeat(65), 'con espacios y más de 16', 42, { $ne: null }])('rechaza el identificador %j', async (clientRequestId) => {
        await expect(create({ clientRequestId })).rejects.toBeInstanceOf(DiaryValidationError);
        expect(diaryRepository.create).not.toHaveBeenCalled();
    });

    test('conserva la fecha en que se escribió, pero nunca una futura', async () => {
        await create({ writtenAt: '2026-12-20T08:30:00.000Z' });
        expect(diaryRepository.create.mock.calls[0][0].createdAt).toEqual(new Date('2026-12-20T08:30:00.000Z'));

        await create({ writtenAt: '2999-01-01T00:00:00.000Z' });
        expect(diaryRepository.create.mock.calls[1][0].createdAt.getTime()).toBeLessThanOrEqual(Date.now());
    });

    test.each(['ayer', 5, {}])('rechaza la fecha %j', async (writtenAt) => {
        await expect(create({ writtenAt })).rejects.toBeInstanceOf(DiaryValidationError);
    });
});
