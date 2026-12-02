// Controlador visual del tocadiscos: giro del plato, brazo y luz ambiental.
// El audio sigue en archivo.js; aquí solo se representa su estado.
import { createSpinModel, tonearmAngle } from './turntableMotion.js';
import { extractAmbientColor, toCssColor } from './ambientColor.js';
import { coverSources } from './archivoCatalog.js';

const prefersReducedMotion = () => Boolean(
    typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
);

const nextFrame = (callback) => {
    if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => window.requestAnimationFrame(callback));
    } else {
        setTimeout(callback, 0);
    }
};

const whenIdle = (callback) => {
    if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(callback, { timeout: 1500 });
    } else {
        setTimeout(callback, 200);
    }
};

export const createTurntableDeck = ({
    deck,
    plinth,
    arm,
    spinners = [],
    covers = [],
    ambient = extractAmbientColor
}) => {
    const model = createSpinModel();
    const requestFrame = typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame.bind(window)
        : null;

    let frame = null;
    let lastTime = null;
    let mode = 'idle';
    let progress = 0;
    let ambientRequest = 0;

    const applyAngle = (angle) => {
        const transform = `rotate(${angle.toFixed(2)}deg)`;
        spinners.forEach((node) => {
            node.style.transform = transform;
        });
    };

    const tick = (now) => {
        const elapsed = lastTime === null ? 16 : now - lastTime;
        lastTime = now;
        applyAngle(model.step(elapsed));

        if (model.isMoving) {
            frame = requestFrame(tick);
        } else {
            frame = null;
            lastTime = null;
        }
    };

    const ensureLoop = () => {
        if (!requestFrame || prefersReducedMotion() || frame !== null) return;
        lastTime = null;
        frame = requestFrame(tick);
    };

    const updateArm = () => {
        arm.style.setProperty('--arm-angle', `${tonearmAngle(mode, progress).toFixed(2)}deg`);
    };

    const setMode = (next) => {
        mode = next;
        plinth.dataset.mode = next;
        if (next === 'playing') {
            model.start();
        } else {
            model.stop();
        }
        if (next !== 'playing' && next !== 'paused') {
            progress = 0;
        }
        updateArm();
        ensureLoop();
    };

    const setProgress = (ratio) => {
        progress = Number.isFinite(ratio) ? ratio : 0;
        updateArm();
    };

    const setRecord = (vinyl) => {
        const sources = coverSources(vinyl && vinyl.coverUrl);

        covers.forEach((image) => {
            if (sources) {
                image.hidden = false;
                image.src = sources.src;
            } else {
                image.hidden = true;
                image.removeAttribute('src');
            }
        });

        plinth.classList.add('has-record');
        plinth.classList.toggle('has-cover', Boolean(sources));
        // Reinicia la animación de caída sin forzar un reflow síncrono.
        plinth.classList.remove('is-dropping');
        nextFrame(() => plinth.classList.add('is-dropping'));

        // El color se calcula cuando el navegador queda libre: no compite con
        // la carga del reproductor de YouTube.
        const requestId = ++ambientRequest;
        whenIdle(() => {
            if (requestId !== ambientRequest) return;
            Promise.resolve(ambient(sources ? sources.src : '')).then((rgb) => {
                if (requestId !== ambientRequest || !Array.isArray(rgb)) return;
                deck.style.setProperty('--ambient', toCssColor(rgb));
            });
        });
    };

    const setDragOver = (active) => {
        deck.classList.toggle('is-drag-over', Boolean(active));
    };

    covers.forEach((image) => {
        image.addEventListener('error', () => {
            image.hidden = true;
            image.removeAttribute('src');
            plinth.classList.remove('has-cover');
        });
    });

    updateArm();

    return {
        setMode,
        setProgress,
        setRecord,
        setDragOver,
        getState: () => ({
            mode,
            angle: model.angle,
            velocity: model.velocity,
            armAngle: tonearmAngle(mode, progress)
        })
    };
};
