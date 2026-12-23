// Envío de los ecos de El Diario. Cada eco se guarda antes en el dispositivo y solo se quita de ahí
// cuando el servidor lo confirma, así que un corte no lo pierde. Repetir un envío tampoco lo duplica,
// porque el servidor reconoce su `clientRequestId`.
const isRejection = (status) => status >= 400 && status < 500 && ![401, 408, 425, 429].includes(status);

export const createDiarySync = ({ outbox, send, getOwner, isOnline, onChange }) => {
    const state = { pending: [], syncing: false, sessionExpired: false };
    // El navegador puede creer que hay red cuando no la hay: manda lo que pasó en la última petición.
    let unreachable = false;
    let queue = Promise.resolve();

    // De uno en uno: guardar y sincronizar a la vez enviaría dos veces el mismo eco.
    const inOrder = (task) => {
        const result = queue.then(task);
        queue = result.catch(() => {});
        return result;
    };

    const listPending = () => outbox.listPending(getOwner()).catch(() => []);

    const notify = () => onChange({ ...state, offline: !isOnline() || unreachable });

    const refresh = async () => {
        state.pending = await listPending();
        notify();
    };

    /** Anota el resultado de una petición de la página: `error` es `null` si el servidor respondió bien. */
    const report = (error) => {
        unreachable = Boolean(error) && !error.status;
        if (!error || error.status === 401) {
            state.sessionExpired = Boolean(error);
        }
        notify();
    };

    const deliver = async (entry, options) => {
        if (!isOnline()) {
            return { status: 'pendiente', reason: 'red' };
        }
        try {
            const saved = await send(entry, options);
            // Una wifi con portal de acceso puede responder 200 con su propia página.
            if (!saved || !saved._id) {
                unreachable = true;
                return { status: 'pendiente', reason: 'red' };
            }
            unreachable = false;
            state.sessionExpired = false;
            await outbox.removePending(entry.clientRequestId).catch(() => {});
            return { status: 'enviado', saved };
        } catch (error) {
            unreachable = !error.status;
            if (error.status === 401) {
                state.sessionExpired = true;
                return { status: 'pendiente', reason: 'sesion' };
            }
            if (isRejection(error.status)) {
                return { status: 'rechazado', message: error.message };
            }
            return { status: 'pendiente', reason: error.status ? 'servidor' : 'red' };
        }
    };

    /** Guarda un eco nuevo. `stored` dice si quedó en el dispositivo mientras no se envíe. */
    const save = (entry) => inOrder(async () => {
        const stored = await outbox.addPending(entry).then(() => true, () => false);
        // Ya está en la cola: si se cierra la pestaña ahora, no debe volver también como borrador.
        if (stored) await outbox.removeDraft(entry.owner).catch(() => {});
        const result = await deliver(entry, { late: false });
        if (stored && result.status === 'rechazado') {
            await outbox.removePending(entry.clientRequestId);
        }
        await refresh();
        return { ...result, stored };
    });

    /** Envía lo pendiente, por orden. Los ecos que el servidor rechazó solo se repiten si se pide. */
    const syncAll = ({ retryRejected = false } = {}) => inOrder(async () => {
        const entries = (await listPending()).filter(({ error }) => retryRejected || !error);
        const sent = [];
        if (entries.length > 0 && isOnline()) {
            state.syncing = true;
            notify();
            for (const entry of entries) {
                const result = await deliver(entry, { late: true });
                if (result.status === 'enviado') {
                    sent.push({ clientRequestId: entry.clientRequestId, saved: result.saved });
                } else if (result.status === 'rechazado') {
                    await outbox.addPending({ ...entry, error: result.message }).catch(() => {});
                } else {
                    break;
                }
            }
            state.syncing = false;
        }
        await refresh();
        return sent;
    });

    const discard = async (clientRequestId) => {
        await outbox.removePending(clientRequestId);
        await refresh();
    };

    return { refresh, report, save, syncAll, discard };
};
