/**
 * Prepares or creates a version of the extension, after each merge into `develop`:
 *
 * - With change files, it opens or updates the merge request with the next version and its changelog.
 * - Without change files, it creates the release of the version in `package.json` with its tag, if
 *   there is none. This is the case after the merge of that merge request.
 *
 * Usage: node release/gitlab.ts   (in a job of GitLab CI)
 *
 * The merge request needs `RELEASE_TOKEN`, a project access token, because GitLab does not let the
 *   token of a job open one. The release uses the token of the job, so it has the rights of the
 *   person who merged.
 */
import { existsSync, readFileSync } from 'node:fs';
import { applyChanges, currentVersion, pendingChanges } from './project.ts';
import { changesOf } from './version.ts';

/** The branch of the merge request. Each run writes it again from the head of `develop`. */
const VERSION_BRANCH = 'next-version';

/** The folder of the extension in the repository. */
const FOLDER = 'src/evoal-vcs-extension';

const MARKETPLACE = 'https://marketplace.visualstudio.com/items?itemName=evoal.evoal-languages';

/** The value of a variable of the job. */
function variable(name: string): string {
    const value = process.env[name];

    if (value === undefined || value === '') {
        throw new Error(`The variable ${name} is missing.`);
    }

    return value;
}

/** Sends a request for the project and returns the answer, or nothing if there is no such object. */
async function request(token: Record<string, string>, method: string, path: string, body?: object): Promise<any> { // eslint-disable-line @typescript-eslint/no-explicit-any
    const response = await fetch(`${variable('CI_API_V4_URL')}/projects/${variable('CI_PROJECT_ID')}${path}`, {
        method,
        headers: { ...token, 'Content-Type': 'application/json' },
        body:    body === undefined ? undefined : JSON.stringify(body),
    });

    if (method === 'GET' && response.status === 404) {
        return undefined;
    }

    if (!response.ok) {
        throw new Error(`${method} ${path} failed with ${response.status}: ${await response.text()}`);
    }

    return response.json();
}

/** Opens or updates the merge request with the next version. */
async function prepareVersion(changes: string[]): Promise<void> {
    const token = { 'PRIVATE-TOKEN': variable('RELEASE_TOKEN') };
    const target = variable('CI_DEFAULT_BRANCH');
    const commit = variable('CI_COMMIT_SHA');
    const head = await request(token, 'GET', `/repository/branches/${encodeURIComponent(target)}`);

    if (head?.commit.id !== commit) {
        console.log(`${target} has a newer commit, whose pipeline prepares the version.`);
        return;
    }

    const version = applyChanges();
    const title = `Version ${version}`;
    const description = `${changesOf(readFileSync('CHANGELOG.md', 'utf8'), version)}\n\n---\n\n`
        + 'The merge publishes this version in the Visual Studio Marketplace. Until then, each merge '
        + `into \`${target}\` updates this merge request, so do not change its branch.`;

    const actions = ['package.json', 'package-lock.json', 'CHANGELOG.md', ...changes].map(file => existsSync(file)
        ? { action: 'update', file_path: `${FOLDER}/${file}`, content: readFileSync(file, 'utf8') }
        : { action: 'delete', file_path: `${FOLDER}/${file}` });

    await request(token, 'POST', '/repository/commits', {
        branch:         VERSION_BRANCH,
        start_sha:      commit,
        force:          true,
        commit_message: title,
        actions,
    });

    const query = new URLSearchParams({ state: 'opened', source_branch: VERSION_BRANCH, target_branch: target });
    const [open] = await request(token, 'GET', `/merge_requests?${query}`);
    const mergeRequest = open === undefined
        ? await request(token, 'POST', '/merge_requests', {
            source_branch:        VERSION_BRANCH,
            target_branch:        target,
            title,
            description,
            squash:               false,
            remove_source_branch: true,
        })
        : await request(token, 'PUT', `/merge_requests/${open.iid}`, { title, description });

    console.log(`${title}: ${mergeRequest.web_url}`);
}

/** Creates the release of the current version with its tag, if there is none. */
async function createRelease(): Promise<void> {
    const token = { 'JOB-TOKEN': variable('CI_JOB_TOKEN') };
    const version = currentVersion();

    if (await request(token, 'GET', `/releases/${version}`) !== undefined) {
        console.log(`There are no change files, and version ${version} has its release.`);
        return;
    }

    await request(token, 'POST', '/releases', {
        tag_name:    version,
        ref:         variable('CI_COMMIT_SHA'),
        name:        version,
        description: `${changesOf(readFileSync('CHANGELOG.md', 'utf8'), version)}\n\n`
            + `The version is in the [Visual Studio Marketplace](${MARKETPLACE}) as soon as the workflow on GitHub has published it.`,
    });

    console.log(`Created the release and the tag ${version}.`);
}

const changes = pendingChanges();
await (changes.length > 0 ? prepareVersion(changes) : createRelease());
