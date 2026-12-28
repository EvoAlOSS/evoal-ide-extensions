import { createServer } from 'node:net';

/**
 * @returns A port of the loopback that no process uses now, which the system chose. Another process may
 *   take it before the run listens on it, which the run then reports.
 */
export function freePort(): Promise<number> {
    return new Promise((resolve, reject) => {
        const server = createServer();
        server.on('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const address = server.address();
            const port = typeof address === 'object' && address !== null ? address.port : undefined;
            server.close(() => port === undefined ? reject(new Error('The system chose no port.')) : resolve(port));
        });
    });
}
