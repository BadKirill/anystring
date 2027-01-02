#!/usr/bin/env bash
set -euo pipefail
mkdir -p coverage/performance
output=$(mktemp -d coverage/performance/run.XXXXXXXX)
echo "Playback diagnostics in $output"
base=$(git rev-parse --verify --end-of-options "${1:-origin/master}^{commit}")
printf 'Base %s\nHead %s (working tree)\n' "$base" "$(git rev-parse HEAD)" > "$output/revisions.txt"
export PROFILE_ROUNDS="${PROFILE_ROUNDS:-12}"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT

# Use the same build config, dependencies, instrumentation and two real clips
# even for revisions which predate the recording harness.
for variant in base head; do
  tree="$scratch/$variant"
  mkdir -p "$tree/scripts"
  if [[ $variant == base ]]; then
    git archive "$base" app src | tar -x -C "$tree"
  else
    cp -R app src "$tree/"
  fi
  cp package.json tsconfig*.json vite.config.ts "$tree/"
  cp scripts/appReleaseVersion.ts "$tree/scripts/"
  ln -s "$PWD/node_modules" "$tree/node_modules"
  ln -s "$PWD/public" "$tree/public"
  (cd "$tree" && TELEMETRYDECK_APP_ID='' CAP_BUILD=1 node_modules/.bin/vite build)
  PROFILE_RUN="$variant" node --experimental-strip-types scripts/prepareProfile.ts "$tree/dist"
done
node --experimental-strip-types scripts/comparePerformance.ts "$scratch" "$output"
