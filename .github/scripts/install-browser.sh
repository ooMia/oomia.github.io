#!/usr/bin/env bash
# Download Playwright Chromium unless the cache already restored it.
# Input: BROWSER_CACHE_HIT ('true' on an exact cache hit)
set -euo pipefail

if [[ "${BROWSER_CACHE_HIT:-}" == 'true' ]]; then
  echo 'Using the browser from the cache.'
  exit 0
fi

pnpm --filter web exec playwright install chromium
