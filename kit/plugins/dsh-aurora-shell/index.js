/**
 * dsh-aurora-shell — Host half.
 *
 * The plugin is browser-only: it hides the right dock and the floating session
 * panel, adds the Aurora command palette, and applies the interface redesign
 * through the Client slot and theme services. This host half exists so the kit
 * can mount the plugin as a child like every other bundled plugin.
 */

export const name = "dsh-aurora-shell";
export const inject = [];

export function apply() {
  /* nothing to do on the Host */
}
