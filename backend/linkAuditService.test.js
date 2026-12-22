const { createLinkAuditService, LinkAuditRunningError, AUDIT_BUDGET_MS, AUDIT_LOCK_MS } = require('./linkAuditService');

const NOW = new Date('2026-12-23T10:00:00.000Z');
const minutes = (count) => new Date(NOW.getTime() + count * 60 * 1000);
const issue = (vinylId) => ({ vinylId, title: `Disco ${vinylId}`, artist: 'A', link: 'video', level: 'fallo', reason: 'video_no_existe', detail: null });
const report = (issues = []) => ({ startedAt: NOW, finishedAt: minutes(1), total: 3, videos: 3, covers: 3, failures: issues.length, warnings: 0, unchecked: 0, issues });

let stored;
let auditRepository;
let vinyls;
let linkChecker;
let service;

beforeEach(() => {
    stored = null;
    vinyls = [{ _id: 'd1', curatedAt: null }, { _id: 'd2', curatedAt: minutes(5) }];
    auditRepository = {
        findLast: jest.fn(async () => stored),
        tryStart: jest.fn(async () => true),
        finish: jest.fn(async (result) => { stored = { report: result, runningUntil: null }; }),
        cancel: jest.fn(async () => {})
    };
    linkChecker = { checkAll: jest.fn(async () => report([issue('d1')])) };
    service = createLinkAuditService({ vinylRepository: { findAll: async () => vinyls }, auditRepository, linkChecker, now: () => NOW });
});

test('exige sus dependencias', () => {
    expect(() => createLinkAuditService({ auditRepository, linkChecker })).toThrow(/vinylRepository/);
});

test('sin ninguna revisión devuelve un informe vacío', async () => {
    expect(await service.getLast()).toEqual({ running: false, report: null });
});

test('revisa todos los discos, guarda el informe y lo devuelve', async () => {
    const { running, report: saved } = await service.run();

    expect(auditRepository.tryStart).toHaveBeenCalledWith({ now: NOW, until: new Date(NOW.getTime() + AUDIT_LOCK_MS) });
    expect(linkChecker.checkAll).toHaveBeenCalledWith(vinyls, { budgetMs: AUDIT_BUDGET_MS });
    expect(auditRepository.finish).toHaveBeenCalledTimes(1);
    expect([running, saved.failures]).toEqual([false, 1]);
    expect(AUDIT_LOCK_MS).toBeGreaterThan(AUDIT_BUDGET_MS);
});

test('no empieza una revisión si hay otra en marcha', async () => {
    auditRepository.tryStart.mockResolvedValue(false);

    await expect(service.run()).rejects.toBeInstanceOf(LinkAuditRunningError);
    expect(linkChecker.checkAll).not.toHaveBeenCalled();
    expect(auditRepository.cancel).not.toHaveBeenCalled();
});

test('si falla, libera el bloqueo y conserva el informe anterior', async () => {
    stored = { report: report(), runningUntil: null };
    linkChecker.checkAll.mockRejectedValue(new Error('sin memoria'));

    await expect(service.run()).rejects.toThrow('sin memoria');
    expect(auditRepository.cancel).toHaveBeenCalledTimes(1);
    expect(auditRepository.finish).not.toHaveBeenCalled();
    expect((await service.getLast()).report.failures).toBe(0);
});

test('señala los discos corregidos o borrados después de la revisión', async () => {
    stored = { report: report([issue('d1'), issue('d2'), issue('d3')]), runningUntil: null };

    const { report: last } = await service.getLast();
    expect(last.issues.map(({ vinylId, edited, removed }) => [vinylId, edited, removed])).toEqual([
        ['d1', false, false], ['d2', true, false], ['d3', false, true]
    ]);
});

test('una revisión que quedó a medias deja de contar cuando vence su plazo', async () => {
    stored = { report: null, runningUntil: minutes(1) };
    expect((await service.getLast()).running).toBe(true);
    stored = { report: null, runningUntil: minutes(-1) };
    expect((await service.getLast()).running).toBe(false);
});
