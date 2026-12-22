// Lejos de los 10 minutos que App Engine da a una petición.
const AUDIT_BUDGET_MS = 90 * 1000;
// Si el servidor se apaga a mitad, el bloqueo vence solo.
const AUDIT_LOCK_MS = 3 * 60 * 1000;

class LinkAuditRunningError extends Error {
    constructor() {
        super('Ya hay una revisión de enlaces en marcha. Espera a que termine');
        this.name = 'LinkAuditRunningError';
    }
}

/** Revisión de los enlaces de El Archivo: la lanza y guarda y recupera el último informe. */
const createLinkAuditService = ({ vinylRepository, auditRepository, linkChecker, now = () => new Date() }) => {
    if (!vinylRepository || !auditRepository || !linkChecker) {
        throw new Error('createLinkAuditService necesita vinylRepository, auditRepository y linkChecker');
    }

    const getSummary = async () => {
        const audit = await auditRepository.findLast();
        return {
            running: Boolean(audit && audit.runningUntil && new Date(audit.runningUntil) > now()),
            report: (audit && audit.report) || null
        };
    };

    /** Último informe. Señala los discos corregidos o borrados después de la revisión. */
    const getLast = async () => {
        const { running, report } = await getSummary();
        if (!report || report.issues.length === 0) {
            return { running, report };
        }

        const vinyls = new Map((await vinylRepository.findAll()).map((vinyl) => [String(vinyl._id), vinyl]));
        return {
            running,
            report: {
                ...report,
                issues: report.issues.map((issue) => {
                    const vinyl = vinyls.get(issue.vinylId);
                    return {
                        ...issue,
                        removed: !vinyl,
                        edited: Boolean(vinyl && vinyl.curatedAt && new Date(vinyl.curatedAt) > new Date(report.startedAt))
                    };
                })
            }
        };
    };

    const run = async () => {
        const startedAt = now();
        const until = new Date(startedAt.getTime() + AUDIT_LOCK_MS);
        if (!await auditRepository.tryStart({ now: startedAt, until })) {
            throw new LinkAuditRunningError();
        }

        try {
            const report = await linkChecker.checkAll(await vinylRepository.findAll(), { budgetMs: AUDIT_BUDGET_MS });
            await auditRepository.finish(report);
        } catch (error) {
            await auditRepository.cancel().catch(() => {});
            throw error;
        }
        return getLast();
    };

    return { run, getLast, getSummary };
};

module.exports = { createLinkAuditService, LinkAuditRunningError, AUDIT_BUDGET_MS, AUDIT_LOCK_MS };
