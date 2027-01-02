#!/usr/bin/env bash
set -euo pipefail
base=$(git rev-parse --verify --end-of-options "${1:-origin/master}^{commit}")
mkdir -p coverage/lifetime
output=$(mktemp -d "$PWD/coverage/lifetime/run.XXXXXXXX")
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
echo "Lifetime diagnostics in $output"
printf 'Base %s\nHead %s (working tree)\n' "$base" "$(git rev-parse HEAD)" > "$output/revisions.txt"

# Run the complete detector tests from each revision first. New feature
# assertions (e.g. a wider note range) need not pass on the old code.
for variant in base head; do
  tree="$scratch/$variant"
  mkdir -p "$tree/scripts" "$output/$variant"
  if [[ $variant == base ]]; then
    git archive "$base" app src | tar -x -C "$tree"
  else
    cp -R app src "$tree/"
  fi
  cp package.json tsconfig*.json vite.config.ts "$tree/"
  cp scripts/appReleaseVersion.ts "$tree/scripts/"
  ln -s "$PWD/node_modules" "$tree/node_modules"
  ln -s "$PWD/public" "$tree/public"
  ln -s "$PWD/fixtures" "$tree/fixtures"
  (
    cd "$tree"
    TELEMETRYDECK_APP_ID='' CAP_BUILD=1 node_modules/.bin/vite build
    node_modules/.bin/vitest run \
      src/audio/pitchDetector{,.recordings}.test.ts --reporter=json --outputFile="$output/$variant/tests.json"
  )
  # Compare identical recorded takes through the same target and timing harness.
  cp -R src/test "$tree/src/"
  cp src/audio/pitchDetector.recordings.test.ts "$tree/src/audio/"
  (
    cd "$tree"
    LIFETIME_AUDIO_DIR="$output/$variant" node_modules/.bin/vitest run \
      src/audio/pitchDetector.recordings.test.ts -t 'tracks .* without an octave error' \
      --reporter=json --outputFile="$output/$variant/takes.json"
  )
done
node --experimental-strip-types scripts/compareLifetime.ts "$scratch" "$output"
