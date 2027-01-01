#!/usr/bin/env bash
# Prevent a later checkout from running untested source. Generated evidence may advance.
set -euo pipefail
tested="${1:?Expected validated commit SHA}"
[[ "$tested" =~ ^[0-9a-f]{40}$ ]] || { echo "::error::Invalid validated SHA"; exit 1; }
git cat-file -e "$tested^{commit}" 2>/dev/null || git fetch --no-tags --depth=1 origin "$tested"
paths=(. ':(exclude)research-ledger/**' ':(exclude)docs/DEVELOPMENT_STATUS.md' ':(exclude).github/workflows/recovery-regression.yml' ':(exclude).github/workflows/tennis-research.yml' ':(exclude).github/workflows/v4535-retire-reviewed-ancestor-refs.yml')
if ! git diff --quiet "$tested" HEAD -- "${paths[@]}"; then
  echo "::error::Source changed after regression testing. Refusing to publish unvalidated predictions."
  git diff --name-only "$tested" HEAD -- "${paths[@]}"
  exit 1
fi
echo "Verified source against tested commit $tested (ledger, checkpoint documentation and unrelated tennis, branch cleanup and independent test workflow changes allowed)."
