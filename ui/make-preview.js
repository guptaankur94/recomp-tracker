/* Copies the app into a folder as a try-out version that can live next to the real one on the same site:
     node ui/make-preview.js <folder>      (e.g. preview/ui on main)
   Browsers share storage across a whole site, so the copy keeps everything apart: its own names for localStorage
   and the photo database, no service worker (it would delete the real app's offline files), no home-screen manifest. */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const out = path.resolve(process.argv[2] || path.join(root, 'dist-ui-preview'));
fs.rmSync(out, { recursive: true, force: true });
for (const p of ['js', 'styles', 'fonts', 'images/icons']) fs.cpSync(path.join(root, p), path.join(out, p), { recursive: true });

const isolate = `<script>
    /* Try-out copy: its own storage, so the real app's data can't be read or changed from here */
    (() => {
      const real = window.localStorage, P = 'uipreview:';
      const keys = () => Object.keys(real).filter(k => k.startsWith(P)).map(k => k.slice(P.length));
      const api = {
        getItem: k => real.getItem(P + k), setItem: (k, v) => real.setItem(P + k, v), removeItem: k => real.removeItem(P + k),
        clear: () => keys().forEach(k => real.removeItem(P + k)), key: i => { const k = keys()[i]; return k === undefined ? null : k; }
      };
      const store = new Proxy({}, {
        get: (t, k) => k === 'length' ? keys().length : api[k] || (typeof k === 'string' ? real.getItem(P + k) ?? undefined : undefined),
        set: (t, k, v) => { real.setItem(P + k, v); return true; },
        has: (t, k) => typeof k === 'string' && real.getItem(P + k) !== null,
        deleteProperty: (t, k) => { real.removeItem(P + k); return true; },
        ownKeys: keys,
        getOwnPropertyDescriptor: (t, k) => typeof k === 'string' && real.getItem(P + k) !== null ? { value: real.getItem(P + k), enumerable: true, configurable: true, writable: true } : undefined
      });
      Object.defineProperty(window, 'localStorage', { value: store });
      if (window.IDBFactory) {
        const open = IDBFactory.prototype.open;
        IDBFactory.prototype.open = function (name, ...rest) { return open.call(this, P + name, ...rest); };
      }
      if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('off in the try-out copy'));
    })();
  </script>
`;
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const swap = (from, to) => { if (!from.test(html)) throw new Error(`index.html changed: ${from}`); html = html.replace(from, () => to); };
swap(/ *<link rel="manifest"[^>]*>\n/, '');
swap(/( *<!-- iPhone launch screens -->\n)?( *<link rel="apple-touch-startup-image"[^>]*>\n)+/, '');
swap(/<title>Recomp<\/title>/, '<title>Recomp new look (try-out)</title>\n  <meta name="robots" content="noindex">');
swap(/(name="apple-mobile-web-app-title" content=")Recomp"/, 'name="apple-mobile-web-app-title" content="Recomp new"');
swap(/<meta charset="UTF-8">\n/, `<meta charset="UTF-8">\n  ${isolate}`);
swap(/const APP_VERSION = '[^']+'/, html.match(/const APP_VERSION = '[^']+'/)[0].replace(/'$/, " try-out'"));
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log(`Try-out copy in ${out}`);
