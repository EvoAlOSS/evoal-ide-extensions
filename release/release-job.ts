/**
 * The decisions of the job `release`, which runs after each merge into `develop`. It takes two steps:
 *
 * 1. If the version of the extensions has no release, it creates the release with its tag at the commit that set
 *    the version, with the changes of the version in the changelogs of that commit.
 * 2. If there are change files and `develop` is still at the commit of the pipeline, it opens or updates the merge
 *    request with the next version and its changelogs.
 *
 * Step 2 waits until the current version has its release: when step 1 fails, e.g. because the person who merged may
 *   not create tags, the job fails without step 2. So the next version cannot be merged before this one is released.
 *   Both steps leave out what exists, so a Maintainer can run the job again.
 */
import { EXTENSIONS, type Extension } from './extensions.ts';
import { extensionsOfVersion, releaseNotesOf } from './version.ts';

/** The files of the extensions that the job reads and changes, with paths from the root of the repository. */
export interface ReleaseProject {
    /**
     * @returns The version of the extensions.
     * @throws Error If their versions differ.
     */
    currentVersion(): string;

    /** @returns The paths of the change files that no version has yet. */
    pendingChanges(): readonly string[];

    /** @returns The hash of the commit that set the version. */
    commitOfVersion(version: string): string;

    /** @returns The changelog of the extension as it is in the commit, or `undefined` if it has none there. */
    changelogOf(commit: string, extension: Extension): string | undefined;

    /**
     * Turns the change files into the next version.
     *
     * @returns The new version.
     */
    applyChanges(): string;

    /** @returns The text of a file, or `undefined` if it does not exist. */
    contentOf(file: string): string | undefined;
}

/** A release with its tag. */
export interface Release {
    readonly version: string;

    /** The commit that the tag points to. */
    readonly commit: string;

    readonly description: string;
}

/** A file in the commit of the next version, which deletes the file if it has no content. */
export interface VersionFile {
    /** The path from the root of the repository. */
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

/** Creates the release of the current version, if it has none. */
async function releaseCurrentVersion(project: ReleaseProject, gitLab: ReleaseGitLab,
                                     log: (line: string) => void): Promise<void> {
    const version = project.currentVersion();

    if(await gitLab.hasRelease(version)) {
        log(`Version ${version} has its release.`);
        return;
    }

    const commit = project.commitOfVersion(version);
    const changelogs = EXTENSIONS.map(extension => ({ extension, changelog: project.changelogOf(commit, extension) }));
    const notes = releaseNotesOf(changelogs, version);
    const published = extensionsOfVersion(changelogs, version);
    const links = published.map(extension => `[${extension.displayName}](${extension.marketplace})`).join(' and ');
    const description = `${notes}\n\nThe version is in the Visual Studio Marketplace (${links}) as soon as the `
        + 'workflow on GitHub has published it.';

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
    const changelogs = EXTENSIONS.map(extension => {
        const changelog = project.contentOf(`${extension.folder}/CHANGELOG.md`);

        return { extension, changelog };
    });
    const notes = releaseNotesOf(changelogs, version);
    const description = `${notes}\n\n---\n\n`
        + 'The merge publishes this version in the Visual Studio Marketplace. Until then, each merge into '
        + `\`${target}\` updates this merge request, so do not change its branch. If it needs a rebase, do not rebase `
        + `it: run the job \`release\` of the newest pipeline of \`${target}\` again, which writes it again with all `
        + 'change files.';
    const extensionFiles = EXTENSIONS.flatMap(extension => [
        `${extension.folder}/package.json`,
        `${extension.folder}/CHANGELOG.md`,
    ]);
    const files = [...extensionFiles, 'package-lock.json', ...changes]
        .map(path => ({ path, content: project.contentOf(path) }));

    await gitLab.writeVersionBranch({ start: pipeline.commit, message: title, files });

    const address = await gitLab.openOrUpdateMergeRequest({ targetBranch: target, title, description });
    log(`${title}: ${address}`);
}
