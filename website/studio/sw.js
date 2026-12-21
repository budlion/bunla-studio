// Bunla Studio. Only the files in this build belong to this worker.
// Regenerate the following block with python3 scripts/offline.py build.
// BEGIN GENERATED
const build = {
  "files": {
    "app.js": "b408ae99857f8cf40db3ec8d326743bb64d96f1448f83d03e617dd3c60b3623d",
    "engine/FluidR3-License.txt": "95ff4aa7d41c7596413b4ae9c110639d0bd2836baa75af3df01718b3260faac4",
    "engine/LICENSE": "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30",
    "engine/NOTICE.txt": "f1596b0a1030734d711dc9d9440c460c1c85d82db0480ec2c535f0f2f40c3af2",
    "engine/bank.bin": "7694aeb8b9ff54619e567dc2dfab5fcd4460194a6d489e9d835f1734937770ce",
    "engine/core.js": "9ef86e1cea774e57f1012ee23f7d280bdea06a1540f2ffda0586e71c6a2a7994",
    "engine/engine.js": "96cf02ceb12df109730f8f8f49e174f1c91233684bc0cf5a28f79bf65552c659",
    "engine/engine.wasm": "583d43369eb751566e16033a16f589b3e9e6cfe0d8926f059d392d83001f3e51",
    "engine/export.js": "01fd2f0f53a1d7da14391f24432c868a44525d845849092cb462057d9b8ed81f",
    "engine/instruments.js": "6deb0570824c1124d7ccf3be04ff7d78fcc93637a245ec6173213e8eed11d7c0",
    "engine/processor.js": "8b065a641cae082d8271770b43988ed63535e17583d29a5529096e240cb6f164",
    "icons/192.png": "839ddef49644297059d00c9b29a4966924212026090f68fc4812f392dc4d1d01",
    "icons/512.png": "e25b68963457e8350adf7887545178366b8bc722773a4166e58bd3a9091f125f",
    "index.html": "1be47734f49b8dda84c02983b216391cb4584e4d154638bb76c33e896ace2ee1",
    "library.js": "ee05b9a4f6a3ee5a00d93454e9fed87a0ad848b49752249e4c277acceec28e36",
    "manifest.webmanifest": "aa54b26b82fe68d1cc2d7ac0c4536e153ed6881740ca0948e21c72438dbe0d46",
    "offline.js": "94a89574c44f6aa5d5636d1f83f29abfb4b22590de26d14d4b38f01c6cdf0fdd",
    "pattern.js": "0560b5c7f2ba751430645c92c5c82c57adf31e4b3e36e049d33a84d2e1ca10d5",
    "presets.js": "bcb4c759dfb742951871e7f43ecceb58e11d220f646b1de73e3974122212b81d",
    "rabbit.png": "a4d2145a33c6a9622a4f26f60c44c903408770804fd1156486a71374152b088a",
    "score.js": "8ae00b33e4c1aeafa5d8773b365adb89c0cb021998ae3c75cdbdb7c7cda89f6d",
    "stage-drums.js": "a027cfe47d0a206230fe7c81b2b2ecc351e99d6f5dc299e7d2f2726056fd1f83",
    "stage-keys.js": "b43a1e244f739e2b9bee32cb172149f2bc559be693bf8e57ff187080719f735f",
    "stage-midi.js": "645219d2095d1c19cf76ad7652ad7fa3140f9244afb5e1ffe1741aba87c31c31",
    "stage-strings.js": "698c89f2002dd6abf1021c3787b469afa8a6014d2f4ac67b620254e26577a8a7",
    "stage-winds.js": "da645d4f6b1a31c73d1b79f75cba4460730b8945edc329a5045db5de6d4de382",
    "stage.js": "675be137911820711234621569a6a43253bdb07268348ca7f1d19082441ae0c7",
    "style.css": "2b133a0cdcf723288c6c7d2a8ce78371403293b9a6ed29536fcd6bdd69cf1b2c",
    "ui.js": "0d19c9c3fa827afb968691c88702e98a251bf3cd560591f32d906eff920884e5",
    "views.js": "acefcab3fa9e8f7659229456b42872f6d485fc5d93e0357b43f59b73fd71fb37"
  },
  "version": "afe6f54e76e9366137795243"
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
