// 코드 검사 규칙. 쓰는 법: cd dev/lint && npm ci && npm run lint
// 오류(error)는 PR의 자동 검사를 멈추고, 경고(warn)는 목록에만 나옵니다.
import globals from 'globals';

const rules = {
  'no-undef': 'error',
  'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
  'no-dupe-keys': 'error',
  'no-dupe-args': 'error',
  'no-dupe-else-if': 'error',
  'no-duplicate-case': 'error',
  'no-duplicate-imports': 'error',
  'no-unreachable': 'error',
  'no-self-compare': 'error',
  'no-self-assign': 'error',
  'no-fallthrough': 'error',
  'no-const-assign': 'error',
  'no-func-assign': 'error',
  'no-redeclare': 'error',
  'no-unsafe-finally': 'error',
  'use-isnan': 'error',
  'valid-typeof': 'error',
  'no-eval': 'error',
  'no-implied-eval': 'error',
  'no-new-func': 'error',
  'no-script-url': 'error',
  eqeqeq: ['error', 'always', { null: 'ignore' }],
  'prefer-const': ['error', { destructuring: 'all' }],
  'max-lines-per-function': ['warn', { max: 120, skipComments: true, skipBlankLines: true }],
};

export default [
  { ignores: ['**/node_modules/**', '**/.wrangler/**', 'public/**', 'dev/site/**', 'dev/test/**', 'dev/lite-harness/**', 'plugins/**', 'src/plugins.gen.js'] },
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  // 서버(Cloudflare Worker)
  { files: ['src/**/*.js'], languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.serviceworker, WebSocketPair: 'readonly', WebSocketRequestResponsePair: 'readonly' } }, rules },
  // 도구(Node)
  { files: ['tools/**/*.mjs', 'dev/tools/**/*.mjs', 'dev/lint/**/*.mjs'], languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: globals.node }, rules },
  { files: ['dev/tools/**/*.js'], languageOptions: { ecmaVersion: 2024, sourceType: 'commonjs', globals: globals.node }, rules },
  // 만든 sw.js의 문법만 확인하는 데 new Function을 씁니다(실행하지 않음)
  { files: ['dev/tools/build-site.js'], rules: { 'no-new-func': 'off' } },
  // 서비스 워커 원본(사이트를 만들 때 자리를 채움)
  { files: ['dev/src/sw.js'], languageOptions: { ecmaVersion: 2024, sourceType: 'script', globals: globals.serviceworker }, rules },
  // 화면(모듈). 없는 이름을 가져오는 것은 묶을 때(dev/tools/bundle.js) 걸립니다
  { files: ['dev/src/screen/**/*.js'], languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.browser, google: 'readonly' } }, rules },
];
