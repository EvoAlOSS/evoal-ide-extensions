/**
 * The installations of EvoAl that the extensions edit and run with. It runs in Node and imports no
 *   VS Code, so that its tests run without it.
 */
export * from './command-runner.js';
export * from './docker-installation.js';
export * from './docker-mounts.js';
export * from './installation.js';
export * from './local-installation.js';
export * from './registry.js';
