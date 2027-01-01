#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo "usage: ${0##*/} <folder> [target]" >&2
  exit 2
}

[ $# -ge 1 ] && [ $# -le 2 ] || usage
folder=$1
target=${2:-$HOME/archive}

if [ ! -d "$folder" ]; then
  echo "no such folder: $folder" >&2
  exit 1
fi

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

name=$(basename "$folder")
tar -czf "$tmp/$name.tar.gz" -C "$(dirname "$folder")" "$name"
mkdir -p "$target"
mv "$tmp/$name.tar.gz" "$target/"
echo "$target/$name.tar.gz"
