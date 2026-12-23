const {
    createDebateService,
    DebateValidationError,
    DebateUserNotFoundError,
    DebateNotFoundError
} = require('./debateService');
const {
    MAX_TITLE_LENGTH,
    MAX_CONTENT_LENGTH
} = require('./debateConstants');

const NOW = new Date('2026-12-23T10:00:00.000Z');
const TOMORROW = '2026-12-24T18:00:00.000Z';

const createFakes = () => ({
    debateRepository: {
        create: jest.fn(),
        findAll: jest.fn(),
        findPublished: jest.fn(),
        findById: jest.fn(),
        updateById: jest.fn(),
        deleteById: jest.fn(),
        toggleReaction: jest.fn()
    },
    userRepository: {
        findByEmail: jest.fn()
    }
});

describe('Servicio de debates', () => {
    let debateRepository;
    let userRepository;
    let service;

    beforeEach(() => {
        const fakes = createFakes();
        debateRepository = fakes.debateRepository;
        userRepository = fakes.userRepository;
        service = createDebateService({ debateRepository, userRepository, now: () => NOW });
    });

    test('crea un debate recortando título y contenido y usando el ObjectId del autor', async () => {
        const authorId = 'usuario-1';
        const debate = { _id: 'debate-1', title: 'Título', content: 'Contenido', authorId };
        userRepository.findByEmail.mockResolvedValue({ _id: authorId });
        debateRepository.create.mockResolvedValue(debate);

        const result = await service.createDebate({
            email: 'admin@querencia.es',
            title: '  Título  ',
            content: '  Contenido  '
        });

        expect(userRepository.findByEmail).toHaveBeenCalledWith('admin@querencia.es');
        expect(debateRepository.create).toHaveBeenCalledWith({
            title: 'Título',
            content: 'Contenido',
            coverImageUrl: null,
            isAnonymous: false,
            authorId
        });
        expect(result).toBe(debate);
    });

    test('crea un debate con la URL de portada normalizada', async () => {
        const authorId = 'usuario-1';
        const debate = {
            _id: 'debate-1',
            title: 'Título',
            content: 'Contenido',
            coverImageUrl: 'https://example.com/portada.jpg'
        };
        userRepository.findByEmail.mockResolvedValue({ _id: authorId });
        debateRepository.create.mockResolvedValue(debate);

        const result = await service.createDebate({
            email: 'admin@querencia.es',
            title: 'Título',
            content: 'Contenido',
            coverImageUrl: '  https://example.com/portada.jpg  '
        });

        expect(debateRepository.create).toHaveBeenCalledWith({
            title: 'Título',
            content: 'Contenido',
            coverImageUrl: 'https://example.com/portada.jpg',
            isAnonymous: false,
            authorId
        });
        expect(result).toBe(debate);
    });

    test('crea un debate anónimo cuando se solicita', async () => {
        const authorId = 'usuario-1';
        const debate = { _id: 'debate-1', title: 'Título', content: 'Contenido', isAnonymous: true };
        userRepository.findByEmail.mockResolvedValue({ _id: authorId });
        debateRepository.create.mockResolvedValue(debate);

        const result = await service.createDebate({
            email: 'admin@querencia.es',
            title: 'Título',
            content: 'Contenido',
            isAnonymous: true
        });

        expect(debateRepository.create).toHaveBeenCalledWith({
            title: 'Título',
            content: 'Contenido',
            coverImageUrl: null,
            isAnonymous: true,
            authorId
        });
        expect(result).toBe(debate);
    });

    test('rechaza un valor de anonimato que no sea booleano', async () => {
        await expect(service.createDebate({
            email: 'admin@querencia.es',
            title: 'Título',
            content: 'Contenido',
            isAnonymous: 'true'
        })).rejects.toBeInstanceOf(DebateValidationError);

        expect(userRepository.findByEmail).not.toHaveBeenCalled();
        expect(debateRepository.create).not.toHaveBeenCalled();
    });

    test('rechaza una URL de portada que no sea http o https', async () => {
        await expect(service.createDebate({
            email: 'admin@querencia.es',
            title: 'Título',
            content: 'Contenido',
            coverImageUrl: 'javascript:alert(1)'
        })).rejects.toBeInstanceOf(DebateValidationError);

        await expect(service.createDebate({
            email: 'admin@querencia.es',
            title: 'Título',
            content: 'Contenido',
            coverImageUrl: 42
        })).rejects.toBeInstanceOf(DebateValidationError);

        expect(userRepository.findByEmail).not.toHaveBeenCalled();
        expect(debateRepository.create).not.toHaveBeenCalled();
    });

    test('rechaza un título ausente o que no sea texto', async () => {
        await expect(service.createDebate({ email: 'admin@querencia.es', content: 'Contenido' }))
            .rejects.toBeInstanceOf(DebateValidationError);
        await expect(service.createDebate({ email: 'admin@querencia.es', title: 42, content: 'Contenido' }))
            .rejects.toBeInstanceOf(DebateValidationError);

        expect(userRepository.findByEmail).not.toHaveBeenCalled();
        expect(debateRepository.create).not.toHaveBeenCalled();
    });

    test('rechaza un título vacío o formado solo por espacios', async () => {
        await expect(service.createDebate({
            email: 'admin@querencia.es',
            title: '   ',
            content: 'Contenido'
        })).rejects.toThrow('El título no puede estar vacío');

        expect(debateRepository.create).not.toHaveBeenCalled();
    });

    test(`rechaza un título de más de ${MAX_TITLE_LENGTH} caracteres`, async () => {
        await expect(service.createDebate({
            email: 'admin@querencia.es',
            title: 'a'.repeat(MAX_TITLE_LENGTH + 1),
            content: 'Contenido'
        })).rejects.toThrow(`no puede superar los ${MAX_TITLE_LENGTH} caracteres`);

        expect(debateRepository.create).not.toHaveBeenCalled();
    });

    test('rechaza un contenido ausente o que no sea texto', async () => {
        await expect(service.createDebate({ email: 'admin@querencia.es', title: 'Título' }))
            .rejects.toBeInstanceOf(DebateValidationError);
        await expect(service.createDebate({ email: 'admin@querencia.es', title: 'Título', content: 42 }))
            .rejects.toBeInstanceOf(DebateValidationError);

        expect(userRepository.findByEmail).not.toHaveBeenCalled();
        expect(debateRepository.create).not.toHaveBeenCalled();
    });

    test('rechaza un contenido vacío o formado solo por espacios', async () => {
        await expect(service.createDebate({
            email: 'admin@querencia.es',
            title: 'Título',
            content: '   '
        })).rejects.toThrow('El contenido no puede estar vacío');

        expect(debateRepository.create).not.toHaveBeenCalled();
    });

    test(`rechaza un contenido de más de ${MAX_CONTENT_LENGTH} caracteres`, async () => {
        await expect(service.createDebate({
            email: 'admin@querencia.es',
            title: 'Título',
            content: 'a'.repeat(MAX_CONTENT_LENGTH + 1)
        })).rejects.toThrow(`no puede superar los ${MAX_CONTENT_LENGTH} caracteres`);

        expect(debateRepository.create).not.toHaveBeenCalled();
    });

    test('lanza un error de dominio si el autor no existe', async () => {
        userRepository.findByEmail.mockResolvedValue(null);

        await expect(service.createDebate({
            email: 'fantasma@querencia.es',
            title: 'Título',
            content: 'Contenido'
        })).rejects.toBeInstanceOf(DebateUserNotFoundError);

        expect(debateRepository.create).not.toHaveBeenCalled();
    });

    test('lista los debates sin usuario cuando la lectura es pública', async () => {
        const debates = [{ _id: 'debate-1' }];
        debateRepository.findPublished.mockResolvedValue(debates);

        const result = await service.listDebates();

        expect(userRepository.findByEmail).not.toHaveBeenCalled();
        expect(debateRepository.findPublished).toHaveBeenCalledWith(NOW);
        expect(debateRepository.findAll).not.toHaveBeenCalled();
        expect(result).toEqual({ debates, viewerId: null });
    });

    test('lista los debates con el ObjectId del usuario autenticado', async () => {
        const debates = [{ _id: 'debate-1' }];
        userRepository.findByEmail.mockResolvedValue({ _id: 'usuario-1' });
        debateRepository.findPublished.mockResolvedValue(debates);

        const result = await service.listDebates({ email: 'ana@uclm.es' });

        expect(userRepository.findByEmail).toHaveBeenCalledWith('ana@uclm.es');
        expect(result).toEqual({ debates, viewerId: 'usuario-1' });
    });

    test('no lista si el usuario del token ya no existe', async () => {
        userRepository.findByEmail.mockResolvedValue(null);

        await expect(service.listDebates({ email: 'fantasma@querencia.es' }))
            .rejects.toBeInstanceOf(DebateUserNotFoundError);

        expect(debateRepository.findPublished).not.toHaveBeenCalled();
    });

    test('rechaza una reacción desconocida antes de buscar al usuario', async () => {
        await expect(service.reactToDebate({
            email: 'ana@uclm.es',
            id: 'debate-1',
            reaction: 'reaccion-inventada'
        })).rejects.toBeInstanceOf(DebateValidationError);

        expect(userRepository.findByEmail).not.toHaveBeenCalled();
        expect(debateRepository.toggleReaction).not.toHaveBeenCalled();
    });

    test.each(['profundo', 'melancolico', 'rompeEsquemas'])(
        'alterna la reacción válida %s y devuelve el debate actualizado',
        async (reaction) => {
            const debate = { _id: 'debate-1', reactions: { [reaction]: ['usuario-1'] } };
            userRepository.findByEmail.mockResolvedValue({ _id: 'usuario-1' });
            debateRepository.toggleReaction.mockResolvedValue({ debate, reacted: true });

            const result = await service.reactToDebate({
                email: 'ana@uclm.es',
                id: 'debate-1',
                reaction
            });

            expect(debateRepository.toggleReaction).toHaveBeenCalledWith(
                'debate-1',
                reaction,
                'usuario-1',
                NOW
            );
            expect(result).toEqual({
                debate,
                reacted: true,
                viewerId: 'usuario-1'
            });
        }
    );

    test('lanza un error de dominio si el debate no existe', async () => {
        userRepository.findByEmail.mockResolvedValue({ _id: 'usuario-1' });
        debateRepository.toggleReaction.mockResolvedValue(null);

        await expect(service.reactToDebate({
            email: 'ana@uclm.es',
            id: 'debate-inexistente',
            reaction: 'profundo'
        })).rejects.toBeInstanceOf(DebateNotFoundError);
    });

    test('no reacciona si el usuario de la sesión no existe', async () => {
        userRepository.findByEmail.mockResolvedValue(null);

        await expect(service.reactToDebate({
            email: 'fantasma@querencia.es',
            id: 'debate-1',
            reaction: 'profundo'
        })).rejects.toBeInstanceOf(DebateUserNotFoundError);

        expect(debateRepository.toggleReaction).not.toHaveBeenCalled();
    });

    test('elimina un debate existente', async () => {
        const debate = { _id: 'debate-1' };
        debateRepository.deleteById.mockResolvedValue(debate);

        const result = await service.deleteDebate({ id: 'debate-1' });

        expect(debateRepository.deleteById).toHaveBeenCalledWith('debate-1');
        expect(result).toBe(debate);
    });

    test('lanza un error de dominio al eliminar un debate inexistente', async () => {
        debateRepository.deleteById.mockResolvedValue(null);

        await expect(service.deleteDebate({ id: 'debate-inexistente' }))
            .rejects.toBeInstanceOf(DebateNotFoundError);
    });

    describe('borradores y programación', () => {
        const DRAFT = { title: 'Título', content: 'Contenido', status: 'borrador' };
        const PUBLISHED = { ...DRAFT, status: 'publicado' };

        beforeEach(() => {
            userRepository.findByEmail.mockResolvedValue({ _id: 'admin-1' });
            debateRepository.create.mockImplementation(async (data) => data);
            debateRepository.updateById.mockImplementation(async (id, updates) => ({ _id: id, ...updates }));
        });

        test('crear sin estado, como la carga por script, no guarda ni estado ni fecha', async () => {
            await service.createDebate({ email: 'admin@querencia.es', title: 'Título', content: 'Contenido' });

            const [data] = debateRepository.create.mock.calls[0];
            expect(data).not.toHaveProperty('status');
            expect(data).not.toHaveProperty('publishedAt');
        });

        test.each([
            ['un borrador no tiene fecha, aunque se envíe', { ...DRAFT, publishedAt: TOMORROW }, 'borrador', null],
            ['publicar sin fecha es publicar ahora', PUBLISHED, 'publicado', NOW],
            ['una fecha futura lo programa', { ...PUBLISHED, publishedAt: TOMORROW }, 'publicado', new Date(TOMORROW)],
            ['admite la hora con desfase', { ...PUBLISHED, publishedAt: '2026-12-24T19:00:00+01:00' }, 'publicado', new Date(TOMORROW)]
        ])('%s', async (_name, input, status, publishedAt) => {
            expect(await service.createDebate({ ...input, email: 'admin@querencia.es' }))
                .toMatchObject({ status, publishedAt });
        });

        test.each([
            ['un estado inventado', { ...DRAFT, status: 'oculto' }],
            ['un estado vacío', { ...DRAFT, status: null }],
            ['una fecha pasada', { ...PUBLISHED, publishedAt: '2026-12-23T09:59:00.000Z' }],
            ['una fecha sin zona horaria', { ...PUBLISHED, publishedAt: '2026-12-24T18:00' }],
            ['una fecha que no existe', { ...PUBLISHED, publishedAt: '2026-13-40T18:00:00Z' }],
            ['un número', { ...PUBLISHED, publishedAt: 1798200000000 }]
        ])('rechaza %s', async (_name, input) => {
            await expect(service.createDebate({ ...input, email: 'admin@querencia.es' }))
                .rejects.toBeInstanceOf(DebateValidationError);
            expect(debateRepository.create).not.toHaveBeenCalled();
        });

        test('editar un debate antiguo no le pone fecha ni lo mueve de sitio', async () => {
            debateRepository.findById.mockResolvedValue({ _id: 'd1', createdAt: new Date('2026-11-01T10:00:00Z') });

            expect(await service.updateDebate({ ...PUBLISHED, id: 'd1' }))
                .toMatchObject({ status: 'publicado', publishedAt: null, state: 'publicado' });
        });

        test.each([
            ['un borrador', { status: 'borrador', publishedAt: null }],
            ['un programado', { status: 'publicado', publishedAt: new Date(TOMORROW) }]
        ])('publicar %s sin fecha lo publica ahora', async (_name, stored) => {
            debateRepository.findById.mockResolvedValue({ _id: 'd1', createdAt: new Date('2026-11-01T10:00:00Z'), ...stored });

            expect(await service.updateDebate({ ...PUBLISHED, id: 'd1' }))
                .toMatchObject({ publishedAt: NOW, state: 'publicado' });
        });

        test('no edita un debate que no existe', async () => {
            debateRepository.findById.mockResolvedValue(null);

            await expect(service.updateDebate({ ...PUBLISHED, id: 'd1' })).rejects.toBeInstanceOf(DebateNotFoundError);
            expect(debateRepository.updateById).not.toHaveBeenCalled();
        });

        test('El Muro ordena por fecha de publicación, no de escritura', async () => {
            const antiguo = { _id: 'antiguo', createdAt: new Date('2026-12-20T10:00:00Z') };
            const programado = { _id: 'programado', createdAt: new Date('2026-12-01T10:00:00Z'), publishedAt: new Date('2026-12-22T10:00:00Z') };
            debateRepository.findPublished.mockResolvedValue([antiguo, programado]);

            expect((await service.listDebates()).debates.map(({ _id }) => _id)).toEqual(['programado', 'antiguo']);
        });

        test('el panel lista primero los borradores, luego los programados por cercanía y al final los publicados', async () => {
            const createdAt = new Date('2026-12-01T10:00:00Z');
            debateRepository.findAll.mockResolvedValue([
                { _id: 'publicado', createdAt },
                { _id: 'lejano', createdAt, status: 'publicado', publishedAt: new Date('2027-01-10T10:00:00Z') },
                { _id: 'cercano', createdAt, status: 'publicado', publishedAt: new Date(TOMORROW) },
                { _id: 'borrador', createdAt, status: 'borrador' }
            ]);

            expect((await service.listAllDebates()).map(({ _id, state }) => [_id, state])).toEqual([
                ['borrador', 'borrador'], ['cercano', 'programado'], ['lejano', 'programado'], ['publicado', 'publicado']
            ]);
        });
    });
});
