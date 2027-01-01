#!/usr/bin/env bash
set -euo pipefail

folder=$1
tar -czf /tmp/archive.tar.gz "$folder"
mv /tmp/archive.tar.gz ~/archive/
echo "done"
