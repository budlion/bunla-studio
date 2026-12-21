// Bunla Studio. Only the files in this build belong to this worker.
// Regenerate the following block with python3 scripts/offline.py build.
// BEGIN GENERATED
const build = {
  "files": {
    "app.js": "fb052d8227e966bee8d666a0d227cc17459c6f94ad81e18c09c437313d0e5a19",
    "engine/FluidR3-License.txt": "95ff4aa7d41c7596413b4ae9c110639d0bd2836baa75af3df01718b3260faac4",
    "engine/LICENSE": "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30",
    "engine/NOTICE.txt": "91e87569ce24d34ce507df5cd2d1b0d9f72b3efc5392b580fa9435f361cbdea3",
    "engine/bank.bin": "c6fb22ce6c1c8ed8aeb80b549a8687dc057ff7661ea767a64cf2a384e9a9ed35",
    "engine/core.js": "9ef86e1cea774e57f1012ee23f7d280bdea06a1540f2ffda0586e71c6a2a7994",
    "engine/engine.js": "ab473143682f2ecdb53f78f9d6f933c010e601ca0d789407de0cd423e3a542dd",
    "engine/engine.wasm": "a858bc47d1920203614e2c5713ec23926686898cc3b11a778860f85d010eae44",
    "engine/export.js": "01fd2f0f53a1d7da14391f24432c868a44525d845849092cb462057d9b8ed81f",
    "engine/processor.js": "8b065a641cae082d8271770b43988ed63535e17583d29a5529096e240cb6f164",
    "icons/192.png": "839ddef49644297059d00c9b29a4966924212026090f68fc4812f392dc4d1d01",
    "icons/512.png": "e25b68963457e8350adf7887545178366b8bc722773a4166e58bd3a9091f125f",
    "index.html": "10236f3f251b3fd9b0a16e9c5e7c1090e118870919da16db51f4ea62a502f977",
    "library.js": "ee05b9a4f6a3ee5a00d93454e9fed87a0ad848b49752249e4c277acceec28e36",
    "manifest.webmanifest": "aa54b26b82fe68d1cc2d7ac0c4536e153ed6881740ca0948e21c72438dbe0d46",
    "offline.js": "94a89574c44f6aa5d5636d1f83f29abfb4b22590de26d14d4b38f01c6cdf0fdd",
    "pattern.js": "aa894f8b48c67f2bac8e08ce3cff44ad85135021b7d48dee3836da51ee5cfc8d",
    "presets.js": "bcb4c759dfb742951871e7f43ecceb58e11d220f646b1de73e3974122212b81d",
    "rabbit.png": "a4d2145a33c6a9622a4f26f60c44c903408770804fd1156486a71374152b088a",
    "score.js": "5947a4d14f2cc112c534b9687de184120c2dc89ef9be5db8009ab1db3d3fd19c",
    "style.css": "a2ee572da8a3e748f7f94331066b283fba6021fb8a20ae1bbbf3a6416620ddf9",
    "ui.js": "e979f60376a4b2d5e4958d2e1fb98f5413193d2605780df1a045ae2b770e1198",
    "views.js": "a13dfce9a14dd3e93f954b4684c4e392e66b97143fc3abe829236dfd906ea5ba"
  },
  "version": "a9167f2d1637a3fd10657c99"
};
// END GENERATED

const base = self.registration.scope;
const prefix = "bunla-web:" + encodeURIComponent(base) + ":";
const name = prefix + build.version;
const assets = new Map(Object.entries(build.files).map(([file, digest]) =>
  [new URL(file, base).href, digest]));
const loading = new Map();

async function matches(response, url) {
  if (response?.status !== 200) return false;
  const bytes = await response.clone().arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const actual = Array.from(digest, n => n.toString(16).padStart(2, "0")).join("");
  return assets.get(url) === actual;
}

async function getVerified(cache, url) {
  const entry = await cache.match(url);
  if (await matches(entry, url)) return entry;
  // Never combine part of a new deployment with a previous cached release.
  let response = await fetch(url, {cache: "reload", redirect: "follow", mode: "same-origin"});
  if (!await matches(response, url)) throw new Error("Studio file mismatch");
  // Some static hosts redirect index.html to the directory. Navigations
  // reject cached responses marked as redirected. Preserve the decoded body.
  if (response.redirected) {
    const headers = new Headers(response.headers);
    headers.delete("Content-Encoding");
    headers.delete("Content-Length");
    response = new Response(response.body, {headers});
  }
  await cache.put(url, response.clone());
  return response;
}

function load(cache, url) {
  if (!loading.has(url)) {
    loading.set(url, getVerified(cache, url).finally(() => loading.delete(url)));
  }
  return loading.get(url);
}

// Bound parallelism so a tablet does not fetch or decode all assets at once.
async function prepare() {
  const cache = await caches.open(name);
  const files = Array.from(assets.keys());
  for (let i = 0; i < files.length; i += 4) {
    await Promise.all(files.slice(i, i + 4).map(url => load(cache, url)));
  }
}

// New versions wait for all Studio tabs to close. There is no forced reload.
self.addEventListener("install", event => {
  event.waitUntil(prepare().catch(async error => {
    await caches.delete(name);
    throw error;
  }));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== name) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("message", event => {
  const port = event.ports[0];
  if (event.data !== "bunla:check" || !port) return;
  event.waitUntil(prepare().then(
    () => port.postMessage({ready: true, version: build.version}),
    () => port.postMessage({ready: false})
  ));
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET" || req.headers.has("Range")) return;
  const url = new URL(req.url);
  url.search = "";
  url.hash = "";
  const key = url.href === base ? new URL("index.html", base).href : url.href;
  if (!assets.has(key)) return;
  event.respondWith((async () => {
    try {
      return (await load(await caches.open(name), key)).clone();
    } catch {
      return new Response("Studio files unavailable. Reconnect and reopen Studio.", {
        status: 503, headers: {"Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store"}
      });
    }
  })());
});
