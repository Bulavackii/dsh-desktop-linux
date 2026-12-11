/**
 * dsh-workspace-attach — Host half.
 *
 * The plugin is browser-only: it reads workspace candidates through the
 * existing Client `remote.fileReferences` RPC and inserts native `@`-references
 * through the Conversation input. This host half exists so the kit can mount
 * the plugin as a child like every other bundled plugin.
 */

export const inject = [];

export function apply() {
  /* nothing to do on the Host */
}
