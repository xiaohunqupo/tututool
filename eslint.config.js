import js from '@eslint/js'
import globals from 'globals'
import pluginVue from 'eslint-plugin-vue'
import tseslint from '@typescript-eslint/eslint-plugin'
import tsparser from '@typescript-eslint/parser'
import vueParser from 'vue-eslint-parser'
import prettier from 'eslint-config-prettier'

export default [
  {
    ignores: [
      'dist/**',
      'dist-lib/**',
      'node_modules/**',
      'scripts/**',
      'e2e/fixtures/**',
      'playwright-report/**',
      'test-results/**',
      'public/**',
      'src/auto-imports.d.ts',
      'src/components.d.ts',
    ],
  },
  js.configs.recommended,
  ...pluginVue.configs['flat/recommended'],
  prettier,
  {
    files: ['**/*.{ts,vue}'],
    languageOptions: {
      parser: vueParser,
      parserOptions: {
        parser: tsparser,
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
      globals: {
        ...globals.browser,
      },
    },
    plugins: {
      '@typescript-eslint': tseslint,
    },
    rules: {
      'vue/multi-word-component-names': 'off',
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      // TypeScript already checks identifiers; DOM types like CanvasImageSource
      // are not runtime globals and trip no-undef.
      'no-undef': 'off',
    },
  },
  {
    files: ['*.config.{js,ts}', 'vite*.config.ts'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
]
