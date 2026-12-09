/**
 * Public half of the release-signing key used by the Linux update channel.
 *
 * The private half lives only in the `LINUX_UPDATE_PRIVATE_KEY` GitHub Actions secret and in the
 * maintainer's offline `secrets/linux-update-private.pem`. Rotating the key means shipping a build
 * whose embedded copy (`apps/desktop/src/linux-update-key.ts`) and this file both change.
 */
export const LINUX_UPDATE_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAmS9pielidHS7Ilbsm/tc1GwKSRj4kfgKFRCaL2Y4Nn0=
-----END PUBLIC KEY-----`
