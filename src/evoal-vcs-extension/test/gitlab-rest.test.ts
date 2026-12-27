import { describe, expect, test } from 'vitest';

import { gitLabOf } from '../release/gitlab-rest.ts';

/** The address of the project in the API. */
const PROJECT = 'https://gitlab.example/api/v4/projects/38270';

/** The variables of a job of GitLab CI. */
const VARIABLES = {
    CI_API_V4_URL: 'https://gitlab.example/api/v4',
    CI_PROJECT_ID: '38270',
    CI_JOB_TOKEN: 'job token',
    RELEASE_TOKEN: 'release token',
};

/** The header of a request with the token of the job. */
const JOB_HEADERS = { 'JOB-TOKEN': 'job token', 'Content-Type': 'application/json' };

/** The header of a request with `RELEASE_TOKEN`. */
const RELEASE_HEADERS = { 'PRIVATE-TOKEN': 'release token', 'Content-Type': 'application/json' };

/** A request that the fake `fetch` received. */
interface SentRequest {
    readonly address: string;
    readonly method: string | undefined;
    readonly headers: unknown;
    readonly body: unknown;
}

/** An answer of the fake `fetch`. */
interface Answer {
    readonly status: number;
    readonly body?: unknown;
}

/** A `fetch` that records the requests and gives the answers in their order. */
function fakeFetch(answers: readonly Answer[], sent: SentRequest[]): typeof fetch {
    const remaining = [...answers];

    return async (address, init) => {
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
        sent.push({ address: String(address), method: init?.method, headers: init?.headers, body });

        const answer = remaining.shift() ?? { status: 500, body: 'no answer left' };
        const text = JSON.stringify(answer.body ?? {});

        return new Response(text, { status: answer.status });
    };
}

describe('given the REST API of GitLab for the release', () => {
    test('a release is created with the token of the job and its tag at the given commit', async () => {
        // given
        const sent: SentRequest[] = [];
        const gitLab = gitLabOf(VARIABLES, fakeFetch([{ status: 201 }], sent));

        // when
        await gitLab.createRelease({ version: '0.9.55', commit: 'c1', description: '- Text' });

        // then
        expect(sent).toEqual([{
            address: `${PROJECT}/releases`,
            method: 'POST',
            headers: JOB_HEADERS,
            body: { tag_name: '0.9.55', ref: 'c1', name: '0.9.55', description: '- Text' },
        }]);
    });

    test('a version whose release is not found has none', async () => {
        // given
        const sent: SentRequest[] = [];
        const gitLab = gitLabOf(VARIABLES, fakeFetch([{ status: 404 }], sent));

        // when
        const released = await gitLab.hasRelease('0.9.55');

        // then
        const addresses = sent.map(request => request.address);
        expect(released).toBe(false);
        expect(addresses).toEqual([`${PROJECT}/releases/0.9.55`]);
    });

    test('a refused release is an error with the answer of GitLab', async () => {
        // given
        const gitLab = gitLabOf(VARIABLES, async () => new Response('403 Forbidden', { status: 403 }));

        // when
        const release = gitLab.createRelease({ version: '0.9.55', commit: 'c1', description: '- Text' });

        // then
        await expect(release).rejects.toThrow('POST /releases failed with 403: 403 Forbidden');
    });
});

describe('given the REST API of GitLab for the head of develop', () => {
    test('the head is the commit of the branch, read with RELEASE_TOKEN', async () => {
        // given
        const sent: SentRequest[] = [];
        const gitLab = gitLabOf(VARIABLES, fakeFetch([{ status: 200, body: { commit: { id: 'c3' } } }], sent));

        // when
        const head = await gitLab.headOf('develop');

        // then
        expect(head).toBe('c3');
        expect(sent).toEqual([{
            address: `${PROJECT}/repository/branches/develop`,
            method: 'GET',
            headers: RELEASE_HEADERS,
            body: undefined,
        }]);
    });

    test('a branch that is not found is an error, not a newer commit', async () => {
        // given
        const gitLab = gitLabOf(VARIABLES, fakeFetch([{ status: 404 }], []));

        // when
        const head = gitLab.headOf('develop');

        // then
        await expect(head).rejects.toThrow('The branch develop does not exist, or RELEASE_TOKEN may not read it.');
    });
});

describe('given the REST API of GitLab for the next version', () => {
    test('the branch is written again from the start commit, and files without content are deleted', async () => {
        // given
        const sent: SentRequest[] = [];
        const gitLab = gitLabOf(VARIABLES, fakeFetch([{ status: 201 }], sent));

        // when
        await gitLab.writeVersionBranch({
            start: 'c3',
            message: 'Version 0.9.56',
            files: [
                { path: 'package.json', content: '{}' },
                { path: '.changeset/hover.md', content: undefined },
            ],
        });

        // then
        expect(sent).toEqual([{
            address: `${PROJECT}/repository/commits`,
            method: 'POST',
            headers: RELEASE_HEADERS,
            body: {
                branch: 'next-version',
                start_sha: 'c3',
                force: true,
                commit_message: 'Version 0.9.56',
                actions: [
                    { action: 'update', file_path: 'src/evoal-vcs-extension/package.json', content: '{}' },
                    { action: 'delete', file_path: 'src/evoal-vcs-extension/.changeset/hover.md' },
                ],
            },
        }]);
    });

    test('a merge request is opened when none is open', async () => {
        // given
        const sent: SentRequest[] = [];
        const answers = [{ status: 200, body: [] }, { status: 201, body: { web_url: 'https://gitlab.example/mr/8' } }];
        const gitLab = gitLabOf(VARIABLES, fakeFetch(answers, sent));

        // when
        const address = await gitLab.openOrUpdateMergeRequest({
            targetBranch: 'develop',
            title: 'Version 0.9.56',
            description: '- New',
        });

        // then
        expect(address).toBe('https://gitlab.example/mr/8');
        expect(sent[0].address)
            .toBe(`${PROJECT}/merge_requests?state=opened&source_branch=next-version&target_branch=develop`);
        expect(sent[1]).toEqual({
            address: `${PROJECT}/merge_requests`,
            method: 'POST',
            headers: RELEASE_HEADERS,
            body: {
                source_branch: 'next-version',
                target_branch: 'develop',
                title: 'Version 0.9.56',
                description: '- New',
                squash: false,
                remove_source_branch: true,
            },
        });
    });

    test('the open merge request is updated', async () => {
        // given
        const sent: SentRequest[] = [];
        const answers = [
            { status: 200, body: [{ iid: 7 }] },
            { status: 200, body: { web_url: 'https://gitlab.example/mr/7' } },
        ];
        const gitLab = gitLabOf(VARIABLES, fakeFetch(answers, sent));

        // when
        const address = await gitLab.openOrUpdateMergeRequest({
            targetBranch: 'develop',
            title: 'Version 0.9.56',
            description: '- New',
        });

        // then
        expect(address).toBe('https://gitlab.example/mr/7');
        expect(sent[1]).toEqual({
            address: `${PROJECT}/merge_requests/7`,
            method: 'PUT',
            headers: RELEASE_HEADERS,
            body: { title: 'Version 0.9.56', description: '- New' },
        });
    });
});
