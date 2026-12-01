// ESLint flat config for Orbit task management platform v10
// Uses NODE_PATH=client/node_modules to resolve plugins
const react = require('eslint-plugin-react');
const reactHooks = require('eslint-plugin-react-hooks');
const reactRefresh = require('eslint-plugin-react-refresh');

module.exports = [
  // Server JS files (pure Node.js, no React)
  {
    files: ['server/src/**/*.js'],
    languageOptions: {
      sourceType: 'module',
      ecmaVersion: 2022,
      globals: {
        process: 'readonly',
      },
    },
    rules: {
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      'no-unused-vars': 'warn',
    },
  },

  // Client JS/JSX files
  {
    files: ['client/src/**/*.{js,jsx}'],
    languageOptions: {
      sourceType: 'module',
      ecmaVersion: 2022,
      parserOptions: {
        ecmaFeatures: {
          jsx: true,
        },
      },
      globals: {
        process: 'readonly',
      },
    },
    plugins: {
      react,
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      'react/react-version': 'off',
      'react/jsx-uses-vars': 'warn',
      'react/jsx-uses-react': 'warn',
      'react-hooks/exhaustive-deps': 'warn',
      'react-hooks/rules-of-hooks': 'warn',
      'react/jsx-no-duplicate-props': 'warn',
      'react/jsx-props-no-spreading': 'warn',
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      'no-unused-vars': ['warn', { varsIgnorePattern: '^__', argsIgnorePattern: '^__' }],
    },
  },

  // JSON and other config files
  {
    files: ['**/prisma/**', '*.json'],
    languageOptions: {
      sourceType: 'jsonc',
    },
    rules: {
      'no-unused-expressions': 'off',
    },
  },

  // Ignore built files
  {
    ignores: ['dist/', 'build/', 'coverage/', '.vite/', '*.tsbuildinfo'],
    rules: { 'no-unused-expressions': 'off' },
  },

  // Existing ignore patterns respect
  {
    ignores: ['node_modules/', '.git/', '.gitignore'],
    rules: { 'no-rest': 'off' },
  },
];