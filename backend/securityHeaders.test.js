const fs = require('fs');
const path = require('path');

jest.mock('./userModel', () => ({ verifyUser: jest.fn() }));

const userModel = require('./userModel');
const { createSecurityHeaders, findInlineScriptHashes, hashInlineScript } = require('./securityHeaders');
const { app } = require('./server');

const FRONTEND = path.join(__dirname, 'frontend');
const PAGES = fs.readdirSync(FRONTEND).filter((file) => file.endsWith('.html'));

let server;
let url;

beforeAll(async () => {
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    url = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
});

const directive = (policy, name) => policy.split('; ').find((item) => item.startsWith(`${name} `)) || '';

describe('Cabeceras de seguridad', () => {
    test.each(['/', '/muro.html', '/sw.js', '/js/auth.js', '/api/session', '/no-existe'])('%s las lleva todas', async (route) => {
        const { headers } = await fetch(url + route);

        expect(headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
        expect(headers.get('strict-transport-security')).toMatch(/^max-age=\d{8,}$/);
        expect(headers.get('x-content-type-options')).toBe('nosniff');
        expect(headers.get('x-frame-options')).toBe('DENY');
        expect(headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
        expect(headers.get('permissions-policy')).toContain('camera=()');
        expect(headers.get('x-powered-by')).toBeNull();
    });

    test('ningún script en línea se admite sin su huella', async () => {
        const policy = (await fetch(url)).headers.get('content-security-policy');
        const scripts = directive(policy, 'script-src');

        expect(scripts).not.toMatch(/unsafe|\*|https?:(\s|$)|data:/);
        expect(directive(policy, 'object-src')).toBe("object-src 'none'");
    });

    test.each(PAGES)('los scripts en línea de %s están en la política', async (page) => {
        const response = await fetch(`${url}/${page}`);
        const scripts = directive(response.headers.get('content-security-policy'), 'script-src');
        const inline = [...(await response.text()).matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];

        inline.forEach(([, source]) => expect(scripts).toContain(hashInlineScript(source)));
    });

    test('ninguna página usa atributos como onclick, que la política bloquea', () => {
        PAGES.forEach((page) => {
            expect(fs.readFileSync(path.join(FRONTEND, page), 'utf8')).not.toMatch(/<[a-z][^>]*\son[a-z]+\s*=\s*["']/i);
        });
    });

    test('la huella no depende de los saltos de línea del archivo', () => {
        expect(hashInlineScript('a\r\nb')).toBe(hashInlineScript('a\nb'));
        expect(hashInlineScript('a\nb')).toMatch(/^'sha256-[A-Za-z0-9+/]{43}='$/);
        expect(findInlineScriptHashes(FRONTEND).length).toBeGreaterThan(0);
        expect(createSecurityHeaders({ root: FRONTEND })).toBeInstanceOf(Function);
    });
});

describe('Páginas con un script propio', () => {
    test('la verificación del correo solo ejecuta su script y no se guarda en caché', async () => {
        userModel.verifyUser.mockResolvedValue({});

        const response = await fetch(`${url}/api/auth/verify/abc`);
        const html = await response.text();
        const [, nonce] = /<script nonce="([^"]+)">/.exec(html);
        const policy = response.headers.get('content-security-policy');

        expect(directive(policy, 'script-src')).toBe(`script-src 'nonce-${nonce}'`);
        expect(directive(policy, 'default-src')).toBe("default-src 'none'");
        expect(response.headers.get('cache-control')).toBe('no-store');
        const again = await (await fetch(`${url}/api/auth/verify/abc`)).text();
        expect(again).not.toContain(nonce);
    });
});

test('el despliegue pasa de http a https', () => {
    const workflow = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'ci.yml'), 'utf8');

    expect(workflow).toMatch(/handlers:\s+- url: \/\.\*\s+secure: always/);
});
