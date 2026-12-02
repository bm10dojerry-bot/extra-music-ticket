/** @param {string} expiresAt */
export function transferTimeLeft(expiresAt, now = Date.now()) {
  const seconds = Math.ceil((Date.parse(expiresAt) - now) / 1000);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return [Math.floor(seconds / 60), seconds % 60]
    .map(part => String(part).padStart(2, "0"))
    .join(":");
}

/** @param {string} expiresAt @param {(value: string | null) => void} onTick */
export function watchTransferClock(expiresAt, onTick) {
  const deadline = Date.parse(expiresAt);
  let timer;
  function stop() {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", tick);
    window.removeEventListener("pageshow", tick);
  }
  function tick() {
    window.clearTimeout(timer);
    const now = Date.now();
    const value = transferTimeLeft(expiresAt, now);
    onTick(value);
    if (value === null) {
      stop();
      return;
    }
    timer = window.setTimeout(tick, (deadline - now) % 1000 || 1000);
  }
  document.addEventListener("visibilitychange", tick);
  window.addEventListener("pageshow", tick);
  tick();
  return stop;
}
