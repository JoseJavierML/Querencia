const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const INLINE_SCRIPT_PATTERN = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;

// El navegador calcula la huella con los saltos de línea ya convertidos en `\n`.
const hashInlineScript = (source) => {
    const normalized = source.replace(/\r\n?/g, '\n');
    return `'sha256-${crypto.createHash('sha256').update(normalized).digest('base64')}'`;
};

const findInlineScriptHashes = (root) => {
    const hashes = fs.readdirSync(root)
        .filter((file) => file.endsWith('.html'))
        .flatMap((file) => [...fs.readFileSync(path.join(root, file), 'utf8').matchAll(INLINE_SCRIPT_PATTERN)])
        .map(([, source]) => hashInlineScript(source));
    return [...new Set(hashes)];
};

const toPolicy = (directives) => Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(' ')}`)
    .join('; ');

const buildPagePolicy = (scriptHashes) => toPolicy({
    'default-src': ["'self'"],
    // Los scripts escritos en las páginas se admiten por su huella: uno inyectado no se ejecuta.
    'script-src': [
        "'self'",
        ...scriptHashes,
        'https://www.youtube.com',
        'https://cdn.jsdelivr.net/npm/colorthief@2.6.0/'
    ],
    // Las páginas usan atributos `style`, que no admiten huella.
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    'font-src': ["'self'", 'https://fonts.gstatic.com'],
    // La portada de un debate puede estar en cualquier servidor.
    'img-src': ["'self'", 'data:', 'https:', 'http:'],
    'connect-src': ["'self'"],
    'frame-src': [
        'https://www.youtube.com',
        'https://open.spotify.com',
        'https://w.soundcloud.com',
        'https://player.vimeo.com'
    ],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"]
});

/** Cabeceras de seguridad de todas las respuestas. Las huellas se calculan al arrancar. */
const createSecurityHeaders = ({ root }) => {
    const headers = {
        'Content-Security-Policy': buildPagePolicy(findInlineScriptHashes(root)),
        // El navegador la ignora si llega por http, así que no afecta al desarrollo en local.
        'Strict-Transport-Security': 'max-age=31536000',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        // YouTube no reproduce un vídeo incrustado si no recibe el origen de la página.
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
        'Cross-Origin-Opener-Policy': 'same-origin'
    };

    return (req, res, next) => {
        res.set(headers);
        next();
    };
};

/** Responde con una página que solo ejecuta su propio script y que nadie guarda en caché. */
const sendInlineScript = (res, source) => {
    const nonce = crypto.randomBytes(16).toString('base64');
    res.set({
        'Content-Security-Policy': toPolicy({
            'default-src': ["'none'"],
            'script-src': [`'nonce-${nonce}'`],
            'base-uri': ["'none'"],
            'form-action': ["'none'"],
            'frame-ancestors': ["'none'"]
        }),
        'Cache-Control': 'no-store'
    }).send(`<script nonce="${nonce}">${source}</script>`);
};

module.exports = { createSecurityHeaders, findInlineScriptHashes, hashInlineScript, sendInlineScript };
