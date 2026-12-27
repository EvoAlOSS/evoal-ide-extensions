/**
 * The job `release`, after each merge into `develop`: creates the release of the version of the extensions if it has
 *   none, then opens or updates the merge request with the next version if there are change files.
 *   `release-job.ts` describes the steps.
 *
 * Usage: node release/gitlab.ts   (in a job of GitLab CI, at the root of the repository)
 */
import { gitLabOf, pipelineOf } from './gitlab-rest.ts';
import { projectIn } from './project.ts';
import { runReleaseJob } from './release-job.ts';

const project = projectIn('.');
const gitLab = gitLabOf(process.env);
const pipeline = pipelineOf(process.env);

await runReleaseJob(project, gitLab, pipeline, line => console.log(line));
