// eslint.config.js
import typescriptEslint from '@typescript-eslint/eslint-plugin';
import tsParser from '@typescript-eslint/parser';

export default [
    {
        files: ['src/**/*.ts'],
        plugins: {
            '@typescript-eslint': typescriptEslint,
        },
        languageOptions: {
            parser:        tsParser,
            parserOptions: {
                project:    './tsconfig.src.json',
                sourceType: 'module',
            },
        },
        rules: {
            '@typescript-eslint/no-unused-vars':    'warn',
            '@typescript-eslint/no-explicit-any':   'warn',
            '@typescript-eslint/no-floating-promises': 'error',
        },
    },
    {
        // Generierte Dateien ignorieren
        ignores: [
            'src/language/generated/**',
            'out/**',
            'dist/**',
        ],
    },
];