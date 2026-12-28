#!/usr/bin/env bash
set -euo pipefail

docs="apps/web/data/articles"
site_sha="$(git rev-parse HEAD)"
docs_sha="$(git -C "$docs" rev-parse HEAD)"
pinned_sha="$(git ls-tree HEAD -- "$docs" | awk '{print $3}')"
test "$(git -C "$docs" rev-parse --is-shallow-repository)" = "false"
if [ "${DOCS_CHECKOUT_MODE:-pinned}" = "resolved" ]; then
  test "$docs_sha" = "${DOCS_CHECKOUT_REVISION:?Missing resolved Docs revision}"
fi

# Report artifacts are resolved from ooMia/canvas-core-mcp at build time.
reports_file="apps/web/data/reports/resolved.json"
canvas_revision="stub"
reports_summary="stub (resolver output not present)"
if [ -f "$reports_file" ]; then
  canvas_revision="$(node -e '
const fs = require("node:fs");
const state = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
process.stdout.write(state.canvas_revision ?? "stub");
' "$reports_file")"
  reports_summary="$(node -e '
const fs = require("node:fs");
const state = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
const lines = (state.resolved_reports ?? []).map((report) =>
  report.mode === "resolved"
    ? `${report.slug}: ${report.archiveId}@${report.version} sha256 ${report.sha256}`
    : `${report.slug}: stub (${report.reason ?? "unresolved"})`
);
process.stdout.write(lines.join("; ") || "none");
' "$reports_file")"
fi
if [ "${REPORTS_REQUIRED:-0}" = "1" ]; then
  test -f "$reports_file"
  if ! printf '%s' "$canvas_revision" | grep -Eq '^[a-f0-9]{40}$'; then
    echo "Reports were not resolved against a Canvas revision" >&2
    exit 1
  fi
  node -e '
const fs = require("node:fs");
const state = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
const stubs = (state.resolved_reports ?? []).filter(
  (report) => report.mode !== "resolved"
);
if (stubs.length)
  throw new Error(
    `Unresolved report stubs in a required build: ${stubs.map((report) => report.slug).join(", ")}`
  );
' "$reports_file"
fi

printf 'Site-SHA=%s\nDocs-SHA=%s\nSite-gitlink=%s\nCanvas-SHA=%s\n' "$site_sha" "$docs_sha" "$pinned_sha" "$canvas_revision"
{
  printf '## Content revisions\n\n'
  printf -- '- Site revision: `%s`\n' "$site_sha"
  printf -- '- Docs revision used: `%s`\n' "$docs_sha"
  printf -- '- Docs checkout mode: `%s`\n' "${DOCS_CHECKOUT_MODE:-pinned}"
  printf -- '- Site gitlink: `%s`\n' "$pinned_sha"
  printf -- '- Canvas revision used: `%s`\n' "$canvas_revision"
  printf -- '- Resolved reports: `%s`\n' "$reports_summary"
} >> "$GITHUB_STEP_SUMMARY"
# Include the actual content revisions in Turbo's build cache key.
printf 'DOCS_CHECKOUT_REVISION=%s\nCANVAS_REVISION=%s\n' "$docs_sha" "$canvas_revision" >> "$GITHUB_ENV"
