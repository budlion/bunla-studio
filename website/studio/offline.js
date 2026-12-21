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

export function startOffline(onState, canRefresh = () => false) {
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
  const workers = navigator.serviceWorker;
  const seen = new WeakSet();
  let registration, generation = 0, inFlight, lastAttempt = 0, reloading = false;
  let result = "checking", installed = {}, status = "checking";

  function report(state) {
    status = state;
    onState(state, {...installed, result});
  }

  function verify() {
    const active = registration?.active;
    if (active?.state !== "activated") {
      if (!registration?.installing && !registration?.waiting && !active) report("error");
      return;
    }
    const current = ++generation;
    const channel = new MessageChannel();
    const finish = data => {
      clearTimeout(timeout);
      channel.port1.close();
      if (current !== generation || active !== registration.active) return;
      if (!data?.ready) return report("error");
      installed = data;
      const update = data.pageVersion && data.pageVersion !== data.version;
      report(update ? "update" : "ready");
      // Only an untouched, sole foreground editor may refresh automatically.
      if (update && data.sole && !document.hidden && !reloading && canRefresh()) {
        reloading = true;
        location.reload();
      }
    };
    const timeout = setTimeout(() => finish(null), 20000);
    channel.port1.onmessage = event => finish(event.data);
    try { active.postMessage("bunla:check", [channel.port2]); }
    catch { finish(null); }
  }

  function watch() {
    for (const worker of [registration.installing, registration.waiting, registration.active]) {
      if (!worker || seen.has(worker)) continue;
      seen.add(worker);
      const activate = () => {
        if (worker.state !== "installed") return;
        // Wait for the install task to settle before asking an older controller
        // to hand over. A busy worker can defer the first activation request.
        for (const delay of [750, 2500, 6000]) setTimeout(() => {
          if (worker.state === "installed") worker.postMessage("bunla:activate");
        }, delay);
      };
      activate();
      worker.addEventListener("statechange", () => {
        activate();
        if (worker.state === "activated") {
          result = "current";
          verify();
        } else if (worker.state === "redundant" && !registration.installing) {
          result = "failed";
          verify();
        }
      });
    }
  }
  function observe(reg) {
    if (reg?.scope !== scope.href || reg === registration) return;
    registration = reg;
    reg.addEventListener("updatefound", watch);
    watch();
  }

  async function check() {
    lastAttempt = Date.now();
    result = "checking";
    try {
      if (!registration) observe(await workers.getRegistration(scope.href));
      if (registration?.active) {
        if (installed.version) report(status);
        else verify();
        await registration.update();
      } else {
        observe(await workers.register(script, {scope: scope.href, updateViaCache: "none"}));
      }
      watch();
      if (!registration.installing && !registration.waiting) result = "current";
    } catch {
      result = navigator.onLine ? "failed" : "offline";
    }
    verify();
  }
  function request() {
    return inFlight ??= check().finally(() => { inFlight = null; });
  }
  function resume() {
    if (!document.hidden && Date.now() - lastAttempt > 1000) request();
  }

  report("checking");
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    pendingInstall = event;
  });
  window.addEventListener("appinstalled", () => { pendingInstall = null; });
  window.addEventListener("online", request);
  window.addEventListener("offline", () => { result = "offline"; verify(); });
  window.addEventListener("focus", resume);
  window.addEventListener("pageshow", event => { if (event.persisted) request(); });
  document.addEventListener("visibilitychange", resume);
  workers.addEventListener("controllerchange", () => {
    if (registration) { watch(); verify(); }
  });
  setInterval(resume, 15 * 60 * 1000);
  request();
  return request;
}
