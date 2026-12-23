const fs = require('fs');
const path = require('path');
const { describe: summarize, hasFailed } = require('./avisarVelo');

const SUMMARY = { date: '2026-12-23', pushEnabled: true, hasTrack: true, subscriptions: 4, pending: 3, sent: 0, removed: 0, failed: 0 };

test('por defecto simula: cuenta y explica cómo enviar', () => {
    const lines = summarize(SUMMARY, { aplicar: false });
    expect(lines).toEqual([
        'Hay pista el 2026-12-23. Dispositivos suscritos: 4. Por avisar: 3.',
        'No se ha enviado nada. Repite con --aplicar para enviar los avisos.'
    ]);
    expect(summarize({ ...SUMMARY, pushEnabled: false }, { aplicar: false })).toHaveLength(3);
});

test('al enviar da el resultado', () => {
    expect(summarize({ ...SUMMARY, sent: 2, removed: 1 }, { aplicar: true })).toEqual(['Hay pista el 2026-12-23. Enviados: 2. Suscripciones retiradas: 1. Fallidos: 0.']);
    expect(summarize({ ...SUMMARY, pushEnabled: false }, { aplicar: true })[0]).toContain('no se ha enviado nada');
    expect(summarize({ ...SUMMARY, hasTrack: false }, { aplicar: true })[0]).toContain('no hay nada que avisar');
});

test.each([
    ['simulando', {}, { aplicar: false }, false],
    ['sin pista', { hasTrack: false, pushEnabled: false }, { aplicar: true }, false],
    ['sin nadie a quien avisar', {}, { aplicar: true }, false],
    ['con algún fallo suelto', { sent: 2, failed: 1 }, { aplicar: true }, false],
    ['si no llega a nadie', { failed: 3 }, { aplicar: true }, true],
    ['sin claves VAPID', { pushEnabled: false }, { aplicar: true }, true]
])('%s, ¿termina con error?', (_name, change, options, expected) => {
    expect(hasFailed({ ...SUMMARY, ...change }, options)).toBe(expected);
});

describe('Secretos', () => {
    const NAMES = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT', 'PUSH_CRON_SECRET'];
    const read = (...file) => fs.readFileSync(path.join(__dirname, '..', '..', ...file), 'utf8');

    test('.env.example solo tiene los nombres', () => {
        const example = read('backend', '.env.example');
        NAMES.forEach((name) => expect(example).toMatch(new RegExp(`^${name}=\\r?$`, 'm')));
    });

    test('los workflows los toman de los secretos de GitHub', () => {
        const deploy = read('.github', 'workflows', 'ci.yml');
        NAMES.forEach((name) => expect(deploy).toContain(`${name}: "\${{ secrets.${name} }}"`));
        expect(read('.github', 'workflows', 'avisar-velo.yml')).toContain('PUSH_CRON_SECRET: ${{ secrets.PUSH_CRON_SECRET }}');
    });
});
