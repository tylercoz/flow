import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import { defineConfig, globalIgnores } from 'eslint/config'
import tseslint from 'typescript-eslint'
export default defineConfig([
  globalIgnores(['dist', 'e2e-results', 'e2e-report']),
  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  {
    // Playwright fixtures hand over their value with a callback named `use`, which the hooks rule mistakes for React's.
    files: ['e2e/**'],
    rules: { 'react-hooks/rules-of-hooks': 'off' },
  },
  {
    // Keeps the domain, language and layout code free of the view layer.
    files: ['src/domain/**', 'src/language/**', 'src/layout/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { regex: '^(react|react/.*|react-dom|react-dom/.*|@xyflow/react|monaco-editor|monaco-editor/.*)$', message: 'Domain, language and layout code must not depend on the view layer.' },
          ],
        },
      ],
    },
  },
  {
    // Node scripts run outside the browser.
    files: ['scripts/**'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly' } },
  },
])
