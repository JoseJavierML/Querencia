const path = require('path');
// Se carga siempre backend/.env, aunque el servidor se arranque desde otra carpeta
// (por ejemplo, `node backend/server.js` desde la raíz del repositorio). En App Engine
// no hay archivo .env y las variables llegan desde app.yaml.
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
const morgan = require('morgan');
const logger = require('./logger');
const express = require('express');
const cors = require('cors');
const userModel = require('./userModel');
const { createAuthMiddleware, getBearerToken } = require('./authMiddleware');
const { SessionRepository } = require('./sessionModel');
const { createSessionService } = require('./sessionService');
const { LoginAttemptRepository } = require('./loginAttemptModel');
const { createLoginLimiter } = require('./loginLimiter');
const { createSignupLimiter } = require('./signupLimiter');
const { getClientIp, isAppEngine } = require('./clientIp');
const isAdminMiddleware = require('./adminMiddleware');
const { connectDB, pingDatabase } = require('./database.js');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const crypto = require('crypto');
const { sendVerificationEmail } = require('./mailer');
const { HttpError } = require('./httpErrors');
const { escapeHtml, serializeForInlineScript } = require('./htmlUtils');
const { DiaryRepository } = require('./diaryModel');
const { createDiaryService } = require('./diaryService');
const { createDiaryRouter } = require('./diaryRouter');
const { DebateRepository } = require('./debateModel');
const { createDebateService } = require('./debateService');
const { createDebateRouter } = require('./debateRouter');
const { VeloRepository } = require('./veloTrackModel');
const { createVeloService } = require('./veloService');
const { createVeloRouter } = require('./veloRouter');
const { VinylRepository } = require('./vinylModel');
const { createArchivoService } = require('./archivoService');
const { createArchivoRouter } = require('./archivoRouter');
const { createMapaService } = require('./mapaService');
const { createMapaRouter } = require('./mapaRouter');
const { createRelacionadosService } = require('./relacionadosService');
const { createRelacionadosRouter } = require('./relacionadosRouter');
const { createAdminRouter } = require('./adminRouter');
const { createHealthRouter } = require('./healthRouter');
const { createFrontendAssets } = require('./frontendAssets');
const { createSecurityHeaders, sendInlineScript } = require('./securityHeaders');
const { redactUrl } = require('./redactUrl');
const { findPasswordProblem } = require('./validation');
const { DEFAULT_HTTP_TIMEOUT_MS } = require('./archivoConstants');
const { createHttpJsonClient } = require('./httpJsonClient');
const { createItunesClient } = require('./itunesClient');
const { createCatalogAdminService } = require('./catalogAdminService');
const { createVeloCalendarService } = require('./veloCalendarService');
const { createCmsRouter } = require('./cmsRouter');
const { LinkAuditRepository } = require('./linkAuditModel');
const { createLinkChecker } = require('./linkChecker');
const { createLinkAuditService } = require('./linkAuditService');
const { createOperationsService } = require('./operationsService');
const { createOperationsRouter } = require('./operationsRouter');
const { readPushConfig } = require('./pushConfig');
const { PushSubscriptionRepository } = require('./pushSubscriptionModel');
const { createPushService } = require('./pushService');
const { createPushRouter } = require('./pushRouter');

const app = express();
const PORT = process.env.PORT || 3000;
const FRONTEND_ROOT = path.join(__dirname, 'frontend');
const PUBLIC_URL = process.env.BACKEND_URL || `http://localhost:${PORT}`;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const googleOAuthConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
);

const sessionService = createSessionService({ sessionRepository: SessionRepository });
const authMiddleware = createAuthMiddleware({ sessionService });
const loginLimiter = createLoginLimiter({ attemptRepository: LoginAttemptRepository });
const signupLimiter = createSignupLimiter({ attemptRepository: LoginAttemptRepository });

const diaryService = createDiaryService({
    diaryRepository: DiaryRepository,
    userRepository: userModel,
    vinylRepository: VinylRepository,
    maxTextLength: process.env.DIARY_MAX_TEXT_LENGTH
});

const diaryRouter = createDiaryRouter({
    diaryService,
    authMiddleware
});

const debateService = createDebateService({
    debateRepository: DebateRepository,
    userRepository: userModel,
    vinylRepository: VinylRepository
});

const debateRouter = createDebateRouter({ debateService, authMiddleware });

const veloService = createVeloService({
    veloRepository: VeloRepository,
    userRepository: userModel,
    vinylRepository: VinylRepository
});

const veloRouter = createVeloRouter({
    veloService,
    authMiddleware,
    adminMiddleware: isAdminMiddleware
});

const archivoService = createArchivoService({
    vinylRepository: VinylRepository
});

const archivoRouter = createArchivoRouter({
    archivoService,
    authMiddleware
});

const mapaRouter = createMapaRouter({
    mapaService: createMapaService({ vinylRepository: VinylRepository })
});

const relacionadosRouter = createRelacionadosRouter({
    relacionadosService: createRelacionadosService({ vinylRepository: VinylRepository })
});

const pushConfig = readPushConfig();
if (pushConfig.problem) {
    logger.warn(`Los avisos de El Velo están desactivados: ${pushConfig.problem}`);
}

const pushService = createPushService({
    config: pushConfig,
    subscriptionRepository: PushSubscriptionRepository,
    userRepository: userModel,
    veloRepository: VeloRepository,
    logger
});

const pushRouter = createPushRouter({
    pushService,
    authMiddleware,
    adminMiddleware: isAdminMiddleware,
    cronSecret: process.env.PUSH_CRON_SECRET
});

const adminRouter = createAdminRouter({
    userRepository: userModel,
    authMiddleware,
    adminMiddleware: isAdminMiddleware,
    revokeSessions: sessionService.closeAllFor,
    removeSubscriptions: pushService.removeAllFor
});

const veloCalendarService = createVeloCalendarService({
    veloRepository: VeloRepository,
    vinylRepository: VinylRepository
});

const catalogAdminService = createCatalogAdminService({
    vinylRepository: VinylRepository,
    debateRepository: DebateRepository,
    diaryRepository: DiaryRepository,
    veloRepository: VeloRepository,
    itunes: createItunesClient({
        ...createHttpJsonClient({ fetchImpl: globalThis.fetch, timeoutMs: DEFAULT_HTTP_TIMEOUT_MS }),
        now: () => new Date(),
        country: process.env.ARCHIVO_ITUNES_COUNTRY
    }),
    onVinylUpdated: veloCalendarService.syncVinyl
});

const linkAuditService = createLinkAuditService({
    vinylRepository: VinylRepository,
    auditRepository: LinkAuditRepository,
    linkChecker: createLinkChecker()
});

const operationsRouter = createOperationsRouter({
    operationsService: createOperationsService({
        sessionService,
        attemptRepository: LoginAttemptRepository,
        catalogAdminService,
        veloCalendarService,
        debateService,
        linkAuditService
    }),
    linkAuditService,
    authMiddleware,
    adminMiddleware: isAdminMiddleware
});

const cmsRouter = createCmsRouter({
    catalogAdminService,
    veloCalendarService,
    debateService,
    authMiddleware,
    adminMiddleware: isAdminMiddleware
});

if (isAppEngine()) {
    // Respaldo de getClientIp: X-Forwarded-For termina en «cliente, balanceador». Con `true`,
    // Express tomaría la primera entrada, que puede inventar el cliente.
    app.set('trust proxy', 2);
}

app.disable('x-powered-by');
app.use(createSecurityHeaders({ root: FRONTEND_ROOT }));

// La web y la API comparten origen, así que el navegador no necesita permisos CORS para usarla.
// Solo se concede el origen propio: BACKEND_URL en producción y localhost en local.
app.use(cors({
    origin: [new URL(PUBLIC_URL).origin],
    allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json());
app.use(createFrontendAssets({ root: FRONTEND_ROOT }).router);

morgan.token('url', (req) => redactUrl(req.originalUrl || req.url));
app.use(morgan('dev', {
    stream: { write: message => logger.info(message.trim()) }
}));

app.use(passport.initialize());

app.use('/api/health', createHealthRouter({ pingDatabase, commit: process.env.COMMIT_SHA }));
app.use('/api/diario', diaryRouter);
app.use('/api/debates', debateRouter);
app.use('/api/velo', veloRouter);
// Antes que el resto de El Archivo, que exige sesión en todas sus rutas.
app.use('/api/archivo', relacionadosRouter);
app.use('/api/archivo', archivoRouter);
app.use('/api/mapa', mapaRouter);
app.use('/api/push', pushRouter);
app.use('/api', adminRouter);
// Antes que `cmsRouter`, para que la sesión no se compruebe dos veces.
app.use('/api/admin/salud', operationsRouter);
app.use('/api/admin', cmsRouter);

if (googleOAuthConfigured) {
    passport.use(new GoogleStrategy({
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: `${PUBLIC_URL}/api/auth/google/callback`
    },
    async (accessToken, refreshToken, profile, done) => {
        try {
            const email = profile.emails[0].value;
            const user = await userModel.loginConGoogle(email);
            return done(null, user);
        } catch (error) {
            return done(error, null);
        }
    }));
} else {
    logger.warn('Google OAuth no está configurado: faltan GOOGLE_CLIENT_ID o GOOGLE_CLIENT_SECRET');
}

const requireGoogleOAuth = (options) => (req, res, next) => {
    if (!googleOAuthConfigured) {
        return res.status(503).json({ message: 'Google OAuth no está configurado' });
    }
    return passport.authenticate('google', options)(req, res, next);
};

app.get('/api/auth/google', requireGoogleOAuth({
    scope: ['profile', 'email'],
    session: false
}));

app.get('/api/auth/google/callback',
    requireGoogleOAuth({ failureRedirect: '/index.html', session: false }),
    async (req, res) => {
        const token = await sessionService.create({ email: req.user.email, role: req.user.role });
        const tokenLiteral = serializeForInlineScript(token);
        const emailLiteral = serializeForInlineScript(req.user.email);
        const roleLiteral = serializeForInlineScript(req.user.role);

        sendInlineScript(res, `
            localStorage.setItem('token', ${tokenLiteral});
            localStorage.setItem('querencia_token', ${tokenLiteral});
            localStorage.setItem('querencia_user', JSON.stringify({ email: ${emailLiteral}, role: ${roleLiteral} }));
            window.location.href = '/muro.html';
        `);
    }
);

app.post('/api/registro', async (req, res) => {
    const { email, password } = req.body || {};

    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
        return res.status(400).json({ message: 'El correo y la contraseña son obligatorios' });
    }

    const normalizedEmail = email.trim();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
        return res.status(400).json({ message: 'El correo no tiene un formato válido' });
    }

    const passwordProblem = findPasswordProblem(password);
    if (passwordProblem) {
        return res.status(400).json({ message: passwordProblem });
    }

    let signup;
    try {
        signup = await signupLimiter.begin({ ip: getClientIp(req) });
        if (signup.blocked) {
            const hours = Math.ceil(signup.retryAfterSeconds / 3600);
            logger.warn('Registro bloqueado por exceso de altas desde una misma red');
            return res.status(429).set('Retry-After', String(signup.retryAfterSeconds)).json({
                message: `Demasiadas cuentas nuevas desde esta red. Vuelve a probar en ${hours} ${hours === 1 ? 'hora' : 'horas'}.`,
                code: 'TOO_MANY_SIGNUPS'
            });
        }

        const verificationToken = crypto.randomBytes(20).toString('hex');
        const nuevoUsuario = await userModel.create(normalizedEmail, password, verificationToken);

        try {
            await sendVerificationEmail(normalizedEmail, verificationToken);
        } catch (emailError) {
            logger.error(`No se pudo enviar el correo de verificación: ${emailError.message}`);
            try {
                await userModel.delete(normalizedEmail);
            } catch (cleanupError) {
                logger.error(`No se pudo revertir un registro: ${cleanupError.message}`);
            }
            await signup.discard().catch(() => {});
            return res.status(503).json({
                message: 'No se pudo enviar el correo de verificación. Inténtalo de nuevo en unos minutos.'
            });
        }

        res.status(201).json({
            message: 'Usuario registrado. Revisa tu correo para verificar la cuenta.',
            user: { email: nuevoUsuario.email, role: nuevoUsuario.role }
        });
    } catch (error) {
        // Sin cuenta nueva no se envía ningún correo, así que no cuenta para el límite.
        await signup?.discard().catch(() => {});

        if (error.code === 'EMAIL_ALREADY_REGISTERED') {
            return res.status(409).json({ message: error.message });
        }

        logger.error(`Error al registrar un usuario: ${error.stack || error.message}`);
        return res.status(500).json({ message: 'No se pudo completar el registro. Inténtalo de nuevo.' });
    }
});

app.get('/api/auth/verify/:token', async (req, res) => {
    try {
        await userModel.verifyUser(req.params.token);
        sendInlineScript(res, `
            alert('¡Cuenta verificada con éxito en el tablao! Ya puedes iniciar sesión.');
            window.location.href = '/index.html';
        `);
    } catch (error) {
        res.status(400).send(
            `<h2 style="color:red; text-align:center; margin-top:50px;">Error: ${escapeHtml(error.message)}</h2>`
        );
    }
});

app.post('/api/login', async (req, res) => {
    const { email, password } = req.body || {};

    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
        return res.status(400).json({ message: 'Todos los campos son obligatorios' });
    }

    let attempt;
    try {
        attempt = await loginLimiter.begin({ ip: getClientIp(req), email });
        if (attempt.blocked) {
            const minutes = Math.ceil(attempt.retryAfterSeconds / 60);
            logger.warn('Inicio de sesión bloqueado por exceso de intentos');
            return res.status(429).set('Retry-After', String(attempt.retryAfterSeconds)).json({
                message: `Demasiados intentos. Vuelve a probar en ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}.`,
                code: 'TOO_MANY_ATTEMPTS'
            });
        }

        const usuario = await userModel.login(email.trim(), password);
        const token = await sessionService.create({ email: usuario.email, role: usuario.role });
        await attempt.succeed();

        res.status(200).json({
            message: 'Inicio de sesión correcto',
            token: token,
            user: { email: usuario.email, role: usuario.role }
        });
    } catch (error) {
        if (error.code === 'INVALID_CREDENTIALS') {
            return res.status(401).json({ message: error.message });
        }

        // El resto no son fallos de contraseña y no cuentan para el límite.
        await attempt?.discard().catch(() => {});

        if (error.code === 'EMAIL_NOT_VERIFIED') {
            return res.status(401).json({ message: error.message });
        }

        logger.error(`Error al iniciar sesión: ${error.stack || error.message}`);
        return res.status(500).json({ message: 'No se pudo iniciar sesión. Inténtalo de nuevo.' });
    }
});

app.post('/api/logout', async (req, res) => {
    await sessionService.close(getBearerToken(req));
    res.status(200).json({ message: 'Sesión cerrada correctamente' });
});

app.get('/api/session', authMiddleware, (req, res) => {
    res.status(200).json({
        authenticated: true,
        user: req.user
    });
});

app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
        return res.status(404).json({ message: 'Ruta no encontrada' });
    }
    return res.status(404).send('No encontrado');
});

app.use((error, req, res, next) => {
    if (res.headersSent) {
        return next(error);
    }

    const isClientError = Number.isInteger(error.status)
        && error.status >= 400
        && error.status < 500;
    const status = error instanceof HttpError
        ? error.status
        : (isClientError ? error.status : 500);
    const message = error instanceof HttpError
        ? error.message
        : (isClientError ? 'La petición no es válida' : 'Error interno del servidor');
    logger.error(`${req.method} ${redactUrl(req.originalUrl)}: ${error.stack || error.message}`);

    if (req.path.startsWith('/api/')) {
        return res.status(status).json({ message });
    }
    return res.status(status).send(message);
});

const start = async () => {
    await connectDB();
    return app.listen(PORT, () => {
        logger.info(`Servidor corriendo en el puerto ${PORT}`);
    });
};

if (require.main === module) {
    start().catch((error) => {
        logger.error(`No se pudo iniciar el servidor: ${error.stack || error.message}`);
        process.exitCode = 1;
    });
}

module.exports = {
    app,
    start
};
