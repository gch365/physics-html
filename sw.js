/* physics-html 离线缓存：本地优先 + 后台 304 校验，断网可打开 */
var CACHE = 'ph-offline-v3';
var MAX_ITEMS = 240;

self.addEventListener('install', function(e){ self.skipWaiting(); });
self.addEventListener('activate', function(e){
  e.waitUntil((async function(){
    var keys = await caches.keys();
    await Promise.all(keys.filter(function(k){ return k !== CACHE; }).map(function(k){ return caches.delete(k); }));
    await self.clients.claim();
    // 缓存版本升级后，通知已打开的页面自动刷新一次（带会话标记防循环）
    var cs = await self.clients.matchAll({type:'window'});
    cs.forEach(function(c){ c.postMessage({phCacheUpdated:'upgrade'}); });
  })());
});

function condHeaders(cached){
  var h = {};
  if(cached){
    if(cached.headers.has('etag')) h['If-None-Match'] = cached.headers.get('etag');
    else if(cached.headers.has('last-modified')) h['If-Modified-Since'] = cached.headers.get('last-modified');
  }
  return h;
}
async function trim(cache){
  var keys = await cache.keys();
  for(var i = 0; i < keys.length - MAX_ITEMS; i++) await cache.delete(keys[i]);
}
async function revalidate(url, cached, cache){
  try{
    var res = await fetch(url.href, {headers: condHeaders(cached), credentials: 'same-origin'});
    if(res.status === 304) return;
    if(res.ok){
      await cache.put(url.href, res.clone());
      await trim(cache);
      var cs = await self.clients.matchAll({type:'window'});
      cs.forEach(function(c){ c.postMessage({phCacheUpdated: url.pathname}); });
    }
  }catch(e){}
}
self.addEventListener('fetch', function(e){
  var req = e.request;
  if(req.method !== 'GET') return;
  var url = new URL(req.url);
  if(url.origin !== self.location.origin) return;
  var isDoc = req.mode === 'navigate';
  if(!isDoc && !/\.(html?|js|css|png|jpe?g|gif|svg|webp|woff2?|json|txt)$/i.test(url.pathname)) return;
  e.respondWith((async function(){
    var cache = await caches.open(CACHE);
    var cached = await cache.match(url.href) || await cache.match(req);
    if(cached){
      e.waitUntil(revalidate(url, cached, cache));
      return cached;
    }
    try{
      var res = await fetch(req);
      if(res && res.ok){ await cache.put(url.href, res.clone()); await trim(cache); }
      return res;
    }catch(err){
      return Response.error();
    }
  })());
});
