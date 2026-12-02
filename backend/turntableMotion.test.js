const {
    RPM_33,
    SECONDS_PER_TURN,
    TONEARM,
    createSpinModel,
    tonearmAngle
} = require('./frontend/js/turntableMotion.js');
const {
    FALLBACK_AMBIENT,
    extractAmbientColor,
    softenColor,
    toCssColor
} = require('./frontend/js/ambientColor.js');

const run = (model, totalMs, stepMs = 16) => {
    for (let elapsed = 0; elapsed < totalMs; elapsed += stepMs) {
        model.step(stepMs);
    }
};

describe('Física del plato a 33⅓ RPM', () => {
    test('una vuelta completa dura unos 1,8 segundos', () => {
        expect(RPM_33).toBeCloseTo(33.333, 3);
        expect(SECONDS_PER_TURN).toBeCloseTo(1.8, 5);
        expect(createSpinModel().maxVelocity).toBeCloseTo(0.2, 5);
    });

    test('arranca en reposo y acelera de forma progresiva hasta la velocidad nominal', () => {
        const model = createSpinModel({ spinUpMs: 1200 });
        expect(model.isMoving).toBe(false);

        model.start();
        run(model, 304);
        const early = model.velocity;
        expect(early).toBeGreaterThan(0);
        expect(early).toBeLessThan(model.maxVelocity / 2);
        expect(model.isAtSpeed).toBe(false);

        run(model, 1000);
        expect(model.velocity).toBeCloseTo(model.maxVelocity, 6);
        expect(model.isAtSpeed).toBe(true);
    });

    test('al parar desacelera y se queda en el ángulo alcanzado, sin volver al origen', () => {
        const model = createSpinModel({ spinUpMs: 1200, spinDownMs: 1900 });
        model.start();
        run(model, 2500);

        model.stop();
        model.step(16);
        expect(model.isMoving).toBe(true);
        expect(model.velocity).toBeGreaterThan(0);

        run(model, 2200);
        const stoppedAt = model.angle;
        expect(model.velocity).toBe(0);
        expect(model.isMoving).toBe(false);
        expect(stoppedAt).not.toBe(0);

        run(model, 1000);
        expect(model.angle).toBe(stoppedAt);
    });

    test('la frenada recorre más ángulo que cero pero menos que una vuelta a plena velocidad', () => {
        const model = createSpinModel({ spinUpMs: 1, spinDownMs: 1900 });
        model.start();
        model.step(16);
        run(model, 500);

        const before = model.angle;
        model.stop();
        run(model, 2500);
        const travelled = (model.angle - before + 360) % 360;

        // Frenada uniforme: 0,2 °/ms × 1900 ms / 2 = 190°.
        expect(travelled).toBeGreaterThan(150);
        expect(travelled).toBeLessThan(230);
    });

    test('un fotograma muy largo no teletransporta el disco y los valores no válidos no lo mueven', () => {
        const model = createSpinModel({ spinUpMs: 1 });
        model.start();
        model.step(16);
        const before = model.angle;

        model.step(60000);
        expect((model.angle - before + 360) % 360).toBeLessThanOrEqual(0.2 * 100 + 1e-9);

        const after = model.angle;
        model.step(-50);
        model.step(Number.NaN);
        expect(model.angle).toBe(after);
    });
});

describe('Brazo fonocaptor', () => {
    test('reposa en su soporte salvo cuando suena el disco', () => {
        expect(tonearmAngle('idle')).toBe(TONEARM.rest);
        expect(tonearmAngle('paused', 0.5)).toBe(TONEARM.rest);
        expect(tonearmAngle('ended', 1)).toBe(TONEARM.rest);
    });

    test('recorre los surcos desde el borde hasta la galleta según el progreso', () => {
        expect(tonearmAngle('playing', 0)).toBe(TONEARM.leadIn);
        expect(tonearmAngle('playing', 1)).toBe(TONEARM.runOut);
        expect(tonearmAngle('playing', 0.5)).toBe((TONEARM.leadIn + TONEARM.runOut) / 2);
        expect(tonearmAngle('playing', 7)).toBe(TONEARM.runOut);
        expect(tonearmAngle('playing', -1)).toBe(TONEARM.leadIn);
        expect(tonearmAngle('playing', Number.NaN)).toBe(TONEARM.leadIn);
        expect(TONEARM.leadIn).toBeGreaterThan(TONEARM.rest);
        expect(TONEARM.runOut).toBeGreaterThan(TONEARM.leadIn);
    });
});

describe('Luz ambiental del plato', () => {
    test('suaviza colores extremos para que el halo no se apague ni deslumbre', () => {
        const fromBlack = softenColor([0, 0, 0]);
        const fromNeon = softenColor([255, 0, 0]);
        const luminance = ([r, g, b]) => (Math.max(r, g, b) + Math.min(r, g, b)) / 2 / 255;

        expect(luminance(fromBlack)).toBeGreaterThanOrEqual(0.41);
        expect(luminance(fromNeon)).toBeLessThanOrEqual(0.63);
        expect(fromNeon[0]).toBeGreaterThan(fromNeon[1]);
        expect(softenColor([200, 150, 60]).every((channel) => channel >= 0 && channel <= 255)).toBe(true);
    });

    test('devuelve el latón de Querencia ante colores no válidos', () => {
        expect(softenColor(null)).toEqual([...FALLBACK_AMBIENT]);
        expect(softenColor([1, 2])).toEqual([...FALLBACK_AMBIENT]);
        expect(softenColor([1, Number.NaN, 3])).toEqual([...FALLBACK_AMBIENT]);
        expect(toCssColor([10, 20, 30])).toBe('rgb(10 20 30)');
    });

    test('extrae el color dominante con ColorThief cuando la portada lo permite', async () => {
        const getColor = jest.fn().mockReturnValue([120, 60, 30]);
        const imageLoader = jest.fn().mockResolvedValue({ id: 'portada' });

        const rgb = await extractAmbientColor('https://example.com/a.jpg', {
            loader: () => Promise.resolve({ getColor }),
            imageLoader
        });

        expect(imageLoader).toHaveBeenCalledWith('https://example.com/a.jpg', 4000);
        expect(getColor).toHaveBeenCalledWith({ id: 'portada' }, 20);
        expect(rgb).toEqual(softenColor([120, 60, 30]));
    });

    test('recurre al color por defecto si la portada bloquea CORS, falla el CDN o no hay portada', async () => {
        const corsBlocked = await extractAmbientColor('https://example.com/a.jpg', {
            loader: () => Promise.resolve({ getColor: jest.fn() }),
            imageLoader: () => Promise.reject(new Error('La portada no admite lectura de color'))
        });
        const cdnDown = await extractAmbientColor('https://example.com/a.jpg', {
            loader: () => Promise.reject(new Error('CDN caído')),
            imageLoader: () => Promise.resolve({})
        });
        const tainted = await extractAmbientColor('https://example.com/a.jpg', {
            loader: () => Promise.resolve({ getColor: () => { throw new Error('SecurityError'); } }),
            imageLoader: () => Promise.resolve({})
        });
        const loader = jest.fn();

        expect(corsBlocked).toEqual([...FALLBACK_AMBIENT]);
        expect(cdnDown).toEqual([...FALLBACK_AMBIENT]);
        expect(tainted).toEqual([...FALLBACK_AMBIENT]);
        expect(await extractAmbientColor('', { loader })).toEqual([...FALLBACK_AMBIENT]);
        expect(loader).not.toHaveBeenCalled();
    });
});
