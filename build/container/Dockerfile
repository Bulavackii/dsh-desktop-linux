# Reproducible Ubuntu 22.04 build image for the Linux DSH desktop client.
# Node 24.22.3 is the minimum supported by the upstream workspace; pnpm 11.28.5 is pinned by it.
FROM ubuntu:22.04

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl xz-utils git python3 python3-venv build-essential pkg-config \
      fakeroot dpkg-dev file unzip xvfb libgtk-3-0 libnotify4 libnss3 libxtst6 xdg-utils \
      libatspi2.0-0 libuuid1 libsecret-1-0 libgbm1 libasound2 libxss1 rpm \
      zstd libarchive-tools \
 && rm -rf /var/lib/apt/lists/*

ENV NODE_VERSION=24.22.3
ENV PNPM_VERSION=11.28.5
RUN curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" -o /tmp/node.tar.xz \
 && mkdir -p /opt/node \
 && tar -xJf /tmp/node.tar.xz -C /opt/node --strip-components=1 \
 && rm -f /tmp/node.tar.xz
ENV PATH=/opt/node/bin:$PATH
RUN npm install -g "pnpm@${PNPM_VERSION}" --silent && node -v && pnpm -v

WORKDIR /build
# Bundled Electron libraries must not emit /usr/lib/.build-id links: their build-ids collide with
# system packages (e.g. libXau on AlmaLinux 8) and rpm refuses the transaction with a file conflict.
RUN printf '%%_build_id_links none\n' > /root/.rpmmacros
