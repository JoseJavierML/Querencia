// Comprueba que la versión publicada es la que se acaba de desplegar y que responde bien.
// Solo hace peticiones GET, sin sesión, y no necesita instalar dependencias.
// Uso: node backend/scripts/verificarDespliegue.js <url> <commit>
const PAGES = ['/', '/muro.html', '/diario.html', '/velo.html', '/archivo.html', '/admin.html'];
const PRIVATE_ROUTES = [
    '/api/session',
    '/api/diario',
    '/api/velo/today',
    '/api/velo/tracks',
    '/api/archivo/discos',
    '/api/users',
    '/api/admin/discos',
    '/api/admin/velo/calendario',
    '/api/admin/debates',
    '/api/admin/salud',
    '/api/admin/salud/enlaces',
    '/api/push/config'
];
const FOREIGN_ORIGIN = 'https://origen-ajeno.example';
const EMAIL_PATTERN = /[^\s"@]+@[^\s"@]+\.[a-z]{2,}/i;
const REQUEST_TIMEOUT_MS = 15000;

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const expectThat = (condition, message) => {
    if (!condition) throw new Error(message);
};

// Scripts y estilos propios que carga una página, y los módulos que importa cada script.
const findAssets = (url, text) => {
    const pattern = url.pathname.endsWith('.js')
        ? /\bfrom\s*['"](\.[^'"]+)['"]/g
        : /(?:\b(?:src|href)=|\bfrom\s*)["']([^"']+\.(?:js|css))["']/g;

    return [...text.matchAll(pattern)]
        .map(([, path]) => new URL(path, url))
        .filter(({ origin }) => origin === url.origin);
};

const verifyDeployment = async ({
    baseUrl,
    commit,
    fetch = globalThis.fetch,
    versionAttempts = 18,
    versionDelayMs = 10000,
    requestAttempts = 3,
    requestDelayMs = 3000,
    log = console.log
}) => {
    // Un corte de red o un 5xx puntual se reintenta; cualquier otra respuesta se da por buena o mala.
    const get = async (path, headers = {}) => {
        for (let attempt = 1; ; attempt += 1) {
            try {
                const response = await fetch(new URL(path, baseUrl), {
                    headers,
                    redirect: 'manual',
                    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
                });
                const text = await response.text();
                if (response.status < 500 || attempt >= requestAttempts) {
                    return { status: response.status, headers: response.headers, text };
                }
            } catch (error) {
                if (attempt >= requestAttempts) throw error;
            }
            await wait(requestDelayMs);
        }
    };

    const getJson = async (path, expectedStatus) => {
        const { status, text } = await get(path);
        expectThat(status === expectedStatus, `${path} responde ${status} en lugar de ${expectedStatus}`);
        try {
            return JSON.parse(text);
        } catch {
            throw new Error(`${path} no devuelve un JSON válido`);
        }
    };

    const checkVersion = async () => {
        let reason;
        for (let attempt = 1; attempt <= versionAttempts; attempt += 1) {
            try {
                const { status, text } = await get('/api/health');
                const health = status === 200 || status === 503 ? JSON.parse(text) : {};
                if (status === 200 && health.commit === commit && health.db === 'ok') {
                    return;
                }
                reason = `estado ${status}, commit ${health.commit || 'desconocido'}, base de datos ${health.db || 'desconocida'}`;
            } catch (error) {
                reason = error.message;
            }
            log(`  Intento ${attempt} de ${versionAttempts}: ${reason}`);
            if (attempt < versionAttempts) await wait(versionDelayMs);
        }
        throw new Error(`se esperaba el commit ${commit} con la base de datos activa; última respuesta: ${reason}`);
    };

    const checkPages = async () => {
        const pending = PAGES.map((path) => new URL(path, baseUrl));
        const seen = new Set(pending.map(String));

        for (const url of pending) {
            const { status, headers, text } = await get(url);
            expectThat(status === 200, `${url.pathname} responde ${status}`);
            const type = headers.get('content-type') || '';
            const expectedType = /\.(js|css)$/.exec(url.pathname)?.[1].replace('js', 'javascript') || 'html';
            expectThat(type.includes(expectedType), `${url.pathname} llega como «${type}»`);

            for (const asset of findAssets(url, text)) {
                if (!seen.has(String(asset))) {
                    seen.add(String(asset));
                    pending.push(asset);
                }
            }
        }
        const assets = pending.length - PAGES.length;
        expectThat(assets > 0, 'no se encontró ningún script en las páginas');
        return `${PAGES.length} páginas y ${assets} scripts y estilos`;
    };

    // Si falta uno solo de los archivos que guarda el Service Worker, el navegador no lo instala.
    const checkOfflineMode = async () => {
        const worker = await get('/sw.js');
        expectThat(worker.status === 200, `/sw.js responde ${worker.status}`);
        const type = worker.headers.get('content-type') || '';
        expectThat(type.includes('javascript'), `/sw.js llega como «${type}»`);
        const cache = worker.headers.get('cache-control') || '';
        expectThat(cache.includes('no-cache'), `/sw.js se puede quedar en caché («${cache}»)`);
        const [, shell] = /^const APP_SHELL = (\{.*\});$/m.exec(worker.text) || [];
        expectThat(shell, '/sw.js no lleva la lista de archivos');

        const { files } = JSON.parse(shell);
        const responses = await Promise.all(files.map(async (file) => ({ file, ...await get(file) })));
        const missing = responses.filter(({ status }) => status !== 200);
        expectThat(missing.length === 0, `faltan ${missing.map(({ file }) => file).join(', ')}`);
        const manifest = responses.find(({ file }) => file === '/manifest.webmanifest');
        expectThat(
            manifest && (manifest.headers.get('content-type') || '').includes('application/manifest+json'),
            'el manifest no llega con su tipo'
        );
        return `${files.length} archivos`;
    };

    const checkPrivateRoutes = async () => {
        for (const path of PRIVATE_ROUTES) {
            const { status } = await get(path);
            expectThat(status === 401, `${path} responde ${status} sin sesión`);
        }
        return `${PRIVATE_ROUTES.length} rutas`;
    };

    const checkWall = async () => {
        const debates = await getJson('/api/debates', 200);
        expectThat(Array.isArray(debates), '/api/debates no devuelve una lista');
    };

    const checkMap = async () => {
        const map = await getJson('/api/mapa', 200);
        const { total, ubicados, fueraDeEspana, sinUbicar, discos } = map;
        expectThat(Array.isArray(discos) && discos.length === total, '/api/mapa no devuelve sus discos');
        expectThat(ubicados + fueraDeEspana + sinUbicar === total, '/api/mapa no cuadra el recuento');
        expectThat(!EMAIL_PATTERN.test(JSON.stringify(map)), '/api/mapa enseña un correo');
        return `${ubicados} en España, ${fueraDeEspana} fuera y ${sinUbicar} sin ubicar, de ${total}`;
    };

    const checkRelated = async () => {
        const { discos } = await getJson('/api/mapa', 200);
        if (!Array.isArray(discos) || discos.length === 0) return 'sin discos que relacionar';

        const path = `/api/archivo/${discos[0]._id}/relacionados`;
        const related = await getJson(path, 200);
        expectThat(Array.isArray(related.relacionados), `${path} no devuelve una lista`);
        expectThat(!EMAIL_PATTERN.test(JSON.stringify(related)), `${path} enseña un correo`);

        const { status } = await get('/api/archivo/no-es-un-id/relacionados');
        expectThat(status === 400, `un identificador mal escrito responde ${status} en lugar de 400`);
        return `${related.relacionados.length} para el primer disco`;
    };

    const checkUnknownRoute = async () => {
        await getJson('/api/ruta-que-no-existe', 404);
    };

    // El origen propio confirma que la cabecera existe: sin eso, su ausencia no probaría nada.
    const checkCors = async () => {
        const allowedFor = async (origin) => (
            await get('/api/session', { Origin: origin })
        ).headers.get('access-control-allow-origin');
        const ownOrigin = new URL(baseUrl).origin;

        const own = await allowedFor(ownOrigin);
        expectThat(own === ownOrigin, `el origen propio recibe «${own}»`);
        const foreign = await allowedFor(FOREIGN_ORIGIN);
        expectThat(foreign !== FOREIGN_ORIGIN && foreign !== '*', `un origen ajeno recibe «${foreign}»`);
    };

    const checkSecurity = async () => {
        const { headers } = await get('/');
        const policy = headers.get('content-security-policy') || '';
        expectThat(policy.includes("frame-ancestors 'none'"), 'la portada llega sin su política de contenido');
        expectThat(headers.get('strict-transport-security'), 'falta Strict-Transport-Security');
        expectThat(headers.get('x-content-type-options') === 'nosniff', 'falta X-Content-Type-Options');

        const insecure = new URL('/', baseUrl);
        insecure.protocol = 'http:';
        const { status, headers: redirect } = await get(insecure);
        const target = redirect.get('location') || '';
        expectThat(
            [301, 302, 307, 308].includes(status) && target.startsWith('https://'),
            `por http responde ${status} en lugar de pasar a https`
        );
    };

    const failures = [];
    const run = async (name, check) => {
        try {
            const detail = await check();
            log(`✓ ${name}${detail ? ` (${detail})` : ''}`);
        } catch (error) {
            failures.push(`${name}: ${error.message}`);
            log(`✗ ${name}: ${error.message}`);
        }
    };

    await run('Versión desplegada y base de datos', checkVersion);
    // Si la versión no es la esperada, el resto comprobaría otra aplicación.
    if (failures.length === 0) {
        await run('Páginas, scripts y estilos', checkPages);
        await run('Instalación y modo sin conexión', checkOfflineMode);
        await run('Rutas privadas sin sesión', checkPrivateRoutes);
        await run('Muro', checkWall);
        await run('Mapa', checkMap);
        await run('Discos relacionados', checkRelated);
        await run('Ruta inexistente', checkUnknownRoute);
        await run('CORS', checkCors);
        await run('Cabeceras de seguridad y paso a https', checkSecurity);
    }
    return failures;
};

const main = async ([baseUrl, commit]) => {
    if (!baseUrl || !commit) {
        throw new Error('Uso: node backend/scripts/verificarDespliegue.js <url> <commit>');
    }
    console.log(`Verificando ${baseUrl} en el commit ${commit}`);
    const failures = await verifyDeployment({ baseUrl, commit });
    if (failures.length > 0) {
        throw new Error(`La verificación ha fallado. ${failures.join('. ')}`);
    }
    console.log('Despliegue verificado.');
};

if (require.main === module) {
    main(process.argv.slice(2)).catch((error) => {
        console.error(process.env.GITHUB_ACTIONS ? `::error::${error.message}` : error.message);
        process.exitCode = 1;
    });
}

module.exports = { verifyDeployment };
