import { describe, expect, test } from 'vitest';

import { locationOf, offeredTagsOf, remoteDigestOf, tagsOf, type Fetch } from '../src/registry.ts';

/** The challenge of ghcr.io for an image without a token. */
const CHALLENGE = 'Bearer realm="https://ghcr.io/token",service="ghcr.io",scope="repository:evoaloss/evoal:pull"';

/**
 * A registry that asks for an anonymous token, as ghcr.io does, and records the requests.
 */
function registry(answers: Record<string, () => Response>): { fetcher: Fetch, requests: string[] } {
    const requests: string[] = [];
    const fetcher: Fetch = (url, init) => {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        requests.push(`${init?.method ?? 'GET'} ${url} ${headers.Authorization ?? ''}`.trim());
        if(url.startsWith('https://ghcr.io/token')) {
            return Promise.resolve(Response.json({ token: 'anonymous' }));
        }

        if(headers.Authorization !== 'Bearer anonymous') {
            return Promise.resolve(new Response(null, { status: 401, headers: { 'WWW-Authenticate': CHALLENGE } }));
        }

        const answer = answers[url];
        return Promise.resolve(answer === undefined ? new Response(null, { status: 404 }) : answer());
    };

    return { fetcher, requests };
}

describe('given the name of an image', () => {
    test('an image with a host names its registry', () => {
        expect(locationOf('ghcr.io/evoaloss/evoal')).toEqual({ host: 'ghcr.io', repository: 'evoaloss/evoal' });
        expect(locationOf('localhost:5000/evoal')).toEqual({ host: 'localhost:5000', repository: 'evoal' });
    });

    test('an image without a host is on Docker Hub, as Docker reads it', () => {
        expect(locationOf('evoal')).toEqual({ host: 'registry-1.docker.io', repository: 'library/evoal' });
        expect(locationOf('evoal/evoal')).toEqual({ host: 'registry-1.docker.io', repository: 'evoal/evoal' });
    });
});

describe('given the tags of the image', () => {
    test('latest, nightly and the releases are offered, the newest release first', () => {
        const tags = ['2025.4.0', 'nightly', '2026.4.0', 'latest', '2025.10.0', 'nightly-84f2860', '2026.4.0-arm64'];

        expect(offeredTagsOf(tags)).toEqual(['latest', 'nightly', '2026.4.0', '2025.10.0', '2025.4.0']);
    });

    test('the registry gives them with an anonymous token', async () => {
        const { fetcher, requests } = registry({
            'https://ghcr.io/v2/evoaloss/evoal/tags/list': () => Response.json({ tags: ['nightly', '2026.4.0'] })
        });

        const tags = await tagsOf('ghcr.io/evoaloss/evoal', fetcher);

        expect(tags).toEqual(['nightly', '2026.4.0']);
        expect(requests).toEqual([
            'GET https://ghcr.io/v2/evoaloss/evoal/tags/list',
            'GET https://ghcr.io/token?service=ghcr.io&scope=repository%3Aevoaloss%2Fevoal%3Apull',
            'GET https://ghcr.io/v2/evoaloss/evoal/tags/list Bearer anonymous'
        ]);
    });

    test('a registry that refuses the request is an error with its answer', async () => {
        const { fetcher } = registry({});

        await expect(tagsOf('ghcr.io/evoaloss/missing', fetcher)).rejects
            .toThrow('The registry answers https://ghcr.io/v2/evoaloss/missing/tags/list with 404');
    });

    test('a registry that asks for a login is an error', async () => {
        const fetcher: Fetch = () => Promise.resolve(new Response(null, {
            status: 401, headers: { 'WWW-Authenticate': 'Basic realm="registry"' }
        }));

        await expect(tagsOf('registry.example.org/evoal', fetcher)).rejects
            .toThrow('The registry asks for a login (Basic realm="registry").');
    });
});

describe('given a tag of the image', () => {
    test('its digest is the one that the registry gives for its manifest', async () => {
        const digest = 'sha256:9f7a5065bbdc9c0e2c8484cbb2ed20072caae3c2c0e59e4a5ddb13629fccd884';
        const { fetcher, requests } = registry({
            'https://ghcr.io/v2/evoaloss/evoal/manifests/nightly':
                () => new Response(null, { status: 200, headers: { 'Docker-Content-Digest': digest } })
        });

        const remote = await remoteDigestOf('ghcr.io/evoaloss/evoal', 'nightly', fetcher);

        expect(remote).toBe(digest);
        expect(requests[2]).toBe('HEAD https://ghcr.io/v2/evoaloss/evoal/manifests/nightly Bearer anonymous');
    });
});
