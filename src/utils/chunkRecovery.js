const CHUNK_RELOAD_KEY = "sasyra_chunk_reload_ts";
const CHUNK_RELOAD_COOLDOWN_MS = 30_000;

/**
 * Detects stale-chunk / dynamic import errors that happen after a new deploy
 * when an older HTML/SW references hashed /assets/* chunks that no longer exist.
 */
export function isChunkLoadError(err) {
  const msg = String(err?.message || err?.reason?.message || err?.reason || err || "");
  return /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk .* failed|ChunkLoadError|Unable to preload CSS|Expected a JavaScript-or-Wasm module script/i.test(msg);
}

/**
 * Reloads once (with 30s anti-loop guard) and clears stale caches before reloading.
 * Returns true if a reload was triggered, false if skipped (e.g. cooldown active or not a chunk error).
 */
export function attemptChunkRecovery(err, { storage = globalThis.sessionStorage, cachesApi = globalThis.caches, reloadFn = () => globalThis.location?.reload?.(), now = Date.now() } = {}) {
  if (!isChunkLoadError(err)) return false;
  try {
    const prev = Number(storage?.getItem?.(CHUNK_RELOAD_KEY) || 0);
    if (prev && now - prev < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    storage?.setItem?.(CHUNK_RELOAD_KEY, String(now));
  } catch {
    // ignore storage errors
  }

  const doReload = () => {
    try { reloadFn(); } catch { /* ignore */ }
  };

  if (cachesApi && typeof cachesApi.keys === "function") {
    cachesApi.keys()
      .then((keys) => Promise.all(keys.map((k) => cachesApi.delete(k))))
      .finally(doReload);
  } else {
    doReload();
  }
  return true;
}

export function installChunkRecovery() {
  if (typeof window === "undefined") return;
  window.addEventListener("vite:preloadError", (event) => {
    event?.preventDefault?.();
    attemptChunkRecovery(event?.payload || new Error("vite:preloadError"));
  });
  window.addEventListener("unhandledrejection", (event) => {
    if (isChunkLoadError(event?.reason)) {
      event?.preventDefault?.();
      attemptChunkRecovery(event.reason);
    }
  });
}
