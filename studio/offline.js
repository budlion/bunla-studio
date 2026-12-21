// Display "ready" only after the active worker has verified every local asset.
let pendingInstall;
export async function installOffline() {
  if (!pendingInstall) return "manual";
  const request = pendingInstall;
  pendingInstall = null;
  try {
    await request.prompt();
    return (await request.userChoice).outcome;
  } catch { return "manual"; }
}

export function startOffline(onState) {
  if (globalThis.BUNLA_ASSETS) {
    // The downloadable HTML can also be opened from an HTTPS link.
    // It must never register a worker at the download site's root.
    onState(location.protocol === "file:" ? "ready" : "onlineOnly");
    return () => {};
  }
  const scope = new URL("./", import.meta.url);
  if (!scope.pathname.endsWith("/studio/") || !window.isSecureContext || !("serviceWorker" in navigator)) {
    onState("onlineOnly");
    return () => {};
  }

  const script = new URL("./sw.js", scope);
  let registration, state, check = 0, stopped = false;
  const listeners = new AbortController();
  const options = {signal: listeners.signal};
  const seen = new WeakSet();

  function report(value) {
    if (stopped || state === value) return;
    state = value;
    onState(value);
  }

  function verify() {
    const active = registration?.active;
    if (active?.state !== "activated") {
      if (!registration?.installing && !registration?.waiting && !active) report("error");
      return;
    }
    const generation = ++check;
    const channel = new MessageChannel();
    const finish = valid => {
      clearTimeout(timeout);
      channel.port1.close();
      if (check !== generation || stopped) return;
      report(valid ? (registration.waiting ? "update" : "ready") : "error");
    };
    const timeout = setTimeout(() => finish(false), 20000);
    channel.port1.onmessage = event => finish(event.data?.ready === true);
    try { active.postMessage("bunla:check", [channel.port2]); }
    catch { finish(false); }
  }

  function watch() {
    for (const worker of [registration.installing, registration.waiting, registration.active]) {
      if (!worker || seen.has(worker)) continue;
      seen.add(worker);
      worker.addEventListener("statechange", () => {
        if (worker.state === "redundant" && !registration.active) report("error");
        else if (worker.state === "installed" || worker.state === "activated") verify();
      }, options);
    }
    verify();
  }

  function observe(reg) {
    if (reg?.scope !== scope.href || reg === registration || stopped) return;
    registration = reg;
    reg.addEventListener("updatefound", watch, options);
    watch();
  }

  async function register() {
    try {
      // Existing installations keep working while the network is unavailable.
      observe(await navigator.serviceWorker.getRegistration(scope.href));
      observe(await navigator.serviceWorker.register(script, {scope: scope.href, updateViaCache: "none"}));
      verify();
    } catch {
      if (registration?.active) verify();
      else report("error");
    }
  }

  report("checking");
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    pendingInstall = event;
  }, options);
  window.addEventListener("appinstalled", () => { pendingInstall = null; }, options);
  window.addEventListener("online", register, options);
  window.addEventListener("offline", verify, options);
  window.addEventListener("pageshow", event => { if (event.persisted) verify(); }, options);
  register();
  return () => {
    stopped = true;
    // The one-shot browser install event remains usable after Check again.
    listeners.abort();
  };
}
