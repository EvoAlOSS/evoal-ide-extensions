import type { EvoalLanguagesApi } from '@evoal/languages-api';

/**
 * What the feature modules of the Workbench get when they register: the API of EvoAl Languages, and
 *   later the installation (W4) and the views (W8).
 */
export interface Services {
    readonly languages: EvoalLanguagesApi;
}
