import js from '@eslint/js';
import globals from 'globals';
import prettierConfig from 'eslint-config-prettier';
import { readFileSync } from 'node:fs';
import { siteFiles } from './scripts/assemble.mjs';

// index.html's own scripts, with everything else blanked so line numbers stay true.
const inlineScripts = (html) => {
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  html = html.replace(/<!--[\s\S]*?-->/g, blank); // a comment may name a <script>
  let out = '';
  let at = 0;
  for (const m of html.matchAll(/(<script(?![^>]*\bsrc=)[^>]*>)([\s\S]*?)<\/script>/g)) {
    const start = m.index + m[1].length;
    out += blank(html.slice(at, start)) + m[2];
    at = start + m[2].length;
  }
  return out + blank(html.slice(at));
};
const page = {
  processors: {
    inline: { preprocess: (text) => [inlineScripts(text)], postprocess: (found) => found.flat() },
  },
};

// The app is classic scripts that share one page: a function declared in one file is a global in the
// next. Collect those names, so a call to something no shipped script declares is an error (that is
// how a renamed or removed function shows up before a tap on a phone does).
const scripts = siteFiles().filter((f) => f.endsWith('.js') && f !== 'sw.js');
const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const DECLARED =
  /^(?:async\s+)?(?:function\*?|var|let|const|class)\s+([A-Za-z_$][\w$]*)|\b(?:window|root)\.([A-Za-z_$][\w$]*)\s*=(?!=)/gm;
const names = [...scripts.map(read), inlineScripts(read('index.html'))].flatMap((src) =>
  [...src.matchAll(DECLARED)].map((m) => m[1] || m[2])
);
const shared = Object.fromEntries(names.map((n) => [n, 'writable']));

// Rules that find mistakes. Style is not the point here: these files are edited by hand on purpose.
const mistakes = {
  ...js.configs.recommended.rules,
  'no-unused-vars': [
    'error',
    { vars: 'local', args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_' },
  ],
  'no-redeclare': ['error', { builtinGlobals: false }],
  'no-empty': ['error', { allowEmptyCatch: true }],
  // Deliberate in text parsers: control characters, odd spaces and spare backslashes in patterns.
  'no-control-regex': 'off',
  'no-irregular-whitespace': 'off',
  'no-misleading-character-class': 'off',
  'no-useless-escape': 'off',
};

export default [
  {
    ignores: [
      'dist/',
      'node_modules/',
      'vendor/',
      'recognitionEngine.mjs' /* vendored: edited upstream */,
    ],
  },
  {
    files: [...scripts, 'index.html'],
    languageOptions: {
      sourceType: 'script',
      ecmaVersion: 2022,
      globals: {
        ...globals.browser,
        ...shared,
        module: 'writable',
        Vex: 'readonly' /* cdnLibs.js */,
      },
    },
    rules: mistakes,
  },
  { files: ['index.html'], plugins: { page }, processor: 'page/inline' },
  {
    files: ['sw.js'],
    languageOptions: { sourceType: 'script', globals: globals.serviceworker },
    rules: mistakes,
  },
  {
    files: ['tests/**/*.mjs', 'scripts/**/*.mjs', '.claude/**/*.mjs', 'eslint.config.js'],
    languageOptions: {
      sourceType: 'module',
      globals: {
        ...globals.node,
        ...globals.browser,
        AudioPlayback: 'readonly' /* code run in the page */,
      },
    },
    rules: mistakes,
  },
  prettierConfig,
];
