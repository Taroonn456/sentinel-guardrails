// A tab opened before a new build asks for page files that no longer exist.
// Reloading once fetches the current build; the timestamp guard stops a reload loop.
const KEY = "stale-chunk-reload-at";
const WINDOW_MS = 15_000;

const PATTERN =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i;

export function isStaleChunkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return PATTERN.test(message);
}

/** Reloads the page once for a stale-build error. Returns true when a reload was started. */
export function reloadOnceForStaleChunk(error: unknown): boolean {
  if (typeof window === "undefined" || !isStaleChunkError(error)) return false;
  try {
    const last = Number(window.sessionStorage.getItem(KEY) ?? "0");
    if (Date.now() - last < WINDOW_MS) return false;
    window.sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}
