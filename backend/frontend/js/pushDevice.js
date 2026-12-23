// Suscripción push de este navegador. No habla con la API: solo con el navegador.
const getRegistration = async () => (
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
        ? navigator.serviceWorker.getRegistration()
        : undefined
);

const toBase64Url = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const pushDevice = {
    /** `granted`, `denied`, `default` o `unsupported`. */
    getPermission: async () => (await getRegistration() ? Notification.permission : 'unsupported'),

    /** Pide permiso, así que solo se llama tras un clic. */
    requestPermission: async () => Notification.requestPermission(),

    getSubscription: async () => {
        const registration = await getRegistration();
        return registration ? registration.pushManager.getSubscription() : null;
    },

    subscribe: async (publicKey) => {
        const registration = await getRegistration();
        return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
    },

    /** Con otra clave, el proveedor rechaza los avisos: hay que suscribirse de nuevo. */
    usesKey: ({ options }, publicKey) => (
        !options || !options.applicationServerKey || toBase64Url(options.applicationServerKey) === publicKey
    )
};
