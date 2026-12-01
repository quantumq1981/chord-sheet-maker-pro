#!/usr/bin/env bash
# Run every measurement into one results directory, then the gate report.
#
#   scripts/run.sh <out-dir> [--ttp <Tab-Translator-Pro root>] [--csmp <CSMP root>]
#                  [--only render|probe|playalong] [--quick]
#
# Renders are written as raw .f32 (10–15 MB each): keep <out-dir> out of the repo.
# --quick: 1 probe repeat instead of 5, and no 4× probe.
# Exit code = the report's (1 when a gate fails).
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL="$(dirname "$HERE")"
OUT="${1:?usage: run.sh <out-dir> [--ttp root] [--csmp root] [--only render|probe|playalong] [--quick]}"
shift
TTP=""
CSMP="$(cd "$SKILL/../../.." && pwd)"
ONLY=""
REPEAT=5
LEVELS="1 4 6"
while [ $# -gt 0 ]; do
  case "$1" in
    --ttp) TTP="$2"; shift 2 ;;
    --csmp) CSMP="$2"; shift 2 ;;
    --only) ONLY="$2"; shift 2 ;;
    --quick) REPEAT=1; LEVELS="1 6"; shift ;;
    *) echo "unknown option $1" >&2; exit 2 ;;
  esac
done
mkdir -p "$OUT"
want() { [ -z "$ONLY" ] || [ "$ONLY" = "$1" ]; }

if want render; then
  for c in chart-4-4 chart-12-8-blues chart-rhythm-block; do
    node "$HERE/render.mjs" --repo "$CSMP" --chart "$SKILL/fixtures/$c.csmpn" --id "csmp:$c" --out "$OUT/csmp-$c.f32"
  done
  renders=("$OUT"/csmp-chart-4-4.f32 "$OUT"/csmp-chart-12-8-blues.f32 "$OUT"/csmp-chart-rhythm-block.f32)
  if [ -n "$TTP" ]; then
    node "$HERE/ttp-render.mjs" --ttp "$TTP" --file "Blue Sky ver.02.gp" --part 1 --bars 16 \
      --id "ttp:blue-sky-part1" --out "$OUT/ttp-blue-sky-part1.f32"
    renders+=("$OUT/ttp-blue-sky-part1.f32")
  else
    echo "(no --ttp: Tab-Translator-Pro render skipped)" >&2
  fi
  python3 "$HERE/analyze.py" "${renders[@]}" --write
fi

if want probe; then
  for c in $LEVELS; do
    node "$HERE/lag.mjs" --repo "$CSMP" --chart "$SKILL/fixtures/chart-120-bars.csmpn" --cpu "$c" \
      --repeat "$REPEAT" --id "probe:chart-120-bars@${c}x" --out "$OUT/probe-${c}x.result.json"
  done
fi

if want playalong; then
  node "$HERE/alias.mjs" --repo "$CSMP" --out "$OUT/playalong-resampler.result.json"
  node "$HERE/align.mjs" --repo "$CSMP" --out "$OUT/playalong-align.result.json"
  node "$HERE/hpss.mjs" --repo "$CSMP" --out "$OUT/playalong-hpss.result.json"
fi

python3 "$HERE/report.py" "$OUT"
