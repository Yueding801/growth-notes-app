const CACHE_NAME = 'growth-notes-v1';
const ASSETS = [
    '/index.html',
    '/admin.html',
    '/post.html',
    '/css/style.css',
    '/js/app.js',
    '/js/admin.js',
    '/js/post.js',
    '/manifest.json',
    // 可选 CDN 资源也缓存
    'https://cdn.jsdelivr.net/npm/marked@4.3.0/marked.min.js',
    'https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/lib/highlight.min.js',
    'https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/styles/github.min.css',
    'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css'
];

// 安装事件：预缓存核心资源
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(ASSETS);
        })
    );
});

// 激活事件：清理旧缓存
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
            );
        })
    );
});

// 请求拦截：优先网络，失败回退缓存
self.addEventListener('fetch', (event) => {
    // 跳过非 GET 请求
    if (event.request.method !== 'GET') return;

    event.respondWith(
        fetch(event.request)
            .then((response) => {
                // 网络成功，缓存一份（仅缓存同源或 CDN 资源）
                if (response && response.status === 200) {
                    const clone = response.clone();
                    caches.open(CACHE_NAME).then((cache) => {
                        cache.put(event.request, clone);
                    });
                }
                return response;
            })
            .catch(() => {
                // 网络失败，从缓存返回
                return caches.match(event.request);
            })
    );
});