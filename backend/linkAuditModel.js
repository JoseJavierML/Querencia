const mongoose = require('mongoose');

// Solo se guarda el último informe: es un único documento que cada revisión sustituye.
const LAST_AUDIT_ID = 'ultima';
const DUPLICATE_KEY_CODE = 11000;

const issueSchema = new mongoose.Schema(
    {
        vinylId: { type: String, default: null },
        title: { type: String, required: true },
        artist: { type: String, required: true },
        link: { type: String, enum: ['video', 'portada'], required: true },
        level: { type: String, enum: ['fallo', 'aviso', 'sin_comprobar'], required: true },
        reason: { type: String, required: true },
        detail: { type: String, default: null }
    },
    { _id: false }
);

const reportSchema = new mongoose.Schema(
    {
        startedAt: { type: Date, required: true },
        finishedAt: { type: Date, required: true },
        total: { type: Number, required: true },
        videos: { type: Number, required: true },
        covers: { type: Number, required: true },
        failures: { type: Number, required: true },
        warnings: { type: Number, required: true },
        unchecked: { type: Number, required: true },
        issues: { type: [issueSchema], default: [] }
    },
    { _id: false }
);

const linkAuditSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        // Mientras no venza, hay una revisión en marcha y no se puede empezar otra.
        runningUntil: { type: Date, default: null },
        report: { type: reportSchema, default: null }
    },
    { versionKey: false }
);

const LinkAudit = mongoose.models.LinkAudit || mongoose.model('LinkAudit', linkAuditSchema);

const LinkAuditRepository = {
    findLast: async () => LinkAudit.findById(LAST_AUDIT_ID).lean(),

    // Una sola operación: de dos peticiones a la vez, solo una empieza. La otra intenta crear un
    // documento que ya existe y MongoDB la rechaza.
    tryStart: async ({ now, until }) => {
        try {
            await LinkAudit.updateOne(
                { _id: LAST_AUDIT_ID, $or: [{ runningUntil: null }, { runningUntil: { $lte: now } }] },
                { $set: { runningUntil: until } },
                { upsert: true }
            );
            return true;
        } catch (error) {
            if (error && error.code === DUPLICATE_KEY_CODE) {
                return false;
            }
            throw error;
        }
    },

    finish: async (report) => LinkAudit.findOneAndUpdate(
        { _id: LAST_AUDIT_ID },
        { $set: { report, runningUntil: null } },
        { upsert: true, returnDocument: 'after', runValidators: true }
    ).lean(),

    cancel: async () => {
        await LinkAudit.updateOne({ _id: LAST_AUDIT_ID }, { $set: { runningUntil: null } });
    }
};

module.exports = { LinkAudit, LinkAuditRepository };
