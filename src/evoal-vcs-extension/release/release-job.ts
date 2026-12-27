/**
 * The decisions of the job `release`, which runs after each merge into `develop`. It takes two steps:
 *
 * 1. If the version in `package.json` has no release, it creates the release with its tag at the commit that set the
 *    version, with the text of the version in the changelog of that commit.
 * 2. If there are change files and `develop` is still at the commit of the pipeline, it opens or updates the merge
 *    request with the next version and its changelog.
 *
 * Step 2 waits until the current version has its release: when step 1 fails, e.g. because the person who merged may
 *   not create tags, the job fails without step 2. So the next version cannot be merged before this one is released.
 *   Both steps leave out what exists, so a Maintainer can run the job again.
 */
import { changesOf } from './version.ts';

/** The page of the extension in the Marketplace. */
const MARKETPLACE = 'https://marketplace.visualstudio.com/items?itemName=evoal.evoal-languages';

/** The files of the extension that the job reads and changes. */
export interface ReleaseProject {
    /** @returns The version in `package.json`. */
    currentVersion(): string;

    /** @returns The paths of the change files that no version has yet, relative to the folder of the extension. */
    pendingChanges(): readonly string[];

    /** @returns The hash of the commit that set the version in `package.json`. */
    commitOfVersion(version: string): string;

    /** @returns The changelog as it is in the commit. */
    changelogOf(commit: string): string;

    /**
     * Turns the change files into the next version.
     *
     * @returns The new version.
     */
    applyChanges(): string;

    /** @returns The text of a file of the extension, or `undefined` if it does not exist. */
    contentOf(file: string): string | undefined;
}

/** A release with its tag. */
export interface Release {
    readonly version: string;

    /** The commit that the tag points to. */
    readonly commit: string;

    readonly description: string;
}

/** A file of the extension in the commit of the next version, which deletes the file if it has no content. */
export interface VersionFile {
    /** The path relative to the folder of the extension. */
    readonly path: string;

    readonly content: string | undefined;
}

/** The commit of the next version on its own branch. */
export interface VersionCommit {
    /** The commit that the branch starts from. */
    readonly start: string;

    readonly message: string;
    readonly files: readonly VersionFile[];
}

/** The merge request of the next version. */
export interface VersionMergeRequest {
    readonly targetBranch: string;
    readonly title: string;
    readonly description: string;
}

/** What the job does in GitLab. */
export interface ReleaseGitLab {
    hasRelease(version: string): Promise<boolean>;
    createRelease(release: Release): Promise<void>;

    /** @returns The hash of the newest commit of the branch, which has to exist. */
    headOf(branch: string): Promise<string>;

    /** Writes the branch of the next version again, from the start commit. */
    writeVersionBranch(commit: VersionCommit): Promise<void>;

    /** @returns The address of the merge request. */
    openOrUpdateMergeRequest(mergeRequest: VersionMergeRequest): Promise<string>;
}

/** The pipeline that runs the job. */
export interface Pipeline {
    readonly commit: string;
    readonly defaultBranch: string;
}

/**
 * Runs the two steps of the job.
 *
 * @param log Writes a line into the log of the job.
 */
export async function runReleaseJob(project: ReleaseProject, gitLab: ReleaseGitLab, pipeline: Pipeline,
                                    log: (line: string) => void): Promise<void> {
    try {
        await releaseCurrentVersion(project, gitLab, log);
    } catch(error) {
        log('The release failed, so the next version waits for it. A Maintainer can run the job again.');
        throw error;
    }

    await prepareNextVersion(project, gitLab, pipeline, log);
}

/** Creates the release of the version in `package.json`, if it has none. */
async function releaseCurrentVersion(project: ReleaseProject, gitLab: ReleaseGitLab,
                                     log: (line: string) => void): Promise<void> {
    const version = project.currentVersion();

    if(await gitLab.hasRelease(version)) {
        log(`Version ${version} has its release.`);
        return;
    }

    const commit = project.commitOfVersion(version);
    const changelog = project.changelogOf(commit);
    const changes = changesOf(changelog, version);
    const description = `${changes}\n\nThe version is in the [Visual Studio Marketplace](${MARKETPLACE}) as soon as `
        + 'the workflow on GitHub has published it.';

    await gitLab.createRelease({ version, commit, description });
    log(`Created the release and the tag ${version} at ${commit}.`);
}

/** Opens or updates the merge request with the next version, if there are change files. */
async function prepareNextVersion(project: ReleaseProject, gitLab: ReleaseGitLab, pipeline: Pipeline,
                                  log: (line: string) => void): Promise<void> {
    const changes = project.pendingChanges();

    if(changes.length === 0) {
        log('There are no change files.');
        return;
    }

    const target = pipeline.defaultBranch;
    const head = await gitLab.headOf(target);

    if(head !== pipeline.commit) {
        log(`${target} has a newer commit, whose pipeline prepares the version.`);
        return;
    }

    const version = project.applyChanges();
    const title = `Version ${version}`;
    const changelog = project.contentOf('CHANGELOG.md') ?? '';
    const changesOfVersion = changesOf(changelog, version);
    const description = `${changesOfVersion}\n\n---\n\n`
        + 'The merge publishes this version in the Visual Studio Marketplace. Until then, each merge into '
        + `\`${target}\` updates this merge request, so do not change its branch. If it needs a rebase, do not rebase `
        + `it: run the job \`release\` of the newest pipeline of \`${target}\` again, which writes it again with all `
        + 'change files.';
    const files = ['package.json', 'package-lock.json', 'CHANGELOG.md', ...changes]
        .map(path => ({ path, content: project.contentOf(path) }));

    await gitLab.writeVersionBranch({ start: pipeline.commit, message: title, files });

    const address = await gitLab.openOrUpdateMergeRequest({ targetBranch: target, title, description });
    log(`${title}: ${address}`);
}
