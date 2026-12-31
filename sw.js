const C="etp-v38",F=["fondo.jpg","./","index.html","styles.css","app.js","js/motor.js","js/lecciones.js","js/vendor/html-to-image.js","js/datos.js","js/solicitudes.js","js/config.js","data/programa.js","data/programa-auto.js","data/pautas.js","manifest.json","icon.svg"];
self.addEventListener("install",e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F))));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x))))));
self.addEventListener("fetch",e=>{if(e.request.method!=="GET")return;e.respondWith(fetch(e.request).then(r=>{const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp));return r}).catch(()=>caches.match(e.request)))});
