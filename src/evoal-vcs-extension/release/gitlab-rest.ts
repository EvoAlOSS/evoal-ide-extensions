/**
 * The job `release` in GitLab, through its REST API with the variables of GitLab CI.
 *
 * The merge request needs `RELEASE_TOKEN`, a project access token, because GitLab does not let the token of a job
 *   open one. The release uses the token of the job, so it has the rights of the person who merged.
 */
import type { Pipeline, Release, ReleaseGitLab, VersionCommit, VersionMergeRequest } from './release-job.ts';

/** The branch of the merge request with the next version. Each run writes it again. */
const VERSION_BRANCH = 'next-version';

/** The folder of the extension in the repository. */
const FOLDER = 'src/evoal-vcs-extension';

/** The variables of the job. */
export type Variables = Readonly<Record<string, string | undefined>>;

/** The token of a request: the one of the job, or `RELEASE_TOKEN`. */
type TokenKind = 'job' | 'release';

/**
 * @returns The pipeline that runs the job.
 */
export function pipelineOf(variables: Variables): Pipeline {
    return {
        commit: variable(variables, 'CI_COMMIT_SHA'),
        defaultBranch: variable(variables, 'CI_DEFAULT_BRANCH'),
    };
}

/**
 * @param variables The variables of the job. The tokens are read when a request needs them.
 * @param send Sends a request, `fetch` outside of tests.
 * @returns The project of the job in GitLab.
 */
export function gitLabOf(variables: Variables, send: typeof fetch = fetch): ReleaseGitLab {
    /** The header with the token of a request. */
    function headerOf(token: TokenKind): Readonly<Record<string, string>> {
        return token === 'job'
            ? { 'JOB-TOKEN': variable(variables, 'CI_JOB_TOKEN') }
            : { 'PRIVATE-TOKEN': variable(variables, 'RELEASE_TOKEN') };
    }

    /** Sends a request for the project and returns the answer, or `undefined` if there is no such object. */
    async function request(token: TokenKind, method: string, path: string, body?: object): Promise<unknown> {
        const api = variable(variables, 'CI_API_V4_URL');
        const project = variable(variables, 'CI_PROJECT_ID');
        const header = headerOf(token);
        const response = await send(`${api}/projects/${project}${path}`, {
            method,
            headers: { ...header, 'Content-Type': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
        });

        if(method === 'GET' && response.status === 404) {
            return undefined;
        }

        if(!response.ok) {
            const text = await response.text();
            throw new Error(`${method} ${path} failed with ${response.status}: ${text}`);
        }

        return response.json();
    }

    return {
        hasRelease: async version => await request('job', 'GET', `/releases/${version}`) !== undefined,

        createRelease: async (release: Release) => {
            await request('job', 'POST', '/releases', {
                tag_name: release.version,
                ref: release.commit,
                name: release.version,
                description: release.description,
            });
        },

        headOf: async branch => {
            const answer = await request('release', 'GET', `/repository/branches/${encodeURIComponent(branch)}`);

            if(answer === undefined) {
                throw new Error(`The branch ${branch} does not exist, or RELEASE_TOKEN may not read it.`);
            }

            const commit = valueIn(answer, 'commit', 'id');

            if(typeof commit !== 'string') {
                throw new Error(`GitLab answered the branch ${branch} without its commit.`);
            }

            return commit;
        },

        writeVersionBranch: async (commit: VersionCommit) => {
            const actions = commit.files.map(file => file.content === undefined
                ? { action: 'delete', file_path: `${FOLDER}/${file.path}` }
                : { action: 'update', file_path: `${FOLDER}/${file.path}`, content: file.content });

            await request('release', 'POST', '/repository/commits', {
                branch: VERSION_BRANCH,
                start_sha: commit.start,
                force: true,
                commit_message: commit.message,
                actions,
            });
        },

        openOrUpdateMergeRequest: async (mergeRequest: VersionMergeRequest) => {
            const query = new URLSearchParams({
                state: 'opened',
                source_branch: VERSION_BRANCH,
                target_branch: mergeRequest.targetBranch,
            });
            const openMergeRequests = await request('release', 'GET', `/merge_requests?${query}`);
            const openNumber = valueIn(openMergeRequests, 0, 'iid');

            if(openNumber !== undefined && typeof openNumber !== 'number') {
                throw new Error('GitLab answered the open merge request of the next version without its number.');
            }

            const answer = openNumber === undefined
                ? await request('release', 'POST', '/merge_requests', {
                    source_branch: VERSION_BRANCH,
                    target_branch: mergeRequest.targetBranch,
                    title: mergeRequest.title,
                    description: mergeRequest.description,
                    squash: false,
                    remove_source_branch: true,
                })
                : await request('release', 'PUT', `/merge_requests/${openNumber}`, {
                    title: mergeRequest.title,
                    description: mergeRequest.description,
                });
            const address = valueIn(answer, 'web_url');

            if(typeof address !== 'string') {
                throw new Error('GitLab answered the merge request of the next version without its address.');
            }

            return address;
        },
    };
}

/** The value of a variable of the job. */
function variable(variables: Variables, name: string): string {
    const value = variables[name];

    if(value === undefined || value === '') {
        throw new Error(`The variable ${name} is missing.`);
    }

    return value;
}

/** The value at a path of keys and positions in an answer of GitLab, or `undefined` if the path does not exist. */
function valueIn(answer: unknown, ...path: readonly (string | number)[]): unknown {
    let value = answer;

    for(const key of path) {
        if(typeof value !== 'object' || value === null) {
            return undefined;
        }

        value = (value as Readonly<Record<string | number, unknown>>)[key];
    }

    return value;
}
