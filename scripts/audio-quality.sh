#!/usr/bin/env bash
set -euo pipefail
base=$(git rev-parse --verify "${1:-origin/master}^{commit}")
export AUDIO_QUALITY_DIR="$PWD/coverage/audio"
mkdir -p "$AUDIO_QUALITY_DIR"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
printf 'Base %s\nHead %s\n' "$base" "$(git rev-parse HEAD)" > "$AUDIO_QUALITY_DIR/revisions.txt"

# The harness, fixtures and installed dependencies stay identical. Only
# production audio and core code vary, even when the PR adds new recordings.
for variant in base head; do
  tree="$scratch/$variant"
  mkdir -p "$tree/src"
  if [[ $variant == base ]]; then
    git archive "$base" src/audio src/core | tar -x -C "$tree"
  else
    cp -R src/audio src/core "$tree/src/"
  fi
  cp -R src/test "$tree/src/"
  cp package.json "$tree/"
  ln -s "$PWD/node_modules" "$tree/node_modules"
  ln -s "$PWD/fixtures" "$tree/fixtures"
  (cd "$tree" && AUDIO_VARIANT="$variant" node_modules/.bin/vitest run src/test/audioBenchmark.test.ts --silent=false --reporter=verbose)
done
