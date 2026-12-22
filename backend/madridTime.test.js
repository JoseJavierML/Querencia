const { formatDay, formatMoment, fromMadridInput, getTodayKey, toMadridInput } = require('./frontend/js/madridTime.js');

describe('Hora de Madrid en el panel', () => {
    test.each([
        ['invierno', '2026-12-24T19:00', '2026-12-24T18:00:00.000Z'],
        ['verano', '2027-07-01T19:00', '2027-07-01T17:00:00.000Z'],
        ['justo antes de adelantar el reloj', '2027-03-28T01:59', '2027-03-28T00:59:00.000Z'],
        ['justo después', '2027-03-28T03:00', '2027-03-28T01:00:00.000Z'],
        ['la primera de las dos 02:30 de octubre', '2027-10-31T02:30', '2027-10-31T00:30:00.000Z']
    ])('convierte la hora escrita en %s y la muestra igual', (_name, local, iso) => {
        expect(fromMadridInput(local)).toBe(iso);
        expect(toMadridInput(iso)).toBe(local);
    });

    test.each(['2027-03-28T02:30', '', null, 'mañana', '2027-02-30T10:00', '2027-01-01'])('«%s» no es una hora válida', (value) => {
        expect(fromMadridInput(value)).toBeNull();
    });

    test('el día cambia a medianoche de Madrid, no de UTC', () => {
        expect(getTodayKey(new Date('2026-12-22T23:30:00.000Z'))).toBe('2026-12-23');
        expect(getTodayKey(new Date('2026-12-22T22:59:00.000Z'))).toBe('2026-12-22');
    });

    test('escribe las fechas en español', () => {
        expect(formatDay('2026-12-24')).toBe('jueves, 24 de diciembre');
        expect(formatMoment('2026-12-31T22:30:00.000Z')).toMatch(/31 dic 2026.*23:30/);
    });
});
