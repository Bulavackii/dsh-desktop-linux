/**
 * Build-stamped values for the Linux in-app updater.
 *
 * `LINUX_UPDATE_CURRENT_RELEASE` is replaced by the release pipeline for every build, so the
 * updater compares its own build against the signed manifest. `LINUX_UPDATE_PUBLIC_KEY` is the
 * Ed25519 SPKI public half of the release-signing key; rotation means shipping a new build.
 */
export const LINUX_UPDATE_CURRENT_RELEASE = '__LINUX_RELEASE__'

export const LINUX_UPDATE_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAmS9pielidHS7Ilbsm/tc1GwKSRj4kfgKFRCaL2Y4Nn0=
-----END PUBLIC KEY-----`
