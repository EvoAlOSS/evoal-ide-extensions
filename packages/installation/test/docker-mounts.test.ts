import { describe, expect, test } from 'vitest';

import { mountOf, mountsOf } from '../src/docker-mounts.ts';

/** The folders of the image: its installation and its Java. */
const HOME = [
    { path: '/opt/evoal', name: 'the installation' },
    { path: '/opt/java/openjdk', name: 'the Java' }
];

/**
 * @returns A check of folders after which the given folders exist.
 */
function existing(...folders: string[]): (path: string) => Promise<boolean> {
    return path => Promise.resolve(folders.includes(path));
}

describe('given folders on the host', () => {
    test('each folder that exists is mounted at its own path', async () => {
        const mounts = await mountsOf(['/home/anna/project', '/home/anna/shared'], HOME,
                                      existing('/home/anna/project', '/home/anna/shared'));

        expect(mounts.args).toEqual([
            '--mount', 'type=bind,source=/home/anna/project,target=/home/anna/project',
            '--mount', 'type=bind,source=/home/anna/shared,target=/home/anna/shared'
        ]);
        expect(mounts.problems).toEqual([]);
    });

    test('a folder that does not exist is left out, since Docker would create it', async () => {
        const folders = ['/home/anna/project', '/home/anna/missing'];
        const mounts = await mountsOf(folders, HOME, existing('/home/anna/project'));

        expect(mounts.folders).toEqual(['/home/anna/project']);
    });

    test('a folder below another one and a folder given twice are mounted once', async () => {
        const folders = ['/home/anna/project/models', '/home/anna/project', '/home/anna/project/'];
        const mounts = await mountsOf(folders, HOME, existing('/home/anna/project', '/home/anna/project/models'));

        expect(mounts.folders).toEqual(['/home/anna/project']);
    });

    test('a folder next to another one whose name starts alike is mounted as well', async () => {
        const mounts = await mountsOf(['/home/anna/project', '/home/anna/project-data'], HOME,
                                      existing('/home/anna/project', '/home/anna/project-data'));

        expect(mounts.folders).toEqual(['/home/anna/project', '/home/anna/project-data']);
    });
});

describe('given a folder that would hide a part of the image', () => {
    test('the installation and a folder above it are refused with a message', async () => {
        const mounts = await mountsOf(['/opt', '/home/anna/project'], HOME, existing('/opt', '/home/anna/project'));

        expect(mounts.folders).toEqual(['/home/anna/project']);
        expect(mounts.problems).toEqual(['The folder /opt cannot be mounted into the container, since it would hide'
                                         + ' the installation /opt/evoal of the image. Remove it from the workspace or'
                                         + ' from evoal.search-path.folders.']);
    });

    test('a system folder and a folder below it are refused, each with what it would hide', async () => {
        const mounts = await mountsOf(['/usr/local/models', '/etc'], HOME, existing('/usr/local/models', '/etc'));

        expect(mounts.folders).toEqual([]);
        expect(mounts.problems).toHaveLength(2);
        expect(mounts.problems[0]).toContain('would hide the system folder /etc of the image');
        expect(mounts.problems[1]).toContain('would hide a part of the system folder /usr of the image');
    });

    test('the Java of the image, a folder above it and a folder below the installation are refused', async () => {
        const folders = ['/opt/java', '/opt/evoal/lib'];
        const mounts = await mountsOf(folders, HOME, existing(...folders));

        expect(mounts.folders).toEqual([]);
        expect(mounts.problems[0]).toContain('/opt/evoal/lib cannot be mounted into the container, since it would hide'
                                             + ' a part of the installation /opt/evoal');
        expect(mounts.problems[1]).toContain('would hide the Java /opt/java/openjdk of the image');
    });

    test('a folder next to the installation is mounted', async () => {
        const mounts = await mountsOf(['/opt/models'], HOME, existing('/opt/models'));

        expect(mounts.folders).toEqual(['/opt/models']);
        expect(mounts.problems).toEqual([]);
    });

    test('the root folder is refused', async () => {
        const mounts = await mountsOf(['/'], HOME, existing('/'));

        expect(mounts.folders).toEqual([]);
        expect(mounts.problems[0]).toContain('The folder / cannot be mounted');
    });

    test('a folder of a run that cannot be mounted names what names it and says to change that', async () => {
        const folders = [
            { path: '/home/anna/project' },
            { path: '/', source: 'the property targetPoints of the task' }
        ];
        const mounts = await mountsOf(folders, HOME, existing('/', '/home/anna/project'));

        expect(mounts.problems).toEqual([
            'The folder / of the property targetPoints of the task cannot be mounted into the container, since it'
            + ' would hide the installation /opt/evoal of the image. Change the property targetPoints of the task.'
        ]);
    });
});

describe('given a folder with a comma or a quote in its path', () => {
    test('its fields are quoted as Docker reads them', () => {
        expect(mountOf('/home/anna/a,b')).toBe('type=bind,"source=/home/anna/a,b","target=/home/anna/a,b"');
        expect(mountOf('/home/anna/say "hi"')).toBe('type=bind,"source=/home/anna/say ""hi""",'
                                                    + '"target=/home/anna/say ""hi"""');
    });
});
