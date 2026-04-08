const CACHE_NAME = 'cuentapalabras-v3';
const ASSETS = [
    './',
    './index.html',
    './style.css',
    './app.js',
    './manifest.json',
    './unnamed2.jpg'
];

// Install: cachear todos los assets
self.addEventListener('install', (event) => {
    self.skipWaiting(); // Activar inmediatamente sin esperar
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            // addAll con manejo de errores por asset
            return Promise.allSettled(
                ASSETS.map(url => cache.add(url).catch(err => console.warn('Cache miss:', url, err)))
            );
        })
    );
});

// Activate: limpiar caches viejos
self.addEventListener('activate', (event) => {
    event.waitUntil(
        Promise.all([
            self.clients.claim(), // Tomar control inmediato
            caches.keys().then((keys) =>
                Promise.all(
                    keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
                )
            )
        ])
    );
});

// Fetch: network-first para la app, cache fallback
self.addEventListener('fetch', (event) => {
    // Solo cachear requests del mismo origen
    if (!event.request.url.startsWith(self.location.origin)) {
        return;
    }

    event.respondWith(
        fetch(event.request)
            .then((response) => {
                // Guardar copia fresca en cache
                if (response && response.status === 200) {
                    const responseClone = response.clone();
                    caches.open(CACHE_NAME).then(cache => cache.put(event.request, responseClone));
                }
                return response;
            })
            .catch(() => {
                // Sin red: usar cache
                return caches.match(event.request);
            })
    );
});
