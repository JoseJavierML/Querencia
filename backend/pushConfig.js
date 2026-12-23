const crypto = require('crypto');

const CURVE = 'prime256v1';
const BASE64URL = /^[A-Za-z0-9_-]+$/;

const read = (env, name) => String(env[name] || '').trim();

const isKeyPair = (publicKey, privateKey) => {
    if (!BASE64URL.test(publicKey) || !BASE64URL.test(privateKey)) {
        return false;
    }
    try {
        const ecdh = crypto.createECDH(CURVE);
        ecdh.setPrivateKey(Buffer.from(privateKey, 'base64url'));
        return ecdh.getPublicKey().equals(Buffer.from(publicKey, 'base64url'));
    } catch (error) {
        return false;
    }
};

// Los proveedores exigen un contacto: un correo o una página de quien envía los avisos.
const isContact = (subject) => /^mailto:[^\s@]+@[^\s@]+$/.test(subject)
    || (URL.canParse(subject) && new URL(subject).protocol === 'https:');

/**
 * Lee las claves VAPID. Sin ellas, o si no son válidas, los avisos quedan apagados y el resto de la
 * aplicación funciona igual. `problem` explica por qué, sin incluir ningún valor.
 */
const readPushConfig = (env = process.env) => {
    const publicKey = read(env, 'VAPID_PUBLIC_KEY');
    const privateKey = read(env, 'VAPID_PRIVATE_KEY');
    const subject = read(env, 'VAPID_SUBJECT');
    const disabled = (problem) => ({ enabled: false, publicKey: null, vapidDetails: null, problem });

    if (!publicKey && !privateKey && !subject) {
        return disabled(null);
    }
    if (!publicKey || !privateKey || !subject) {
        return disabled('falta VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY o VAPID_SUBJECT');
    }
    if (!isKeyPair(publicKey, privateKey)) {
        return disabled('VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY no forman una pareja válida');
    }
    if (!isContact(subject)) {
        return disabled('VAPID_SUBJECT tiene que empezar por mailto: o por https://');
    }
    return { enabled: true, publicKey, vapidDetails: { subject, publicKey, privateKey }, problem: null };
};

module.exports = { readPushConfig };
