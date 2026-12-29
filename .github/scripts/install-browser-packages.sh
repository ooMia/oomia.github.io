#!/usr/bin/env bash
# Install the system packages that Playwright Chromium needs.
# A cache hit installs the stored .deb files without an apt index update.
# A miss or a failed install uses Playwright's own installer and stores the
# files it downloaded for the next run.
# Input: PACKAGES_CACHE_HIT ('true' on an exact cache hit)
set -euo pipefail

store="$HOME/.cache/browser-packages"

if [[ "${PACKAGES_CACHE_HIT:-}" == 'true' ]] && sudo dpkg --install "$store"/*.deb; then
  echo 'Installed system packages from the cache.'
  exit 0
fi

sudo apt-get clean
pnpm --filter web exec playwright install-deps chromium
mkdir -p "$store"
find /var/cache/apt/archives -maxdepth 1 -name '*.deb' -exec cp -t "$store" {} +
