#!/usr/bin/env bash
set -euo pipefail

log=$1
echo "requests: $(wc -l < "$log")"
echo "errors: $(grep -c '" 5' "$log")"
