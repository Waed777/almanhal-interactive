// LOCAL VERIFICATION BUILD (this sandbox cannot install Vite). Bundles the same
// sources with esbuild and compiles the same styles.css with Tailwind v4.
// Usage: node scripts/local/build.mjs <outDir> <supabaseUrl> <publishableKey>
import { readFileSync, writeFileSync, mkdirSync, cpSync, readdirSync, statSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';

const MODS = '/opt/npm-tools/node_modules';
const require = createRequire(join(MODS, 'noop.js'));
const esbuild = require('esbuild');
const { compile } = require('tailwindcss');

const root = resolve(dirname(new URL(import.meta.url).pathname), '../..');
const [outDir = '.local/dist', url = '', key = ''] = process.argv.slice(2);
const out = resolve(root, outDir);
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'assets'), { recursive: true });

// ---- CSS: Tailwind v4 compile with candidates scanned from the sources
function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const sources = walk(join(root, 'src')).filter((p) => /\.(tsx?|css)$/.test(p));
const candidates = new Set();
for (const f of [...sources, join(root, 'index.html')]) {
  for (const m of readFileSync(f, 'utf8').matchAll(/[^\s"'`{}()<>;,]+/g)) candidates.add(m[0]);
}
const css = readFileSync(join(root, 'src/styles.css'), 'utf8');
const compiler = await compile(css, {
  base: join(root, 'src'),
  async loadStylesheet(id, base) {
    if (id === 'tailwindcss') {
      const p = join(MODS, 'tailwindcss/index.css');
      return { path: p, base: dirname(p), content: readFileSync(p, 'utf8') };
    }
    const p = resolve(base, id);
    return { path: p, base: dirname(p), content: readFileSync(p, 'utf8') };
  },
});
const builtCss = compiler.build([...candidates]);
const minCss = (await esbuild.transform(builtCss, { loader: 'css', minify: true })).code;
writeFileSync(join(out, 'assets/app.css'), minCss);

// ---- JS
await esbuild.build({
  entryPoints: [join(root, 'src/main.tsx')],
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2020',
  jsx: 'automatic',
  outfile: join(out, 'assets/app.js'),
  nodePaths: [MODS],
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(url),
    'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(key),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': 'undefined',
    'process.env.NODE_ENV': '"production"',
  },
  plugins: [{ name: 'css-stub', setup: (b) => b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })) }],
  logLevel: 'warning',
});

// ---- HTML + public files
cpSync(join(root, 'public'), out, { recursive: true });
const html = readFileSync(join(root, 'index.html'), 'utf8').replace(
  '<script type="module" src="/src/main.tsx"></script>',
  '<link rel="stylesheet" href="/assets/app.css" />\n    <script type="module" src="/assets/app.js"></script>',
);
writeFileSync(join(out, 'index.html'), html);
const size = (p) => (statSync(join(out, p)).size / 1024).toFixed(1) + ' KB';
console.log(`built ${out}: app.js ${size('assets/app.js')}, app.css ${size('assets/app.css')}`);
