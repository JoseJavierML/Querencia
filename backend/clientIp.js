const net = require('net');

// App Engine define GAE_ENV en su entorno estándar.
const isAppEngine = () => process.env.GAE_ENV === 'standard';

/**
 * IP real de quien hace la petición.
 * App Engine escribe X-Appengine-User-IP y descarta la que envíe el cliente. X-Forwarded-For no
 * sirve por sí sola: la plataforma conserva lo que el cliente ponga delante. Fuera de App Engine
 * nadie filtra esa cabecera, así que se ignora.
 */
const getClientIp = (req) => (
    (isAppEngine() && req.get('X-Appengine-User-IP')) || req.ip || ''
);

/**
 * Agrupa las direcciones que controla una misma conexión: una IPv4 cuenta sola y una IPv6, por su
 * prefijo /64, porque cada usuario dispone de todas las direcciones de su prefijo.
 */
const toNetwork = (ip) => {
    const address = String(ip || '').split('%')[0].replace(/^::ffff:(?=\d+\.)/i, '');
    if (!net.isIPv6(address)) {
        return address;
    }

    const [head, tail] = address.split('::').map((part) => part.split(':').filter(Boolean));
    const missing = tail ? 8 - head.length - tail.length : 0;
    const groups = [...head, ...Array(Math.max(missing, 0)).fill('0'), ...(tail || [])];
    return `${groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(':')}::/64`;
};

module.exports = { getClientIp, isAppEngine, toNetwork };
