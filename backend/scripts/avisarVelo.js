/**
 * Aviso diario de El Velo desde la terminal, con el mismo servicio que usa la tarea programada.
 *
 * Desde la carpeta backend:
 *   node scripts/avisarVelo.js             (simulación: solo cuenta a quién avisaría)
 *   node scripts/avisarVelo.js --aplicar   (envía los avisos)
 *
 * Si hoy no hay pista, no envía nada. Se puede repetir: nadie recibe dos avisos el mismo día.
 * Requiere MONGO_URI en backend/.env y, para enviar, las claves VAPID.
 */
const path = require('path');

const describe = ({ date, hasTrack, pushEnabled, subscriptions, pending, sent, removed, failed }, { aplicar }) => {
    if (!hasTrack) {
        return [`El Velo no tiene pista el ${date}: no hay nada que avisar.`];
    }
    if (!aplicar) {
        return [
            `Hay pista el ${date}. Dispositivos suscritos: ${subscriptions}. Por avisar: ${pending}.`,
            ...(pushEnabled ? [] : ['Faltan las claves VAPID: con --aplicar no se podría enviar.']),
            'No se ha enviado nada. Repite con --aplicar para enviar los avisos.'
        ];
    }
    if (!pushEnabled) {
        return ['Faltan las claves VAPID o no son válidas: no se ha enviado nada.'];
    }
    return [`Hay pista el ${date}. Enviados: ${sent}. Suscripciones retiradas: ${removed}. Fallidos: ${failed}.`];
};

/** Un envío falla si no se pudo hacer o si no llegó a nadie de quienes lo esperaban. */
const hasFailed = ({ hasTrack, pushEnabled, sent, failed }, { aplicar }) => (
    aplicar && hasTrack && (!pushEnabled || (failed > 0 && sent === 0))
);

const run = async ({ aplicar }) => {
    require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
    const mongoose = require('mongoose');
    const logger = require('../logger');
    const userRepository = require('../userModel');
    const { VeloRepository } = require('../veloTrackModel');
    // La consulta de la pista incluye su disco, así que el modelo tiene que estar registrado.
    require('../vinylModel');
    const { PushSubscriptionRepository } = require('../pushSubscriptionModel');
    const { createPushService } = require('../pushService');
    const { readPushConfig } = require('../pushConfig');

    const mongoUri = (process.env.MONGO_URI || '').trim();
    if (!mongoUri) {
        throw new Error('MONGO_URI no está definido. Añádelo a backend/.env.');
    }

    // En simulación no se crean índices ni colecciones: la conexión solo lee.
    await mongoose.connect(mongoUri, aplicar ? {} : { autoIndex: false, autoCreate: false });
    try {
        console.log(`[avisos] Base de datos: ${mongoose.connection.name}`);
        const service = createPushService({
            config: readPushConfig(),
            subscriptionRepository: PushSubscriptionRepository,
            userRepository,
            veloRepository: VeloRepository,
            logger
        });
        const summary = await service.notifyToday({ simulate: !aplicar });
        describe(summary, { aplicar }).forEach((line) => console.log(`[avisos] ${line}`));
        if (hasFailed(summary, { aplicar })) {
            process.exitCode = 1;
        }
    } finally {
        await mongoose.connection.close();
    }
};

if (require.main === module) {
    run({ aplicar: process.argv.includes('--aplicar') }).catch((error) => {
        console.error(`[avisos] El envío se detuvo: ${error.message}`);
        process.exitCode = 1;
    });
}

module.exports = { describe, hasFailed };
