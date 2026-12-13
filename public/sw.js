'use strict';
const cacheName='bol-shell-__BUILD__';
const files=__SHELL_FILES__;
self.addEventListener('install',event=>{
  self.skipWaiting?.();
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(files)));
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()) if(key.startsWith('bol-shell-') && key!==cacheName) await caches.delete(key);
    await self.clients?.claim?.();
  })());
});
self.addEventListener('fetch',event=>{
  const {request}=event,url=new URL(request.url);
  if(request.method!=='GET' || url.origin!==self.location.origin || url.search || !files.includes(url.pathname)) return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    try{
      const fresh=await fetch(request);
      if(fresh && fresh.ok) cache.put(url.pathname,fresh.clone()).catch(()=>{});
      return fresh;
    }catch{
      return await cache.match(url.pathname);
    }
  })());
});
