import { TIME_ZONE } from './constants.js';

const HOUR_MS = 60 * 60 * 1000;
const LOCAL_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
});

/** Hora de Madrid con el formato de un campo `datetime-local`, sea cual sea la zona del navegador. */
export const toMadridInput = (date) => {
    const { year, month, day, hour, minute } = Object.fromEntries(
        formatter.formatToParts(new Date(date)).map(({ type, value }) => [type, value])
    );
    return `${year}-${month}-${day}T${hour}:${minute}`;
};

export const getTodayKey = (now = new Date()) => toMadridInput(now).slice(0, 10);

/**
 * Instante ISO de una hora escrita en Madrid, o `null` si no existe: al adelantar el reloj en marzo
 * se salta una hora. En octubre hay una hora repetida y se toma la primera.
 */
export const fromMadridInput = (value) => {
    if (!LOCAL_PATTERN.test(String(value))) {
        return null;
    }
    const local = String(value).slice(0, 16);
    const asUtc = Date.parse(`${local}:00.000Z`);
    const match = Number.isNaN(asUtc) ? null : [2, 1]
        .map((offset) => new Date(asUtc - offset * HOUR_MS))
        .find((date) => toMadridInput(date) === local);
    return match ? match.toISOString() : null;
};

export const formatMoment = (date) => new Date(date).toLocaleString('es-ES', {
    timeZone: TIME_ZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
});

/** «jueves, 24 de diciembre» a partir de la clave `2026-12-24`. */
export const formatDay = (dateKey, options = { weekday: 'long', day: 'numeric', month: 'long' }) => (
    new Date(`${dateKey}T00:00:00.000Z`).toLocaleDateString('es-ES', { ...options, timeZone: 'UTC' })
);
