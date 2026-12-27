import { describe, expect, test } from 'vitest';

import type { Extension } from '../extensions.ts';
import type {
    Release, ReleaseGitLab, ReleaseProject, VersionCommit, VersionMergeRequest,
} from '../release-job.ts';
import { runReleaseJob } from '../release-job.ts';

/** The commit of the pipeline. */
const PIPELINE_COMMIT = 'c3';

/** The commit that set the current version 0.9.55. */
const VERSION_COMMIT = 'c1';

/** The changelog in the commit of the version. */
const CHANGELOG_OF_VERSION = '# Changelog\n\n## 0.9.55\n\n- Older text of 0.9.55\n';

/** The changelog of EvoAl Languages in the working tree after the change files became version 0.9.56. */
const CHANGELOG_OF_NEXT_VERSION = '# Changelog\n\n## 0.9.56\n\n- The hover text shows the unit.\n\n'
    + '## 0.9.55\n\n- Text\n';

/** The changelog of EvoAl Workbench in the working tree after the change files became version 0.9.56. */
const WORKBENCH_CHANGELOG_OF_NEXT_VERSION = '# Changelog\n\n## 0.9.56\n\n'
    + 'No changes, released together with EvoAl Languages 0.9.56.\n';

/**
 * A project with the version 0.9.55 and the given change files. Its version commit has a changelog of EvoAl
 *   Languages, and of EvoAl Workbench only if the test says so.
 */
class FakeProject implements ReleaseProject {
    private version = '0.9.55';
    private changes: string[];

    constructor(changes: readonly string[], private readonly workbenchChangelog?: string) {
        this.changes = [...changes];
    }

    currentVersion(): string {
        return this.version;
    }

    pendingChanges(): readonly string[] {
        return [...this.changes];
    }

    commitOfVersion(version: string): string {
        if(version !== '0.9.55') {
            throw new Error(`No commit sets the version ${version}.`);
        }

        return VERSION_COMMIT;
    }

    changelogOf(commit: string, extension: Extension): string | undefined {
        if(commit !== VERSION_COMMIT) {
            throw new Error(`No changelog in ${commit}.`);
        }

        return extension.name === 'evoal-languages' ? CHANGELOG_OF_VERSION : this.workbenchChangelog;
    }

    applyChanges(): string {
        this.version = '0.9.56';
        this.changes = [];

        return this.version;
    }

    contentOf(file: string): string | undefined {
        if(file === 'extensions/languages/CHANGELOG.md') {
            return CHANGELOG_OF_NEXT_VERSION;
        }

        if(file === 'extensions/workbench/CHANGELOG.md') {
            return WORKBENCH_CHANGELOG_OF_NEXT_VERSION;
        }

        return file.startsWith('.changeset/') ? undefined : `content of ${file}`;
    }
}

/** A GitLab that records what the job does. */
class FakeGitLab implements ReleaseGitLab {
    readonly releases: Release[] = [];
    readonly versionCommits: VersionCommit[] = [];
    readonly mergeRequests: VersionMergeRequest[] = [];

    constructor(private readonly options: {
        readonly releasedVersions?: readonly string[],
        readonly head?: string,
        readonly releaseFails?: boolean,
    } = {}) {
    }

    async hasRelease(version: string): Promise<boolean> {
        const releasedVersions = this.options.releasedVersions ?? [];

        return releasedVersions.includes(version);
    }

    /** The versions of the releases that the job created. */
    get createdVersions(): readonly string[] {
        return this.releases.map(release => release.version);
    }

    /** The titles of the merge requests that the job opened or updated. */
    get mergeRequestTitles(): readonly string[] {
        return this.mergeRequests.map(mergeRequest => mergeRequest.title);
    }

    async createRelease(release: Release): Promise<void> {
        if(this.options.releaseFails === true) {
            throw new Error('POST /releases failed with 403');
        }

        this.releases.push(release);
    }

    async headOf(): Promise<string> {
        return this.options.head ?? PIPELINE_COMMIT;
    }

    async writeVersionBranch(commit: VersionCommit): Promise<void> {
        this.versionCommits.push(commit);
    }

    async openOrUpdateMergeRequest(mergeRequest: VersionMergeRequest): Promise<string> {
        this.mergeRequests.push(mergeRequest);

        return 'https://gitlab.example/merge_requests/7';
    }
}

/** Runs the job and returns its log. */
async function run(project: ReleaseProject, gitLab: ReleaseGitLab): Promise<string[]> {
    const log: string[] = [];
    const pipeline = { commit: PIPELINE_COMMIT, defaultBranch: 'develop' };
    await runReleaseJob(project, gitLab, pipeline, line => log.push(line));

    return log;
}

describe('given a version without release and no change files', () => {
    test('the release is created at the commit of the version, with the text of that commit', async () => {
        // given
        const gitLab = new FakeGitLab();

        // when
        await run(new FakeProject([]), gitLab);

        // then
        expect(gitLab.releases).toHaveLength(1);
        expect(gitLab.releases[0].version).toBe('0.9.55');
        expect(gitLab.releases[0].commit).toBe(VERSION_COMMIT);
        expect(gitLab.releases[0].description).toBe('## EvoAl Languages\n\n- Older text of 0.9.55\n\n'
            + 'The version is in the Visual Studio Marketplace ([EvoAl Languages]'
            + '(https://marketplace.visualstudio.com/items?itemName=evoal.evoal-languages))'
            + ' as soon as the workflow on GitHub has published it.');
    });

    test('a version of both extensions names the changes and the pages of both', async () => {
        // given
        const gitLab = new FakeGitLab();
        const project = new FakeProject([], '# Changelog\n\n## 0.9.55\n\n- Run shows the time.\n');

        // when
        await run(project, gitLab);

        // then
        const [release] = gitLab.releases;
        expect(release.description).toMatch(/^## EvoAl Languages\n\n- Older text of 0\.9\.55\n\n## EvoAl Workbench\n/);
        expect(release.description).toContain('evoal.evoal-languages) and [EvoAl Workbench](');
    });

    test('no next version is prepared', async () => {
        // given
        const gitLab = new FakeGitLab();

        // when
        await run(new FakeProject([]), gitLab);

        // then
        expect(gitLab.versionCommits).toEqual([]);
        expect(gitLab.mergeRequests).toEqual([]);
    });
});

describe('given a version without release and a newer change file, as after a rebased version commit', () => {
    test('the release is created and the next version is prepared', async () => {
        // given
        const gitLab = new FakeGitLab();

        // when
        await run(new FakeProject(['.changeset/hover.md']), gitLab);

        // then
        expect(gitLab.createdVersions).toEqual(['0.9.55']);
        expect(gitLab.mergeRequestTitles).toEqual(['Version 0.9.56']);
    });
});

describe('given a version with its release and change files', () => {
    test('only the next version is prepared', async () => {
        // given
        const gitLab = new FakeGitLab({ releasedVersions: ['0.9.55'] });

        // when
        await run(new FakeProject(['.changeset/hover.md']), gitLab);

        // then
        expect(gitLab.releases).toEqual([]);
        expect(gitLab.mergeRequests).toHaveLength(1);
    });

    test('the branch of the next version starts at the pipeline commit and deletes the change files', async () => {
        // given
        const gitLab = new FakeGitLab({ releasedVersions: ['0.9.55'] });

        // when
        await run(new FakeProject(['.changeset/hover.md']), gitLab);

        // then
        expect(gitLab.versionCommits).toEqual([{
            start: PIPELINE_COMMIT,
            message: 'Version 0.9.56',
            files: [
                { path: 'extensions/languages/package.json', content: 'content of extensions/languages/package.json' },
                { path: 'extensions/languages/CHANGELOG.md', content: CHANGELOG_OF_NEXT_VERSION },
                { path: 'extensions/workbench/package.json', content: 'content of extensions/workbench/package.json' },
                { path: 'extensions/workbench/CHANGELOG.md', content: WORKBENCH_CHANGELOG_OF_NEXT_VERSION },
                { path: 'package-lock.json', content: 'content of package-lock.json' },
                { path: '.changeset/hover.md', content: undefined },
            ],
        }]);
    });

    test('the merge request has the changes of the next version and says not to rebase it', async () => {
        // given
        const gitLab = new FakeGitLab({ releasedVersions: ['0.9.55'] });

        // when
        await run(new FakeProject(['.changeset/hover.md']), gitLab);

        // then
        const [mergeRequest] = gitLab.mergeRequests;
        expect(mergeRequest.targetBranch).toBe('develop');
        expect(mergeRequest.description).toMatch(/^## EvoAl Languages\n\n- The hover text shows the unit\.\n\n---\n\n/);
        expect(mergeRequest.description).toContain('do not rebase it');
    });
});

describe('given a version with its release and no change files', () => {
    test('nothing happens', async () => {
        // given
        const gitLab = new FakeGitLab({ releasedVersions: ['0.9.55'] });

        // when
        const log = await run(new FakeProject([]), gitLab);

        // then
        expect(gitLab.releases).toEqual([]);
        expect(gitLab.versionCommits).toEqual([]);
        expect(log).toEqual(['Version 0.9.55 has its release.', 'There are no change files.']);
    });
});

describe('given a develop that has a newer commit than the pipeline', () => {
    test('the missing release is still created', async () => {
        // given
        const gitLab = new FakeGitLab({ head: 'c4' });

        // when
        await run(new FakeProject(['.changeset/hover.md']), gitLab);

        // then
        expect(gitLab.releases).toHaveLength(1);
        expect(gitLab.releases[0].commit).toBe(VERSION_COMMIT);
    });

    test('the next version is left to the pipeline of the newer commit', async () => {
        // given
        const gitLab = new FakeGitLab({ head: 'c4' });

        // when
        await run(new FakeProject(['.changeset/hover.md']), gitLab);

        // then
        expect(gitLab.versionCommits).toEqual([]);
        expect(gitLab.mergeRequests).toEqual([]);
    });
});

describe('given a release that fails, e.g. after a merge by a Developer', () => {
    test('the job fails with the error of the release', async () => {
        // given
        const gitLab = new FakeGitLab({ releaseFails: true });

        // when
        const job = run(new FakeProject(['.changeset/hover.md']), gitLab);

        // then
        await expect(job).rejects.toThrow('POST /releases failed with 403');
    });

    test('the next version waits for the release, so that it cannot be merged before', async () => {
        // given
        const gitLab = new FakeGitLab({ releaseFails: true });

        // when
        const job = run(new FakeProject(['.changeset/hover.md']), gitLab);

        // then
        await expect(job).rejects.toThrow();
        expect(gitLab.versionCommits).toEqual([]);
        expect(gitLab.mergeRequests).toEqual([]);
    });
});
