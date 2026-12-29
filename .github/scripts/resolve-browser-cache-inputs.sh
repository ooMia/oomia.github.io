#!/usr/bin/env bash
# Print the inputs of the browser cache keys as GitHub step outputs.
#   version  installed Playwright version, which fixes the browser revision
#   image    runner image, which fixes the missing system packages and versions
set -euo pipefail

version=$(pnpm --filter web exec playwright --version | grep -oE '[0-9]+\.[0-9]+\.[0-9]+[^[:space:]]*$')
echo "version=$version"
echo "image=${ImageOS:?}-${ImageVersion:?}"
