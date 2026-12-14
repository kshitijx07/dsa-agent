// One shared scroll listener for every parallax effect on the page (same idea as pointerParallax.js).
// The window scroll position is written at most once per animation frame to one CSS variable on <html>:
//   --scroll-y   pixels scrolled, as a plain number
// Components use it in CSS, e.g. transform: translate3d(0, calc(var(--scroll-y, 0) * -0.05px), 0).

const shared = new WeakMap(); // window -> { count, stop }

function start(win, root) {
  const reduce = win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  if (reduce) return () => {};

  let frame = 0;
  const flush = () => {
    frame = 0;
    root.style.setProperty('--scroll-y', String(Math.round(win.scrollY || 0)));
  };
  const onScroll = () => {
    if (!frame) frame = win.requestAnimationFrame(flush);
  };
  win.addEventListener('scroll', onScroll, { passive: true });
  return () => {
    win.removeEventListener('scroll', onScroll);
    if (frame) win.cancelAnimationFrame(frame);
    root.style.setProperty('--scroll-y', '0');
  };
}

/** Start tracking (shared, reference-counted). Returns a function that stops this user's tracking. */
export function acquireScrollParallax({ win = window, root = document.documentElement } = {}) {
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
