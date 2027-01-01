#!/usr/bin/env bash
set -euo pipefail

source=$1
name=$(basename "$source")
version=$(cat "$source/VERSION")

sudo cp -r "$source" "/srv/shop/releases/$name"
sudo ln -sfn "releases/$name" /srv/shop/current
sudo systemctl restart shop-api
echo "$version is live"
