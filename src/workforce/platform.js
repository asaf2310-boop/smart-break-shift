/** Small fixes for how phones run the app: keyboard space and updates of an open app. */

/**
 * iOS keeps fixed elements behind the on-screen keyboard. `--wf-kb` holds the
 * covered height, so an open sheet and its save button stay above it.
 */
export function trackKeyboard() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const update = () => {
    const zoomed = viewport.scale > 1.01;
    const covered = Math.round(window.innerHeight - viewport.height - viewport.offsetTop);
    // Below 80px it is browser chrome moving, not a keyboard.
    document.documentElement.style.setProperty("--wf-kb", `${!zoomed && covered > 80 ? covered : 0}px`);
  };
  viewport.addEventListener("resize", update);
  viewport.addEventListener("scroll", update);
}

let stale = false;
const reloadIfStale = () => {
  // Never under an open sheet: the visitor may be in the middle of a form.
  if (!stale || document.querySelector(".wf-sheet")) return false;
  stale = false;
  window.location.reload();
  return true;
};

/**
 * An app opened from the home screen can stay alive for days. Each return to it
 * looks for a new version; once one took over, the next screen change or return
 * reloads. All demo data and drafts are in browser storage and survive that.
 */
export function followUpdates() {
  const worker = navigator.serviceWorker;
  if (!worker) return;
  let controlled = Boolean(worker.controller);
  worker.addEventListener("controllerchange", () => {
    if (controlled) stale = true;
    controlled = true;
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || reloadIfStale()) return;
    worker.getRegistration().then((r) => r?.update()).catch(() => {});
  });
}

export { reloadIfStale };
