// Bunla Studio. Only the files in this build belong to this worker.
// Regenerate the following block with python3 scripts/offline.py build.
// BEGIN GENERATED
const build = {
  "files": {
    "analysis.js": "c6f89b6bb90cda43afbbc03b29562b568f7aa59dfa994dac44fb2720cd048f6a",
    "app.js": "75c22ca2d6141a0cb3d7f8ff55160a2bc9d2330e827c814491820b71210d97da",
    "automation.css": "631eb93e677dca90b4bdee99763e2e3fb9776aba9c1cbaca9deaf069681f9e73",
    "automation.js": "6caf114f7308bb4142417a5e57ec81be1a9cda37d464b26e46fc65d622d04c5b",
    "engine/FluidR3-License.txt": "95ff4aa7d41c7596413b4ae9c110639d0bd2836baa75af3df01718b3260faac4",
    "engine/LICENSE": "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30",
    "engine/NOTICE.txt": "f1596b0a1030734d711dc9d9440c460c1c85d82db0480ec2c535f0f2f40c3af2",
    "engine/bank.bin": "7694aeb8b9ff54619e567dc2dfab5fcd4460194a6d489e9d835f1734937770ce",
    "engine/core.js": "2fd88e794ba3e7c708403fef8f4101e98a04bf118fbcd86060e2f150ab8110c2",
    "engine/engine.js": "23cb4563f26afb07d59581a76dea6769983210501fd8ea4e97f3b66ca7603f22",
    "engine/engine.wasm": "cb6e140a8474599c55a7b7fe840012197360d934ee4bd06fe893e983dd5cc891",
    "engine/export.js": "93e7db3dda596e61d010e9f8d6f478d2fbdd27e500e3155ed222a62dadfe89bb",
    "engine/instruments.js": "6deb0570824c1124d7ccf3be04ff7d78fcc93637a245ec6173213e8eed11d7c0",
    "engine/processor.js": "e521ae3245f0e496aa43bf2bc824ad7bc8cfb8645deabb4834e088ccd003c117",
    "fx-graph.css": "87f2e592ecad25627eaeea6cb8dd902c7c8c8012a9e6659b7991577e22a6003b",
    "fx-graph.js": "494e641e389e8362e6e83a5b6e3585a2e2281142e839b20d4ee396a170c4566d",
    "fx-rig.js": "f825b720791215c0816e9f15eef37a130460878821af37fc629cf6e44f13a680",
    "icons/192.png": "839ddef49644297059d00c9b29a4966924212026090f68fc4812f392dc4d1d01",
    "icons/512.png": "e25b68963457e8350adf7887545178366b8bc722773a4166e58bd3a9091f125f",
    "index.html": "888aa2416dd76f673a81e59dc842a014f84edde3f7150c144b47d2b035716218",
    "library.js": "ee05b9a4f6a3ee5a00d93454e9fed87a0ad848b49752249e4c277acceec28e36",
    "manifest.webmanifest": "aa54b26b82fe68d1cc2d7ac0c4536e153ed6881740ca0948e21c72438dbe0d46",
    "meter.js": "027c740514b0fb730b432880b9e63f6e3d1e2d7c6c76699c06d69e5f00ba6a02",
    "mix-desk.js": "20f29b850d1d6d08623c4b258ad198945638133fae95917305f9c585c2975e49",
    "mixer.css": "cfb9c1d7be5688bdcec35cdf0d950a4661781cec8d2e5dcb5e96ae14bc038303",
    "mixer.js": "c598c0511d097ee88c0e4e0624082697e2eebdde279841d4367c14bd2d0b2eca",
    "offline.js": "94a89574c44f6aa5d5636d1f83f29abfb4b22590de26d14d4b38f01c6cdf0fdd",
    "pattern.js": "0560b5c7f2ba751430645c92c5c82c57adf31e4b3e36e049d33a84d2e1ca10d5",
    "presets.js": "35729ecc2f7514314f4f59df37778b1feab6339802f19c684bab88e8a6fa2e9f",
    "rabbit.png": "a4d2145a33c6a9622a4f26f60c44c903408770804fd1156486a71374152b088a",
    "score.js": "1901911eb38f812019e402d2ebb3b097724faf930e2b66cfb608ec00f45f1812",
    "stage-drums.js": "97807e1cd71ddbd2170d1993f144f994415ae378ae00798e91b83f713be1e9d4",
    "stage-keys.js": "7544efa2dda20f5f64d0d26f81db74ea396df3dad431dee094e18ef74991b4b2",
    "stage-midi.js": "53f06ed0f3f70a3c41564b430ba119d7d55a00a6f1b1dca24799d25cf153906c",
    "stage-strings.js": "f4e862acdb9d5e23134c01fe275270c1e6c831a5d1fd8225cc613412b8f4adf5",
    "stage-winds.js": "da645d4f6b1a31c73d1b79f75cba4460730b8945edc329a5045db5de6d4de382",
    "stage.js": "675be137911820711234621569a6a43253bdb07268348ca7f1d19082441ae0c7",
    "style.css": "18fa23351c1beda296c02db817ed60ba4b5a3aa596e074f141fd674fa1713539",
    "ui.js": "c0141126a5ae6fe77d028b17602ed7a6bc1e330f79796e709f88ed937a03a688",
    "views.js": "5df5dcdce9bbb6852a60f6f5f7f3cc8211b15a96da84aafc0cbca9e2076d2ca8"
  },
  "version": "3fde07c64b91ae837c0c6ee9"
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
