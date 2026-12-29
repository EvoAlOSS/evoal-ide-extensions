import { builtinModules } from 'node:module';

import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

/**
 * @param name The name of a package or a script that runs in the browser.
 * @param files The patterns of its sources.
 * @returns The configuration that forbids the sources to import Node or VS Code, as in
 *   `src/languages-ts/eslint.config.js` of evoal-core.
 */
function browserOnly(name, files) {
    const message = `${name} runs in the browser: it imports neither Node nor VS Code.`;
    return {
        files,
        rules: {
            'no-restricted-imports': ['error', {
                paths: ['vscode', ...builtinModules].map(module => ({ name: module, message })),
                patterns: [{ group: ['node:*', 'vscode/*'], message }]
            }]
        }
    };
}

/**
 * @param name The name of a module of an extension that reads files only through VS Code.
 * @param files The patterns of its sources.
 * @returns The configuration that forbids the sources to import Node, but not VS Code.
 */
function withoutNode(name, files) {
    const message = `${name} read files only through VS Code: they do not import Node.`;
    return {
        files,
        rules: {
            'no-restricted-imports': ['error', {
                paths: builtinModules.map(module => ({ name: module, message })),
                patterns: [{ group: ['node:*'], message }]
            }]
        }
    };
}

/**
 * @param name The name of a package that runs in Node, outside the editor.
 * @param folder The folder of the package.
 * @returns The configuration that forbids the sources of the package to import VS Code, so that its
 *   tests run without it.
 */
function nodeOnly(name, folder) {
    const message = `${name} runs in Node outside the editor: it does not import VS Code.`;
    return {
        files: [`${folder}/src/**/*.ts`],
        rules: {
            'no-restricted-imports': ['error', {
                paths: [{ name: 'vscode', message }],
                patterns: [{ group: ['vscode/*'], message }]
            }]
        }
    };
}

export default defineConfig(
    {
        // the files that the build writes
        ignores: ['**/out/', '**/syntaxes/']
    },
    js.configs.recommended,
    tseslint.configs.recommended,
    {
        // a promise that nobody awaits starts with void, also a Thenable of VS Code
        files: ['**/*.ts'],
        languageOptions: {
            parserOptions: {
                projectService: true,
                tsconfigRootDir: import.meta.dirname
            }
        },
        rules: {
            '@typescript-eslint/no-floating-promises': ['error', { checkThenables: true }]
        }
    },
    browserOnly('@evoal/run-views', ['packages/run-views/src/**/*.ts']),
    // the script of the webview below has the stricter rule of the browser
    withoutNode('The views of the runs', ['extensions/workbench/src/views/**/*.ts']),
    browserOnly('The script of the webview of a run', ['extensions/workbench/src/views/webview/**/*.ts']),
    nodeOnly('@evoal/installation', 'packages/installation')
);
