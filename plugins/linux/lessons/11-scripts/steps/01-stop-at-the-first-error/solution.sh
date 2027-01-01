#!/usr/bin/env bash
# Builds the app and publishes it.
set -euo pipefail

public=/home/dev/public

echo "releasing version $VERSION"
cd /home/dev/build
./compile | gzip > "$public/app.gz.new"
mv "$public/app.gz.new" "$public/app.gz"
echo "version $VERSION published" >> "$public/history.log"
