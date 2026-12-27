import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
    {
        // the files that the build writes, and the dashboard, which W8 replaces
        ignores: ['out/', 'src/visualisation/', 'src/model/']
    },
    js.configs.recommended,
    tseslint.configs.recommended,
    {
        // a promise that nobody awaits starts with void, also a Thenable of VS Code
        files: ['**/*.ts'],
        languageOptions: {
            parserOptions: {
                project: './tsconfig.json'
            }
        },
        rules: {
            '@typescript-eslint/no-floating-promises': ['error', { checkThenables: true }]
        }
    }
);
