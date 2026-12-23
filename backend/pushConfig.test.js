const crypto = require('crypto');
const { readPushConfig } = require('./pushConfig');

const createKeys = () => {
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.generateKeys();
    return { VAPID_PUBLIC_KEY: ecdh.getPublicKey('base64url'), VAPID_PRIVATE_KEY: ecdh.getPrivateKey('base64url') };
};

const KEYS = createKeys();
const VALID = { ...KEYS, VAPID_SUBJECT: 'mailto:avisos@example.com' };

test('con las tres variables los avisos quedan activados', () => {
    expect(readPushConfig(VALID)).toEqual({
        enabled: true,
        publicKey: KEYS.VAPID_PUBLIC_KEY,
        vapidDetails: { subject: 'mailto:avisos@example.com', publicKey: KEYS.VAPID_PUBLIC_KEY, privateKey: KEYS.VAPID_PRIVATE_KEY },
        problem: null
    });
    expect(readPushConfig({ ...VALID, VAPID_SUBJECT: ' https://example.com/contacto ' }).enabled).toBe(true);
});

test.each([
    ['sin definir', {}],
    ['vacías, como llegan de App Engine si falta el secreto', { VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '', VAPID_SUBJECT: '' }]
])('sin claves (%s) quedan apagados y no se considera un problema', (_name, env) => {
    expect(readPushConfig(env)).toEqual({ enabled: false, publicKey: null, vapidDetails: null, problem: null });
});

test.each([
    ['falta la clave privada', { VAPID_PRIVATE_KEY: '' }],
    ['falta el contacto', { VAPID_SUBJECT: '' }],
    ['las claves son de parejas distintas', { VAPID_PRIVATE_KEY: createKeys().VAPID_PRIVATE_KEY }],
    ['la clave pública no es base64url', { VAPID_PUBLIC_KEY: 'no es una clave' }],
    ['la clave privada está cortada', { VAPID_PRIVATE_KEY: KEYS.VAPID_PRIVATE_KEY.slice(0, 10) }],
    ['el contacto no es un correo ni una página', { VAPID_SUBJECT: 'avisos@example.com' }]
])('si %s quedan apagados y se explica sin enseñar ningún valor', (_name, change) => {
    const { enabled, publicKey, vapidDetails, problem } = readPushConfig({ ...VALID, ...change });

    expect({ enabled, publicKey, vapidDetails }).toEqual({ enabled: false, publicKey: null, vapidDetails: null });
    expect(problem).toMatch(/VAPID_/);
    Object.values(VALID).forEach((value) => expect(problem).not.toContain(value));
});
