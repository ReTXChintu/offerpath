#!/usr/bin/env bash
set -euo pipefail

if [ $# -ne 1 ]; then
  echo "usage: ${0##*/} <access log>" >&2
  exit 2
fi
log=$1
if [ ! -f "$log" ] || [ ! -r "$log" ]; then
  echo "can't read $log" >&2
  exit 1
fi

# One pass: requests, errors, the longest time and its path.
read -r requests errors longest path < <(
  awk '
    $9 >= 500 && $9 <= 599 { errors++ }
    NR == 1 || $NF + 0 > longest + 0 { longest = $NF; path = $7 }
    END { print NR, errors + 0, longest, path }
  ' "$log"
)

echo "requests: $requests"
awk -v e="$errors" -v n="$requests" 'BEGIN { printf "errors: %d (%.1f%%)\n", e, n ? 100 * e / n : 0 }'
if [ "$requests" -eq 0 ]; then
  exit 0
fi
echo "slowest: $longest $path"
echo "top errors:"
awk '$9 >= 500 && $9 <= 599 { n[$7]++ } END { for (p in n) print n[p], p }' "$log" | sort -k1,1nr -k2 | head -3

if (( errors * 100 > requests * 5 )); then
  exit 3
fi
