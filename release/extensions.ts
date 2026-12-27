/**
 * The extensions that a release publishes. They always have the same version (`fixed` in
 *   `.changeset/config.json`).
 */

/** An extension of the repository. */
export interface Extension {
    /** The name in `package.json`, which the change files use. */
    readonly name: string;

    /** The folder of the extension, relative to the root of the repository. */
    readonly folder: string;

    /** The name that users see. */
    readonly displayName: string;

    /** The page of the extension in the Visual Studio Marketplace. */
    readonly marketplace: string;
}

/** The extensions, EvoAl Languages first, whose `package.json` decides which commit set a version. */
export const EXTENSIONS: readonly Extension[] = [
    {
        name: 'evoal-languages',
        folder: 'extensions/languages',
        displayName: 'EvoAl Languages',
        marketplace: 'https://marketplace.visualstudio.com/items?itemName=evoal.evoal-languages',
    },
    {
        name: 'evoal-workbench',
        folder: 'extensions/workbench',
        displayName: 'EvoAl Workbench',
        marketplace: 'https://marketplace.visualstudio.com/items?itemName=evoal.evoal-workbench',
    },
];
