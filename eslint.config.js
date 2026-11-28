import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

const restrictTauriCoreOnly = [
  'error',
  {
    paths: [
      {
        name: '@tauri-apps/api/core',
        message: 'Chỉ được import @tauri-apps/api/core trong src/shared/api/client.ts.',
      },
    ],
  },
];

export default defineConfig(
  { ignores: ['dist', 'dist-web', '.wrangler', 'src-tauri', 'node_modules'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@tauri-apps/api/core',
              message: 'Chỉ được import @tauri-apps/api/core trong src/shared/api/client.ts.',
            },
          ],
          patterns: [
            {
              group: ['@tauri-apps/api/*', '@tauri-apps/plugin-*'],
              message: 'Chỉ được import @tauri-apps/* trong các Tauri adapter được phép.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: { projectService: true },
    },
    rules: {
      '@typescript-eslint/no-deprecated': 'error',
    },
  },
  {
    files: ['web-worker/**/*.ts'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.serviceworker,
    },
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
  {
    extends: [js.configs.recommended],
    files: ['web-worker/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: globals.node,
    },
  },
  {
    extends: [js.configs.recommended],
    files: ['src/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: globals.browser,
    },
  },
  {
    files: [
      'src/features/exam/hooks/useExamIO.ts',
      'src/features/exam-taking/hooks/useFullscreen.ts',
      'src/features/ai-guide/components/PromptCard.tsx',
      'src/pages/AiGuidePage.tsx',
    ],
    rules: {
      'no-restricted-imports': restrictTauriCoreOnly,
    },
  },
  {
    files: ['src/shared/api/client.ts'],
    rules: {
      'no-restricted-imports': 'off',
    },
  },
);
