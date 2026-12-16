// Phase 6 cleanup regression tests.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The old hosted vector database is gone for good: Postgres + pgvector is the only store.
// The name is built from two halves so this file does not match its own search.
const OLD_VECTOR_DB = 'pine' + 'cone';

describe('Fix 6.1: the old external vector database is fully removed', () => {
  it('pgvector is the only vector store, and any other backend is refused at start-up', async () => {
    const { loadConfig } = await import('../../config/index.js');
    assert.throws(() => loadConfig({ VECTOR_STORE_BACKEND: OLD_VECTOR_DB }), /pgvector/);
    assert.equal(loadConfig({}).vectorStoreBackend, 'pgvector');
    assert.equal(Object.keys(loadConfig({})).some((k) => k.toLowerCase().includes(OLD_VECTOR_DB)), false);
  });

  it('no file in the repository mentions it (code, config, docs, infra, lockfile)', async () => {
    const { execFileSync } = await import('node:child_process');
    const root = new URL('../../', import.meta.url);
    const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
    const hits = [];
    for (const f of files) {
      if (/\.(png|jpg|jpeg|gif|ico|pdf|woff2?)$/i.test(f)) continue;
      let text;
      try { text = readFileSync(new URL(f, root), 'utf8'); } catch { continue; } // deleted but not yet committed
      if (text.toLowerCase().includes(OLD_VECTOR_DB) || f.toLowerCase().includes(OLD_VECTOR_DB)) hits.push(f);
    }
    assert.deepEqual(hits, []);
  });
});

describe('Fix 6.2: PDFs are read with pdf-parse directly (no @langchain/community)', () => {
  it('the PDF connector does not use @langchain/community', () => {
    const src = readFileSync(new URL('../../ingestion/connectors/pdfConnector.js', import.meta.url), 'utf8');
    assert.doesNotMatch(src, /@langchain\/community/);
  });

  it('docs/dsa.pdf gives exactly the same pages and text as the old LangChain loader', async () => {
    const { createHash } = await import('node:crypto');
    const { fileURLToPath } = await import('node:url');
    const { PdfSourceConnector } = await import('../../ingestion/connectors/pdfConnector.js');
    const uri = fileURLToPath(new URL('../../docs/dsa.pdf', import.meta.url));
    const [doc] = await new PdfSourceConnector({ uri, name: 'dsa.pdf' }).fetchDocuments();
    // Recorded from the previous PDFLoader-based connector on the same file.
    assert.equal(doc.pages.length, 112);
    assert.equal(doc.pages.reduce((n, p) => n + p.text.length, 0), 145970);
    assert.equal(doc.pages[0].pageNumber, 1);
    assert.equal(createHash('sha256').update(doc.pages[0].text).digest('hex').slice(0, 16), '1c16e1f81013580d');
    assert.equal(doc.metadata.totalPages, 112);
  });

  it('unused packages are no longer dependencies', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    for (const name of [`@langchain/${OLD_VECTOR_DB}`, `@${OLD_VECTOR_DB}-database/${OLD_VECTOR_DB}`, '@langchain/textsplitters', '@langchain/community']) {
      assert.equal(pkg.dependencies[name], undefined, `${name} removed`);
    }
  });
});

// A fake window: records listeners and lets the test run animation frames by hand.
function fakeWindow({ reducedMotion = false } = {}) {
  const listeners = new Map();
  const frames = [];
  const props = {};
  return {
    innerWidth: 1000,
    innerHeight: 500,
    listeners,
    props,
    frames,
    matchMedia: (q) => ({ matches: reducedMotion && q.includes('reduce') }),
    addEventListener: (type, fn) => listeners.set(type, (listeners.get(type) || 0) + 1) && (fakeWindow.last = fn),
    removeEventListener: (type) => listeners.set(type, (listeners.get(type) || 1) - 1),
    requestAnimationFrame: (fn) => frames.push(fn),
    cancelAnimationFrame: () => {},
    root: { style: { setProperty: (k, v) => { props[k] = v; props.writes = (props.writes || 0) + 1; } } },
  };
}

describe('Fix 6.3: mouse movement no longer re-renders the holiday scenes', () => {
  it('two scenes share one pointer listener, and many moves cause one update per frame', async () => {
    const { acquirePointerParallax } = await import('../../src/utils/pointerParallax.js');
    const win = fakeWindow();
    const releaseA = acquirePointerParallax({ win, root: win.root });
    const releaseB = acquirePointerParallax({ win, root: win.root });
    assert.equal(win.listeners.get('pointermove'), 1, 'one listener for both scenes');
    for (let i = 0; i < 100; i++) fakeWindow.last({ clientX: 750, clientY: 125 });
    assert.equal(win.frames.length, 1, 'one animation frame requested for 100 moves');
    win.frames.shift()();
    assert.equal(win.props.writes, 2, 'two CSS variables written once');
    assert.equal(win.props['--tilt-x'], '0.500');
    assert.equal(win.props['--tilt-y'], '-0.500');
    releaseA();
    assert.equal(win.listeners.get('pointermove'), 1, 'still listening while one scene is shown');
    releaseB();
    assert.equal(win.listeners.get('pointermove'), 0, 'listener removed when no scene is shown');
  });

  it('respects "reduce motion": no listener at all', async () => {
    const { acquirePointerParallax } = await import('../../src/utils/pointerParallax.js');
    const win = fakeWindow({ reducedMotion: true });
    const release = acquirePointerParallax({ win, root: win.root });
    assert.equal(win.listeners.get('pointermove') || 0, 0);
    release();
  });

  it('the scene component keeps no tilt in React state', () => {
    const src = readFileSync(new URL('../../src/components/Holiday3DScene.jsx', import.meta.url), 'utf8');
    assert.doesNotMatch(src, /setTilt|tilt\.x|tilt\.y/);
    assert.match(src, /var\(--tilt-x/);
  });
});

describe('Fix 6.4: each page is downloaded only when it is opened', () => {
  it('App loads the five pages lazily, behind a loading placeholder', () => {
    const app = readFileSync(new URL('../../src/App.jsx', import.meta.url), 'utf8');
    for (const page of ['GeminiChatView', 'ProblemSolverWorkspace', 'KnowledgeExplorer', 'AuthPage', 'LandingPage']) {
      assert.doesNotMatch(app, new RegExp(`^import ${page} from`, 'm'), `${page} is not in the first download`);
      assert.match(app, new RegExp(`const ${page} = lazy\\(\\(\\) => import\\('./components/${page}'\\)\\)`), `${page} is lazy`);
    }
    assert.match(app, /<Suspense fallback=/);
  });
});

describe('Fix 6.6: layouts and keyboard / screen-reader use', () => {
  it('every form field has an accessible name (aria-label or a <label htmlFor>)', async () => {
    const { readdirSync } = await import('node:fs');
    const dir = new URL('../../src/components/', import.meta.url);
    const missing = [];
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.jsx'))) {
      const src = readFileSync(new URL(f, dir), 'utf8');
      for (const m of src.matchAll(/<(input|textarea|select)\b/g)) {
        // Read the whole JSX tag: skip '>' inside {...} expressions (e.g. onChange={(e) => ...}) and strings.
        let i = m.index + m[0].length;
        for (let depth = 0, quote = null; i < src.length; i++) {
          const c = src[i];
          if (quote) { if (c === quote) quote = null; continue; }
          if (c === '"' || c === "'" || c === '`') quote = c;
          else if (c === '{') depth++;
          else if (c === '}') depth--;
          else if (c === '>' && depth === 0) break;
        }
        const attrs = src.slice(m.index, i);
        const where = `${f}:${src.slice(0, m.index).split('\n').length} <${m[1]}>`;
        const id = (attrs.match(/\bid="([^"]+)"/) || [])[1];
        const labels = (attrs.match(/aria-label=/g) || []).length;
        if (labels > 1) missing.push(`${where} has ${labels} aria-labels`);
        const named = labels === 1 || /aria-labelledby=/.test(attrs) || (id && src.includes(`htmlFor="${id}"`));
        if (!named) missing.push(where);
      }
    }
    assert.deepEqual(missing, [], 'fields without a name');
  });

  it('form fields show a visible focus ring for keyboard users', () => {
    const css = readFileSync(new URL('../../src/index.css', import.meta.url), 'utf8');
    assert.match(css, /input:focus-visible,\s*textarea:focus-visible,\s*select:focus-visible\s*\{[^}]*outline:\s*2px solid/);
  });

  it('the AI fallback text tells the user what happened in plain words', async () => {
    const src = readFileSync(new URL('../../core/multiAgentGraph.js', import.meta.url), 'utf8')
      + readFileSync(new URL('../../prompts/schemas.js', import.meta.url), 'utf8');
    assert.doesNotMatch(src, /structured parse failure/);
  });
});

describe('Fix 6.5: README claims match the code', () => {
  const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');

  it('every `npm run X` in the README is a real script', () => {
    const scripts = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).scripts;
    const used = [...new Set([...readme.matchAll(/npm run ([a-z0-9:-]+)/g)].map((m) => m[1]))];
    assert.ok(used.length > 5);
    for (const s of used) assert.ok(scripts[s], `npm run ${s} exists`);
  });

  it('the AUTH_MODE default in the README is the one the code uses', async () => {
    const { loadConfig } = await import('../../config/index.js');
    const row = readme.split('\n').find((l) => l.startsWith('| `AUTH_MODE`'));
    assert.ok(row.includes(`| \`${loadConfig({}).authMode}\` /`), row);
  });

  it('removed or false claims stay gone', async () => {
    assert.doesNotMatch(readme, /0` circular imports|--test-force-exit \.\.\.` so|dsa_audit_test|reports\//);
    const mcpTools = (await import('../../core/toolRegistry.js')).TOOL_REGISTRY.length; // the one list of tools
    assert.match(readme, new RegExp(`\\*\\*${mcpTools} Zod-validated tools\\*\\*`), `README tool count matches the ${mcpTools} tools in the registry`);
  });
});
