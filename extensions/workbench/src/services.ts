import type { EvoalLanguagesApi } from '@evoal/languages-api';

import type { RunViews } from './views/register.js';

/**
 * What the feature modules of the Workbench get when they register: the API of EvoAl Languages and the
 *   views of the runs.
 */
export interface Services {
    readonly languages: EvoalLanguagesApi;
    readonly views: RunViews;
}
