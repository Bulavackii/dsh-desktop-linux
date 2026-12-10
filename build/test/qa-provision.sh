#!/usr/bin/env bash
# Provision a clean distribution image for the DSH Desktop acceptance suite.
#
# Only the GUI test tools and fonts are installed here: the application's own runtime
# dependencies are deliberately left to the package manager of the distribution, so every
# acceptance run also proves that the package's declared dependencies resolve from the
# distribution's real repositories.
#
#   qa-provision.sh deb|fedora|el|alt
set -euo pipefail

family="${1:-deb}"
export DEBIAN_FRONTEND=noninteractive

apt_like() {
  if [[ -f /etc/apt/sources.list ]] && grep -qsE 'deb\.debian\.org|security\.debian\.org' /etc/apt/sources.list; then
    # End-of-life Debian releases (buster = Astra 1.7 base) live on archive.debian.org only.
    if grep -qs 'buster' /etc/apt/sources.list; then
      echo 'Acquire::Check-Valid-Until "false";' > /etc/apt/apt.conf.d/99archive
      sed -i 's|https\?://deb.debian.org/debian|http://archive.debian.org/debian|g; s|https\?://security.debian.org/debian-security|http://archive.debian.org/debian-security|g' /etc/apt/sources.list
    fi
  fi
  apt-get update -o Acquire::ForceIPv4=true -o Acquire::Retries=3
  apt-get install -y --no-install-recommends "$@"
  rm -rf /var/lib/apt/lists/*
}

case "$family" in
  deb)
    apt_like xvfb xauth xdotool imagemagick x11-utils dbus-x11 openbox fontconfig fonts-dejavu-core
    ;;
  fedora)
    dnf install -y --disablerepo='*openh264*' --setopt=install_weak_deps=False \
      xorg-x11-server-Xvfb xauth xdotool ImageMagick openbox dbus-tools fontconfig dejavu-sans-fonts
    dnf clean all
    ;;
  el)
    dnf install -y epel-release || true
    dnf install -y --disablerepo='*openh264*' --setopt=install_weak_deps=False \
      xorg-x11-server-Xvfb xauth xdotool ImageMagick openbox dbus-tools fontconfig dejavu-sans-fonts
    dnf clean all
    ;;
  alt)
    apt-get update -o Acquire::Retries=3
    apt-get install -y \
      xorg-xvfb xauth xdotool ImageMagick openbox dbus-tools fontconfig fonts-ttf-dejavu
    rm -rf /var/lib/apt/lists/*
    # ALT's apt recreates the partial directory lazily; without it the later `apt-get update`
    # inside the acceptance run fails with "Lists directory ... is missing".
    mkdir -p /var/lib/apt/lists/partial
    ;;
  *)
    echo "unknown family: $family" >&2
    exit 2
    ;;
esac
