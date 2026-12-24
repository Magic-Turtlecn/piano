const CACHE_VERSION = "piano-lib-v9";
const PRECACHE_ASSETS = [
  "./",
  "./index.html",
  "./songs.js",
  "./manifest.webmanifest",
  "./shared/styles.css",
  "./shared/synth.js",
  "./shared/app.js",
  "./shared/assets/icon-180.png",
  "./shared/assets/icon-192.png",
  "./shared/assets/icon-512.png",
  "./shared/assets/grand_piano.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) =>
      Promise.allSettled(PRECACHE_ASSETS.map((url) => cache.add(url)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith("piano-lib-") && key !== CACHE_VERSION)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

function isHeavyStaticAsset(pathname) {
  return (
    pathname.includes("/shared/assets/") ||
    /\/assets\/(page_\d+\.png|cover\.webp|acoustic_grand_piano\.js)$/i.test(pathname) ||
    /\.(png|webp|jpg|jpeg|svg|mp3|ogg|woff2?)$/i.test(pathname)
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 重型静态资源（共享音源、谱图、WebP 封面、图标）使用 Cache-First
  if (isHeavyStaticAsset(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const cached =
          (await cache.match(req)) ||
          (await cache.match(req, { ignoreSearch: true }));
        if (cached) return cached;

        const resp = await fetch(req);
        if (resp && resp.ok) {
          cache.put(req, resp.clone());
        }
        return resp;
      })
    );
    return;
  }

  // HTML / JS / CSS / 曲目数据使用 Network-First，保证在线即时更新、离线仍可用
  event.respondWith(
    caches.open(CACHE_VERSION).then(async (cache) => {
      try {
        const resp = await fetch(req);
        if (resp && resp.ok) {
          cache.put(req, resp.clone());
        }
        return resp;
      } catch (err) {
        const cached =
          (await cache.match(req)) ||
          (await cache.match(req, { ignoreSearch: true })) ||
          (req.mode === "navigate" ? await cache.match("./index.html") : undefined);
        if (cached) return cached;
        throw err;
      }
    })
  );
});
