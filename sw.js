// Service Worker · 离线可用
// 策略：首次访问把静态资源缓存好；之后网络优先、失败回退缓存
// 发布新版本时把 CACHE_VERSION 加一即可让用户下次访问更新

const CACHE_VERSION = 'travel-frog-v2';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './stories.js',
  './data.js',
  './sounds.js',
  './ambient.js',
  './wechat-share.js',
  './game.js',
  './icon.svg',
  './manifest.webmanifest',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE_VERSION).then((c) => c.put(e.request, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html')))
  );
});
