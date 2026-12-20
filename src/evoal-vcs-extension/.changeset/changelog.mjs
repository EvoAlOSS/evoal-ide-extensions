/**
 * Writes the entries of `CHANGELOG.md` for `changeset version`: the text of each change file as a
 *   list item. The writer of Changesets puts the hash of the commit in front, which says nothing to
 *   the readers in the Marketplace.
 */
export default {
    getReleaseLine: ({ summary }) => `- ${summary.trim().split('\n').join('\n  ').replace(/[ \t]+$/gm, '')}`,
    getDependencyReleaseLine: () => '',
};
