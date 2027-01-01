#!/bin/bash
# Deletes old releases. Usage: clean-releases.sh <folder> [keep]
set -euo pipefail
dir=${1:?usage: clean-releases.sh <folder> [keep]}
keep=${2:-3}

cd -- "$dir"
live=$(readlink -f current || true)

releases=()
for r in */; do
  r=${r%/}
  if [ -d "$r" ] && [ ! -L "$r" ]; then
    releases+=("$r")
  fi
done

old=$(( ${#releases[@]} - keep ))
for (( i = 0; i < old; i++ )); do
  r=${releases[i]}
  if [ "$PWD/$r" != "$live" ]; then
    echo "deleting $r"
    rm -rf -- "${r:?}"
  fi
done
