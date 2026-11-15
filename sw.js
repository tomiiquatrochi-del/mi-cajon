// Guarda la app en el dispositivo para que abra sin conexión.
// Subí el número de versión cada vez que cambien los archivos de la app.
const CACHE = "mi-cajon-v3";
const SHELL = ["./", "index.html", "styles.css", "app.js", "firebase-config.js", "manifest.webmanifest", "icons/icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const put = (res) => {
    if (res && (res.ok || res.type === "opaque")) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  };
  if (url.origin === location.origin) {
    // Archivos propios: primero la red (para recibir actualizaciones), si no hay, la copia guardada.
    e.respondWith(fetch(req).then(put).catch(() => caches.match(req).then((r) => r || caches.match("index.html"))));
  } else if ((url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/")) ||
             url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    // Librerías y tipografías con versión fija: primero la copia guardada.
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then(put)));
  }
  // El resto (Firebase, Google, cotización del dólar) va directo a la red.
});
