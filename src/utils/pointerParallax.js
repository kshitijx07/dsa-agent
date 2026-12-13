// One shared pointer listener for every decorative 3D scene on the page.
// Instead of React state (which re-rendered the whole SVG scene on every mouse move), the pointer position is
// written at most once per animation frame to two CSS variables on <html>:
//   --tilt-x, --tilt-y  in [-1, 1]  (0 = centre)
// Components use them in CSS, e.g. transform: translate3d(calc(var(--tilt-x, 0) * 12px), 0, 0).

const shared = new WeakMap(); // window -> { count, stop }

function start(win, root) {
  const reduce = win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  if (reduce) return () => {};

  let frame = 0;
  let latest = null;
  const flush = () => {
    frame = 0;
    if (!latest) return;
    root.style.setProperty('--tilt-x', latest.x.toFixed(3));
    root.style.setProperty('--tilt-y', latest.y.toFixed(3));
  };
  const onMove = (e) => {
    latest = {
      x: (e.clientX / (win.innerWidth || 1) - 0.5) * 2,
      y: (e.clientY / (win.innerHeight || 1) - 0.5) * 2,
    };
    if (!frame) frame = win.requestAnimationFrame(flush);
  };
  win.addEventListener('pointermove', onMove, { passive: true });
  return () => {
    win.removeEventListener('pointermove', onMove);
    if (frame) win.cancelAnimationFrame(frame);
  };
}

/** Start tracking (shared, reference-counted). Returns a function that stops this user's tracking. */
export function acquirePointerParallax({ win = window, root = document.documentElement } = {}) {
  let entry = shared.get(win);
  if (!entry) {
    entry = { count: 0, stop: start(win, root) };
    shared.set(win, entry);
  }
  entry.count += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    entry.count -= 1;
    if (entry.count === 0) {
      entry.stop();
      shared.delete(win);
    }
  };
}
