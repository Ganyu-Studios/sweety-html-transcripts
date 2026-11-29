import { defineConfig, globalIgnores } from 'eslint/config';
import typescriptEslint from '@typescript-eslint/eslint-plugin';
import globals from 'globals';
import tsParser from '@typescript-eslint/parser';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import js from '@eslint/js';
import { FlatCompat } from '@eslint/eslintrc';
import jsdoc from 'eslint-plugin-jsdoc';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const compat = new FlatCompat({
  baseDirectory: __dirname,
  recommendedConfig: js.configs.recommended,
  allConfig: js.configs.all,
});

export default defineConfig([
  globalIgnores(['**/dist']),
  {
    files: ['**/*.{ts,tsx}'],

    extends: compat.extends('eslint:recommended', 'plugin:@typescript-eslint/recommended'),

    plugins: {
      '@typescript-eslint': typescriptEslint,
    },

    languageOptions: {
      globals: {
        ...globals.browser,
      },

      parser: tsParser,
      ecmaVersion: 5,
      sourceType: 'script',

      parserOptions: {
        project: './tsconfig.eslint.json',
      },
    },

    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-empty-object-type': 'off',
    },
  },
  {
    // Every declaration in the library is documented in a JSDoc block, with types.
    files: ['src/**/*.{ts,tsx}'],
    extends: [jsdoc.configs['flat/recommended-error']],
    settings: { jsdoc: { mode: 'typescript' } },
    rules: {
      'jsdoc/multiline-blocks': ['error', { noSingleLineBlocks: true }],
      // A blank line between the description and the tags, none between tags.
      'jsdoc/tag-lines': ['error', 'never', { startLines: 1 }],
      'jsdoc/require-jsdoc': [
        'error',
        {
          publicOnly: false,
          require: {
            FunctionDeclaration: true,
            MethodDefinition: true,
            ClassDeclaration: true,
            ArrowFunctionExpression: false,
            FunctionExpression: false,
          },
          // Declarations, not callbacks or the members of inline object types.
          contexts: [
            'TSInterfaceDeclaration',
            'TSTypeAliasDeclaration',
            'TSEnumDeclaration',
            'TSEnumMember',
            'TSInterfaceBody > TSPropertySignature',
            'TSInterfaceBody > TSMethodSignature',
            'TSTypeAliasDeclaration > TSTypeLiteral > TSPropertySignature',
            'PropertyDefinition',
            'Program > VariableDeclaration',
            'ExportNamedDeclaration > VariableDeclaration',
          ],
        },
      ],
      // Props and options are local interfaces whose properties are documented there, so a
      // destructured parameter only needs its root @param.
      'jsdoc/require-param': ['error', { checkDestructured: false }],
      'jsdoc/check-param-names': ['error', { checkDestructured: false }],
      'jsdoc/require-description': 'error',
      'jsdoc/no-restricted-syntax': [
        'error',
        {
          contexts: [
            {
              // Child selectors do not work here, so this covers every documented property.
              context: 'TSPropertySignature',
              comment: 'JsdocBlock:not(:has(JsdocTag[tag="type"]))',
              message: 'Properties need a @type tag.',
            },
            {
              context: 'PropertyDefinition',
              comment: 'JsdocBlock:not(:has(JsdocTag[tag="type"]))',
              message: 'Class properties need a @type tag.',
            },
          ],
        },
      ],
      // TypeScript already checks that the names exist.
      'jsdoc/no-undefined-types': 'off',
    },
  },
]);
