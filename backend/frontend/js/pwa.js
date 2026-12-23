// Registra el Service Worker, que permite instalar Querencia y abrirla sin conexión.
// Si el navegador no lo admite o el registro falla, la web funciona igual.
const registerServiceWorker = async () => {
    try {
        const registration = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
        // El navegador puede tardar en buscar la versión nueva: se le pide en cada visita.
        // Si no se puede ahora, será en la siguiente.
        if (registration.active && navigator.onLine) {
            registration.update().catch(() => {});
        }
    } catch (error) {
        console.warn('No se pudo activar el modo sin conexión:', error);
    }
};

if ('serviceWorker' in navigator) {
    // Después de cargar la página, para no competir con ella por la red.
    if (document.readyState === 'complete') {
        registerServiceWorker();
    } else {
        window.addEventListener('load', registerServiceWorker, { once: true });
    }
}
