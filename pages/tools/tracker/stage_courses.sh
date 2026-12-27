#!/usr/bin/env bash
# Run after the Astro build. Keep model downloads outside the public artifact.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../../.." && pwd)
play=$(cd "${PLAYGROUND_PAGES:-$repo/../OmegaPlayground/pages}/.." && pwd)
cache=${1:?Specify a model cache directory}
mkdir -p "$cache"
cache=$(cd "$cache" && pwd)
out="$repo/pages/dist/courses"
release="$repo/pretrained/courses-20261107"
fetch() {
  local url=$1 name=$2 sha=$3
  if ! echo "$sha  $cache/$name" | sha256sum --check --status; then
    curl -fsSL --retry 3 "$url/$name" -o "$cache/$name.part"
    echo "$sha  $cache/$name.part" | sha256sum --check
    mv "$cache/$name.part" "$cache/$name"
  fi
}
while read -r sha name; do
  [[ "$name" == inference-runtime.zip ]] && continue
  fetch https://github.com/OMEGA-i/OmegaTracker/releases/download/courses-20261107 "$name" "$sha"
done < "$release/SHA256SUMS"
python "$here/export_courses.py" "$cache" "$repo/assets/robots" "$out" "$play"
python "$here/course_visuals.py" "$repo/assets/robots" "$out"
for body in g1 h2 a3 sih2300; do
  # The shared course loader needs an initial pose buffer. No gait generator runs.
  cp "$out/../references/$body/BONES-SEED-alone_R_001__A275_M.f32" "$out/$body/gait.f32"
  if [[ -f "$repo/assets/robots/$body/source_LICENSE" ]]; then
    cp "$repo/assets/robots/$body/source_LICENSE" "$out/$body/LICENSE"
  fi
done
cp "$repo/assets/robots/a3/source_NOTICE" "$out/a3/NOTICE"
test "$(find "$out" -name '*.onnx' | wc -l)" -eq 16
test "$(du -sb "$repo/pages/dist" | cut -f1)" -lt 1000000000
