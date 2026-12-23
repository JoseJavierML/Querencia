/**
 * @jest-environment jsdom
 */
// El Muro solo se lee y se reacciona: crear, editar y borrar está en el panel (D-59).
const fs = require('fs');
const path = require('path');

jest.mock('./frontend/js/api.js', () => ({
    api: { checkSession: jest.fn(async () => true), listarDebates: jest.fn(), reaccionarDebate: jest.fn() }
}));
jest.mock('./frontend/js/vinylPlayer.js', () => ({ appendMiniVinyl: jest.fn() }));

const PAGE = fs.readFileSync(path.join(__dirname, 'frontend', 'muro.html'), 'utf8');
const BODY = PAGE.slice(PAGE.indexOf('<body'), PAGE.lastIndexOf('</body>')).replace(/^<body[^>]*>/, '').replace(/<script[\s\S]*?<\/script>/g, '');
const reactions = (count) => ({ profundo: { label: 'Profundo', count, reactedByMe: count > 0 } });
const DEBATE = {
    _id: 'd1', title: 'El duende', content: 'a'.repeat(300), authorName: 'direccion', isAnonymous: false,
    createdAt: '2026-12-20T10:00:00.000Z', publishedAt: '2026-12-20T10:00:00.000Z', reactions: reactions(0)
};
const flush = async () => { for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0)); };

let api;
const boot = async (role) => {
    jest.resetModules();
    window.scrollTo = jest.fn();
    localStorage.setItem('token', 'token-de-prueba');
    localStorage.setItem('querencia_user', JSON.stringify({ email: 'direccion@querencia.es', role }));
    document.body.innerHTML = BODY;
    ({ api } = require('./frontend/js/api.js'));
    api.listarDebates.mockResolvedValue([DEBATE]);
    require('./frontend/js/muro.js');
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await flush();
};

test.each(['admin', 'usuario'])('con rol %s no hay controles de administración', async (role) => {
    await boot(role);

    expect(document.querySelectorAll('.debate-card')).toHaveLength(1);
    expect(document.querySelector('#adminDebateFab, #adminDebateModal, .debate-delete')).toBeNull();
    expect(document.querySelectorAll('.debate-card button')).toHaveLength(2);
});

test('la lectura completa se abre, se cierra con Escape y la reacción actualiza el recuento', async () => {
    await boot('usuario');
    const reading = document.getElementById('readingModal');

    document.querySelector('.debate-read-more').click();
    expect([reading.hidden, reading.querySelector('.reading-text').textContent]).toEqual([false, DEBATE.content]);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(reading.hidden).toBe(true);

    api.reaccionarDebate.mockResolvedValue({ _id: 'd1', reactions: reactions(1) });
    document.querySelector('.reaction-tag').click();
    await flush();
    expect(api.reaccionarDebate).toHaveBeenCalledWith('d1', 'profundo');
    expect(document.querySelector('.reaction-tag .count').textContent).toBe('1');
    expect(reading.hidden).toBe(true);
});

test('un fallo de carga se explica en la página', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await boot('usuario');
    api.listarDebates.mockRejectedValue(new Error('red'));
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await flush();
    expect(document.getElementById('wallStatus').textContent).toContain('No se pudieron cargar los debates');
});
