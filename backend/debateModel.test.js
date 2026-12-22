const mongoose = require('mongoose');
const { Debate, DebateRepository } = require('./debateModel');
const {
    REACTION_DEFINITIONS,
    REACTION_TYPES,
    MAX_TITLE_LENGTH,
    MAX_CONTENT_LENGTH,
    MAX_COVER_URL_LENGTH
} = require('./debateConstants');
const { VINYL_POPULATE_FIELDS } = require('./vinylResponse');

const validAuthorId = () => new mongoose.Types.ObjectId();

const createValidDebate = (overrides = {}) => new Debate({
    title: 'La ruptura temporal en Omega',
    content: 'Enrique Morente y Lagartija Nick rompieron el compás tradicional.',
    authorId: validAuthorId(),
    ...overrides
});

describe('Esquema Debate', () => {
    test('acepta un debate válido y recorta título y contenido', async () => {
        const debate = createValidDebate({
            title: '  La ruptura temporal en Omega  ',
            content: '  Un debate con alma  '
        });

        await expect(debate.validate()).resolves.toBeUndefined();
        expect(debate.title).toBe('La ruptura temporal en Omega');
        expect(debate.content).toBe('Un debate con alma');
        expect(debate.createdAt).toBeInstanceOf(Date);
    });

    test('exige título, contenido y autor', async () => {
        const debate = new Debate({});

        await expect(debate.validate()).rejects.toMatchObject({
            errors: {
                title: expect.anything(),
                content: expect.anything(),
                authorId: expect.anything()
            }
        });
    });

    test(`rechaza títulos de más de ${MAX_TITLE_LENGTH} caracteres`, async () => {
        const debate = createValidDebate({ title: 'a'.repeat(MAX_TITLE_LENGTH + 1) });

        await expect(debate.validate()).rejects.toMatchObject({
            errors: { title: expect.anything() }
        });
    });

    test(`rechaza contenidos de más de ${MAX_CONTENT_LENGTH} caracteres`, async () => {
        const debate = createValidDebate({ content: 'a'.repeat(MAX_CONTENT_LENGTH + 1) });

        await expect(debate.validate()).rejects.toMatchObject({
            errors: { content: expect.anything() }
        });
    });

    test('coverImageUrl es opcional y por defecto vale null', () => {
        const debate = createValidDebate();

        expect(debate.coverImageUrl).toBeNull();
    });

    test('recorta la URL de portada cuando se proporciona', async () => {
        const debate = createValidDebate({
            coverImageUrl: '  https://example.com/portada.jpg  '
        });

        await expect(debate.validate()).resolves.toBeUndefined();
        expect(debate.coverImageUrl).toBe('https://example.com/portada.jpg');
    });

    test(`rechaza una portada de más de ${MAX_COVER_URL_LENGTH} caracteres`, async () => {
        const debate = createValidDebate({
            coverImageUrl: `https://example.com/${'a'.repeat(MAX_COVER_URL_LENGTH)}`
        });

        await expect(debate.validate()).rejects.toMatchObject({
            errors: { coverImageUrl: expect.anything() }
        });
    });

    test('isAnonymous es opcional y por defecto vale false', () => {
        const debate = createValidDebate();

        expect(debate.isAnonymous).toBe(false);
    });

    test('acepta isAnonymous verdadero', async () => {
        const debate = createValidDebate({ isAnonymous: true });

        await expect(debate.validate()).resolves.toBeUndefined();
        expect(debate.isAnonymous).toBe(true);
    });

    test('define exactamente las tres reacciones del alma con sus etiquetas', () => {
        expect(REACTION_DEFINITIONS).toEqual([
            { key: 'profundo', label: 'Profundo' },
            { key: 'melancolico', label: 'Melancólico' },
            { key: 'rompeEsquemas', label: 'Rompe esquemas' }
        ]);
        expect(REACTION_TYPES).toEqual(['profundo', 'melancolico', 'rompeEsquemas']);
    });

    test('crea las tres reacciones como arrays vacíos de ObjectId', () => {
        const debate = createValidDebate();

        REACTION_TYPES.forEach((reaction) => {
            expect(Array.from(debate.reactions[reaction])).toEqual([]);
        });
    });

    test('no conserva las claves de reacciones retiradas', () => {
        const debate = createValidDebate();

        ['intimo', 'inquietante', 'tecnologico'].forEach((reaction) => {
            expect(Debate.schema.path(`reactions.${reaction}`)).toBeUndefined();
            expect(debate.reactions[reaction]).toBeUndefined();
        });
    });

    test('referencia al modelo User y usa el nombre Debate', () => {
        expect(Debate.modelName).toBe('Debate');
        expect(Debate.schema.path('authorId').options.ref).toBe('User');
        expect(Debate.schema.path('vinylId').options.ref).toBe('Vinyl');
        REACTION_TYPES.forEach((reaction) => {
            expect(Debate.schema.path(`reactions.${reaction}`).embeddedSchemaType.options.ref).toBe('User');
        });
    });

    test('createdAt se genera en el servidor y es inmutable', () => {
        expect(Debate.schema.path('createdAt').options.immutable).toBe(true);
        expect(Debate.schema.path('createdAt').options.default).toBe(Date.now);
    });
});

const NOW = new Date('2026-12-23T10:00:00.000Z');
// Un debate sin estado ni fecha es de antes de poder programarlos y sigue a la vista.
const VISIBLE_NOW = {
    status: { $in: ['publicado', null] },
    $or: [{ publishedAt: null }, { publishedAt: { $lte: NOW } }]
};

describe('Repositorio de debates', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('crea el debate con el autor recibido', async () => {
        const save = jest.spyOn(Debate.prototype, 'save').mockResolvedValue(undefined);
        const authorId = validAuthorId();

        const debate = await DebateRepository.create({
            title: '  Título  ',
            content: '  Contenido  ',
            coverImageUrl: '  https://example.com/portada.jpg  ',
            isAnonymous: true,
            authorId
        });

        expect(debate.title).toBe('Título');
        expect(debate.content).toBe('Contenido');
        expect(debate.coverImageUrl).toBe('https://example.com/portada.jpg');
        expect(debate.isAnonymous).toBe(true);
        expect(debate.authorId.toString()).toBe(authorId.toString());
        expect(save).toHaveBeenCalled();
    });

    test('lista los debates del más reciente al más antiguo con el autor', async () => {
        const debates = [{ _id: 'debate-1' }];
        const lean = jest.fn().mockResolvedValue(debates);
        const populateVinyl = jest.fn().mockReturnValue({ lean });
        const populateAuthor = jest.fn().mockReturnValue({ populate: populateVinyl });
        const sort = jest.fn().mockReturnValue({ populate: populateAuthor });
        const find = jest.spyOn(Debate, 'find').mockReturnValue({ sort });

        const result = await DebateRepository.findAll();

        expect(find).toHaveBeenCalledWith({});
        expect(sort).toHaveBeenCalledWith({ createdAt: -1 });
        expect(populateAuthor).toHaveBeenCalledWith('authorId', 'email');
        expect(populateVinyl).toHaveBeenCalledWith('vinylId', VINYL_POPULATE_FIELDS);
        expect(lean).toHaveBeenCalled();
        expect(result).toBe(debates);
    });

    test('quita la reacción si el usuario ya había votado', async () => {
        const id = new mongoose.Types.ObjectId().toString();
        const userId = validAuthorId();
        const debate = { _id: id };
        const findOneAndUpdate = jest
            .spyOn(Debate, 'findOneAndUpdate')
            .mockResolvedValue(debate);

        const result = await DebateRepository.toggleReaction(id, 'profundo', userId, NOW);

        expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
        expect(findOneAndUpdate).toHaveBeenCalledWith(
            { _id: id, ...VISIBLE_NOW, 'reactions.profundo': userId },
            { $pull: { 'reactions.profundo': userId } },
            { new: true }
        );
        expect(result).toEqual({ debate, reacted: false });
    });

    test('añade la reacción si el usuario no había votado', async () => {
        const id = new mongoose.Types.ObjectId().toString();
        const userId = validAuthorId();
        const debate = { _id: id };
        const findOneAndUpdate = jest
            .spyOn(Debate, 'findOneAndUpdate')
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(debate);

        const result = await DebateRepository.toggleReaction(id, 'profundo', userId, NOW);

        expect(findOneAndUpdate).toHaveBeenCalledTimes(2);
        expect(findOneAndUpdate).toHaveBeenNthCalledWith(
            2,
            { _id: id, ...VISIBLE_NOW },
            { $addToSet: { 'reactions.profundo': userId } },
            { new: true }
        );
        expect(result).toEqual({ debate, reacted: true });
    });

    test('devuelve null si el debate no existe', async () => {
        const id = new mongoose.Types.ObjectId().toString();
        const userId = validAuthorId();
        const findOneAndUpdate = jest
            .spyOn(Debate, 'findOneAndUpdate')
            .mockResolvedValue(null);

        const result = await DebateRepository.toggleReaction(id, 'profundo', userId);

        expect(result).toBeNull();
        expect(findOneAndUpdate).toHaveBeenCalledTimes(2);
    });

    test('no consulta si el id o la reacción no son válidos', async () => {
        const findOneAndUpdate = jest.spyOn(Debate, 'findOneAndUpdate');
        const userId = validAuthorId();

        await expect(DebateRepository.toggleReaction('no-es-un-id', 'profundo', userId))
            .resolves.toBeNull();
        await expect(DebateRepository.toggleReaction(
            new mongoose.Types.ObjectId().toString(),
            'reaccion-inventada',
            userId
        )).resolves.toBeNull();

        expect(findOneAndUpdate).not.toHaveBeenCalled();
    });

    test('elimina un debate por id y devuelve el documento', async () => {
        const id = new mongoose.Types.ObjectId().toString();
        const debate = { _id: id };
        const findByIdAndDelete = jest
            .spyOn(Debate, 'findByIdAndDelete')
            .mockResolvedValue(debate);

        const result = await DebateRepository.deleteById(id);

        expect(findByIdAndDelete).toHaveBeenCalledWith(id);
        expect(result).toBe(debate);
    });

    test('no consulta al eliminar si el id no es válido', async () => {
        const findByIdAndDelete = jest.spyOn(Debate, 'findByIdAndDelete');

        await expect(DebateRepository.deleteById('no-es-un-id')).resolves.toBeNull();

        expect(findByIdAndDelete).not.toHaveBeenCalled();
    });
});
