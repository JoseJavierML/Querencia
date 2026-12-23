/** Quita de una dirección lo que serviría para entrar en una cuenta, antes de escribirla en el registro. */
const redactUrl = (url) => String(url || '')
    .replace(/(\/api\/auth\/verify\/)[^/?#]+/i, '$1[oculto]')
    .replace(/([?&](?:code|state|token)=)[^&#]*/gi, '$1[oculto]');

module.exports = { redactUrl };
