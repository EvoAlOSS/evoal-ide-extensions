/**
 * The tags and digests of an image in its registry, read without a login, as ghcr.io allows it for a
 *   public image. It uses the HTTP API of the registries (OCI distribution) and its token flow.
 */

/** How long a request to a registry may take, in milliseconds. */
const REQUEST_TIMEOUT = 10_000;

/** A release of EvoAl as a tag, e.g. `2027.4.0`. */
const RELEASE_TAG = /^(\d+)\.(\d+)\.(\d+)$/;

/** The media types of the manifests whose digest a tag names, an index for an image of several platforms first. */
const MANIFEST_TYPES = [
    'application/vnd.oci.image.index.v1+json',
    'application/vnd.docker.distribution.manifest.list.v2+json',
    'application/vnd.oci.image.manifest.v1+json',
    'application/vnd.docker.distribution.manifest.v2+json'
].join(', ');

/** The tags that move to a newer image, the newest release and the newest nightly build. */
export const MOVING_TAGS: readonly string[] = ['latest', 'nightly'];

/** The `fetch` of the system, which the tests replace. */
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Where the image is: the host of its registry and its repository there.
 */
interface ImageLocation {
    readonly host: string;
    readonly repository: string;
}

/**
 * @param image The image without tag, e.g. `ghcr.io/evoaloss/evoal` or `ubuntu`.
 * @returns The host of the registry and the repository, Docker Hub for an image without a host, as
 *   Docker reads the name.
 */
export function locationOf(image: string): ImageLocation {
    const [first, ...rest] = image.split('/');
    const hasHost = rest.length > 0 && (first.includes('.') || first.includes(':') || first === 'localhost');
    if(hasHost) {
        return { host: first, repository: rest.join('/') };
    }

    const repository = rest.length === 0 ? `library/${image}` : image;
    return { host: 'registry-1.docker.io', repository };
}

/**
 * @returns The tags that a user chooses from: `latest`, `nightly` and the releases, the newest first.
 *   Other tags, e.g. of single builds, are left out.
 */
export function offeredTagsOf(tags: readonly string[]): string[] {
    const moving = MOVING_TAGS.filter(tag => tags.includes(tag));
    const releases = tags.filter(tag => RELEASE_TAG.test(tag)).sort(compareReleasesNewestFirst);

    return [...moving, ...releases];
}

/**
 * @returns Whether the tag names a release, which never moves to another image.
 */
export function isReleaseTag(tag: string): boolean {
    return RELEASE_TAG.test(tag);
}

/**
 * @returns The version of a release as numbers, `undefined` for another text.
 */
export function releaseOf(version: string): readonly number[] | undefined {
    const match = RELEASE_TAG.exec(version);
    return match === null ? undefined : match.slice(1).map(Number);
}

function compareReleasesNewestFirst(first: string, second: string): number {
    const firstParts = releaseOf(first) ?? [];
    const secondParts = releaseOf(second) ?? [];
    for(let i = 0; i < 3; i++) {
        const difference = (secondParts[i] ?? 0) - (firstParts[i] ?? 0);
        if(difference !== 0) {
            return difference;
        }
    }

    return 0;
}

/**
 * @returns The tags of the image in its registry.
 * @throws Error If the registry cannot be reached or refuses the request, with the reason.
 */
export async function tagsOf(image: string, fetcher: Fetch = fetch): Promise<string[]> {
    const { host, repository } = locationOf(image);
    const response = await authorisedFetch(`https://${host}/v2/${repository}/tags/list`, {}, fetcher);
    const body: unknown = await response.json();
    const tags = typeof body === 'object' && body !== null && 'tags' in body ? body.tags : undefined;

    return Array.isArray(tags) ? tags.filter(tag => typeof tag === 'string') : [];
}

/**
 * @returns The digest of the manifest that the tag names in the registry, for an image of several
 *   platforms the digest of its index, as `docker image inspect` gives it in `RepoDigests`.
 * @throws Error If the registry cannot be reached or refuses the request, with the reason.
 */
export async function remoteDigestOf(image: string, tag: string, fetcher: Fetch = fetch): Promise<string> {
    const { host, repository } = locationOf(image);
    const url = `https://${host}/v2/${repository}/manifests/${tag}`;
    const response = await authorisedFetch(url, { method: 'HEAD', headers: { Accept: MANIFEST_TYPES } }, fetcher);
    const digest = response.headers.get('docker-content-digest');
    if(digest === null) {
        throw new Error(`The registry ${host} gives no digest for ${image}:${tag}.`);
    }

    return digest;
}

/**
 * Sends a request, and again with an anonymous token if the registry asks for one.
 *
 * @throws Error If the registry cannot be reached or does not answer the request with success.
 */
async function authorisedFetch(url: string, init: RequestInit, fetcher: Fetch): Promise<Response> {
    const firstSignal = AbortSignal.timeout(REQUEST_TIMEOUT);
    const first = await fetcher(url, { ...init, signal: firstSignal });
    if(first.status !== 401) {
        return checked(first, url);
    }

    const challenge = first.headers.get('www-authenticate') ?? '';
    const token = await tokenOf(challenge, fetcher);
    const headers = { ...init.headers as Record<string, string>, Authorization: `Bearer ${token}` };
    const secondSignal = AbortSignal.timeout(REQUEST_TIMEOUT);
    const second = await fetcher(url, { ...init, headers, signal: secondSignal });

    return checked(second, url);
}

/**
 * @param challenge The header `WWW-Authenticate` of the registry, e.g.
 *   `Bearer realm="https://ghcr.io/token",service="ghcr.io",scope="repository:evoaloss/evoal:pull"`.
 * @returns An anonymous token of the realm.
 * @throws Error If the registry asks for another kind of login or gives no token.
 */
async function tokenOf(challenge: string, fetcher: Fetch): Promise<string> {
    if(!challenge.startsWith('Bearer ')) {
        throw new Error(`The registry asks for a login (${challenge || 'no challenge'}).`);
    }

    const parameters = new Map<string, string>();
    for(const match of challenge.matchAll(/(\w+)="([^"]*)"/g)) {
        parameters.set(match[1], match[2]);
    }

    const realm = parameters.get('realm');
    if(realm === undefined) {
        throw new Error(`The registry names no realm for its token (${challenge}).`);
    }

    const query = new URLSearchParams();
    for(const name of ['service', 'scope']) {
        const value = parameters.get(name);
        if(value !== undefined) {
            query.set(name, value);
        }
    }

    const tokenUrl = `${realm}?${query.toString()}`;
    const signal = AbortSignal.timeout(REQUEST_TIMEOUT);
    const answer = await fetcher(tokenUrl, { signal });
    const response = checked(answer, tokenUrl);
    const body: unknown = await response.json();
    const token = tokenOfBody(body);
    if(token === undefined) {
        throw new Error(`The registry gives no token at ${realm}.`);
    }

    return token;
}

/**
 * @returns The token of the answer of a realm, which names it `token` or, as OAuth does, `access_token`.
 */
function tokenOfBody(body: unknown): string | undefined {
    if(typeof body !== 'object' || body === null) {
        return undefined;
    }

    const token = 'token' in body ? body.token : 'access_token' in body ? body.access_token : undefined;
    return typeof token === 'string' ? token : undefined;
}

/**
 * @returns The response, if it is a success.
 * @throws Error With the status, otherwise.
 */
function checked(response: Response, url: string): Response {
    if(!response.ok) {
        throw new Error(`The registry answers ${url} with ${response.status} ${response.statusText}.`);
    }

    return response;
}
