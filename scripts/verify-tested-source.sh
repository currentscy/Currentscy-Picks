#!/usr/bin/env bash
# Prevent a later checkout from running untested source. Generated evidence may advance.
set -euo pipefail
tested="${1:?Expected validated commit SHA}"
[[ "$tested" =~ ^[0-9a-f]{40}$ ]] || { echo "::error::Invalid validated SHA"; exit 1; }
git cat-file -e "$tested^{commit}" 2>/dev/null || git fetch --no-tags --depth=1 origin "$tested"
if ! git diff --quiet "$tested" HEAD -- . ':(exclude)research-ledger/**'; then
  echo "::error::Source changed after regression testing. Refusing to publish unvalidated predictions."
  git diff --name-only "$tested" HEAD -- . ':(exclude)research-ledger/**'
  exit 1
fi
echo "Verified source against tested commit $tested (ledger-only changes allowed)."
