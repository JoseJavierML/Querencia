// Física del tocadiscos: velocidad angular del plato y posición del brazo.
// El modelo no toca el DOM; el animador del plato le pide el ángulo en cada fotograma.

export const RPM_33 = 100 / 3;
export const SECONDS_PER_TURN = 60 / RPM_33;

// Ángulos del brazo en grados, medidos desde el soporte de reposo.
// leadIn deja la aguja en los surcos exteriores; runOut, junto a la galleta.
export const TONEARM = Object.freeze({
    rest: 0,
    leadIn: 26,
    runOut: 46
});

// Un salto de fotograma largo (pestaña en segundo plano) no debe teletransportar el disco.
const MAX_STEP_MS = 100;

export const createSpinModel = ({ rpm = RPM_33, spinUpMs = 1200, spinDownMs = 1900 } = {}) => {
    const maxVelocity = (rpm * 360) / 60000;
    const acceleration = maxVelocity / spinUpMs;
    const deceleration = maxVelocity / spinDownMs;

    let angle = 0;
    let velocity = 0;
    let target = 0;

    return {
        maxVelocity,
        start() {
            target = maxVelocity;
        },
        stop() {
            target = 0;
        },
        step(elapsedMs) {
            const dt = Math.min(Math.max(Number(elapsedMs) || 0, 0), MAX_STEP_MS);
            const previous = velocity;

            if (velocity < target) {
                velocity = Math.min(target, velocity + acceleration * dt);
            } else if (velocity > target) {
                velocity = Math.max(target, velocity - deceleration * dt);
            }

            // Integración trapezoidal: el ángulo sigue la rampa sin saltos.
            angle = (angle + ((previous + velocity) / 2) * dt) % 360;
            return angle;
        },
        get angle() {
            return angle;
        },
        get velocity() {
            return velocity;
        },
        get isMoving() {
            return velocity > 0 || target > 0;
        },
        get isAtSpeed() {
            return target > 0 && velocity === target;
        }
    };
};

export const tonearmAngle = (mode, progress = 0) => {
    if (mode !== 'playing') return TONEARM.rest;

    const ratio = Number.isFinite(progress) ? Math.min(Math.max(progress, 0), 1) : 0;
    return TONEARM.leadIn + ratio * (TONEARM.runOut - TONEARM.leadIn);
};
