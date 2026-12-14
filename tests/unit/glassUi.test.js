// Glass UI + parallax: the rules that keep it fast, readable and safe.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const css = read('src/index.css');

function fakeWindow({ reducedMotion = false } = {}) {
  const listeners = new Map();
  const frames = [];
  const props = {};
  const win = {
    scrollY: 0,
    listeners,
    frames,
    props,
    handlers: {},
    matchMedia: () => ({ matches: reducedMotion }),
    addEventListener: (type, fn) => { listeners.set(type, (listeners.get(type) || 0) + 1); win.handlers[type] = fn; },
    removeEventListener: (type) => listeners.set(type, (listeners.get(type) || 1) - 1),
    requestAnimationFrame: (fn) => frames.push(fn),
    cancelAnimationFrame: () => {},
    root: { style: { setProperty: (k, v) => { props[k] = v; props.writes = (props.writes || 0) + 1; } } },
  };
  return win;
}

describe('Scroll parallax', () => {
  it('shares one passive listener and writes the position once per frame', async () => {
    const { acquireScrollParallax } = await import('../../src/utils/scrollParallax.js');
    const win = fakeWindow();
    const releaseA = acquireScrollParallax({ win, root: win.root });
    const releaseB = acquireScrollParallax({ win, root: win.root });
    assert.equal(win.listeners.get('scroll'), 1, 'one listener for every user');
    const writesAtStart = win.props.writes || 0;
    for (let i = 1; i <= 100; i++) { win.scrollY = i * 3; win.handlers.scroll(); }
    assert.equal(win.frames.length, 1, 'one animation frame for 100 scroll events');
    win.frames.shift()();
    assert.equal(win.props.writes - writesAtStart, 1, 'one CSS variable written once');
    assert.equal(win.props['--scroll-y'], '300');
    releaseA();
    assert.equal(win.listeners.get('scroll'), 1);
    releaseB();
    assert.equal(win.listeners.get('scroll'), 0, 'listener removed when nobody needs it');
  });

  it('respects "reduce motion": no listener at all', async () => {
    const { acquireScrollParallax } = await import('../../src/utils/scrollParallax.js');
    const win = fakeWindow({ reducedMotion: true });
    acquireScrollParallax({ win, root: win.root })();
    assert.equal(win.listeners.get('scroll') || 0, 0);
  });
});

// ---- colour helpers (WCAG contrast) ----
function block(selector) {
  const m = css.match(new RegExp(`(^|\\n)${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`));
  assert.ok(m, `${selector} block exists`);
  return m[2];
}
function token(blockText, name) {
  const m = blockText.match(new RegExp(`${name}:\\s*([^;]+);`));
  assert.ok(m, `${name} is defined`);
  return m[1].trim();
}
function parseColor(v) {
  if (v.startsWith('#')) return [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16), 1];
  const m = v.match(/rgba?\(([^)]+)\)/);
  assert.ok(m, `colour ${v}`);
  const p = m[1].split(',').map((x) => Number(x.trim()));
  return [p[0], p[1], p[2], p[3] ?? 1];
}
const over = (top, bottom) => top.slice(0, 3).map((c, i) => c * top[3] + bottom[i] * (1 - top[3])).concat(1);
const lum = ([r, g, b]) => [r, g, b].map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

describe('Glass surfaces', () => {
  for (const [name, selector] of [['light', ':root'], ['dark', '.dark']]) {
    it(`${name} theme: glass tokens exist and text on glass meets WCAG AA (4.5:1)`, () => {
      const b = block(selector);
      for (const t of ['--glass-bg', '--glass-bg-strong', '--glass-bg-subtle', '--glass-border', '--glass-highlight', '--glass-shadow', '--glass-blur', '--ambient-a', '--ambient-b', '--ambient-c']) token(b, t);
      const canvas = parseColor(token(b, '--bg-canvas'));
      // Worst case behind a card: the plain canvas, or the canvas under the strongest background blob.
      const backdrops = [canvas, ...['--ambient-a', '--ambient-b', '--ambient-c'].map((t) => over(parseColor(token(b, t)), canvas))];
      for (const glass of ['--glass-bg', '--glass-bg-strong', '--glass-bg-subtle']) {
        for (const backdrop of backdrops) {
          const surface = over(parseColor(token(b, glass)), backdrop);
          for (const text of ['--text-primary', '--text-secondary', '--text-muted', '--primary-link']) {
            const ratio = contrast(parseColor(token(b, text)), surface);
            assert.ok(ratio >= 4.5, `${name}: ${text} on ${glass} is ${ratio.toFixed(2)}:1`);
          }
        }
        // Wells (chips, inner boxes, hovered rows) are translucent tints drawn on top of a glass card.
        for (const well of ['--bg-elevated', '--bg-hover']) for (const backdrop of backdrops) {
          assert.match(token(b, well), /^rgba\(/, `${well} is a translucent tint`);
          const surface = over(parseColor(token(b, well)), over(parseColor(token(b, '--glass-bg')), backdrop));
          for (const text of ['--text-primary', '--text-secondary', '--text-muted', '--primary-link']) {
            const ratio = contrast(parseColor(token(b, text)), surface);
            assert.ok(ratio >= 4.5, `${name}: ${text} on a ${well} well is ${ratio.toFixed(2)}:1`);
          }
        }
      }
    });
  }

  it('cards are frosted glass, with fallbacks for old browsers and user preferences', () => {
    assert.match(css, /\.surface-card\s*\{[^}]*background-color:\s*var\(--glass-bg\)[^}]*backdrop-filter:\s*blur\(var\(--glass-blur\)\)/s);
    assert.match(css, /\.glass-strong\s*\{[^}]*backdrop-filter/s);
    const subtle = css.match(/\.glass-subtle\s*\{([^}]*)\}/s);
    assert.ok(subtle && !/backdrop-filter/.test(subtle[1]), 'small chips are translucent without blur (cheap to draw)');
    assert.match(css, /@supports not \(\(backdrop-filter: blur\(1px\)\) or \(-webkit-backdrop-filter: blur\(1px\)\)\)\s*\{[^}]*var\(--bg-surface\)/s);
    assert.match(css, /@media \(prefers-reduced-transparency: reduce\)\s*\{[\s\S]*?backdrop-filter:\s*none/);
    const motion = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    for (const cls of ['.ambient-layer', '.parallax-slow', '.reveal']) assert.ok(motion.includes(cls), `${cls} stops moving with "reduce motion"`);
  });

  it('only transform and opacity are animated by the new effects', () => {
    const rules = [...css.matchAll(/\.(ambient-layer|parallax-[a-z]+|reveal|tilt-card)[^{]*\{([^}]*)\}/g)].map((m) => m[2]).join('\n');
    const transitions = [...rules.matchAll(/transition:\s*([^;]+);/g)].map((m) => m[1]);
    assert.ok(transitions.length > 0);
    for (const t of transitions) assert.doesNotMatch(t, /\b(all|width|height|top|left|filter|box-shadow)\b/, `transition "${t}"`);
  });

  it('overlays that cover other content stay nearly solid, and the header firms up on scroll', () => {
    assert.match(css, /\.header-glass::after\s*\{[^}]*opacity:\s*clamp\(0, calc\(var\(--scroll-y, 0\) \/ \d+\), 1\)/s);
    assert.match(read('src/components/Header.jsx'), /header-glass/);
    const chat = read('src/components/GeminiChatView.jsx');
    assert.match(chat, /<aside className="[^"]*glass-strong/, 'chat sidebar (slides over the chat on phones)');
    assert.match(chat, /absolute bottom-10 left-0 z-30[^"]*glass-strong/, 'tools menu');
    assert.match(css, /@media \(prefers-reduced-transparency: reduce\)\s*\{[\s\S]*?--bg-elevated:\s*#/);
  });

  it('the background layer is decoration only, and code keeps a solid background', () => {
    const bg = read('src/components/AmbientBackground.jsx');
    assert.match(bg, /aria-hidden="true"/);
    assert.match(css, /\.ambient\s*\{[^}]*pointer-events:\s*none/s);
    assert.match(read('src/App.jsx'), /<AmbientBackground/);
    assert.match(read('src/components/ProblemSolverWorkspace.jsx'), /aria-label="Code editor"[\s\S]{0,400}bg-\[var\(--code-bg\)\]/);
  });
});
