#!/usr/bin/env bash
set -euo pipefail

app=/srv/shop
keep=3

fail() {
  echo "$1" >&2
  exit "${2:-1}"
}

# Points the link to a release and restarts. A failed restart is for the health check to find.
# After a crash loop systemd refuses to start the service until its counter is reset.
switch_to() {
  sudo ln -sfn "releases/$1" "$app/current"
  sudo systemctl reset-failed shop-api || true
  sudo systemctl restart shop-api || true
}

# Waits up to about 10 seconds until the site answers with this version.
wait_for() {
  for _ in {1..10}; do
    if curl -sf -m 2 http://localhost/health | grep -qF "\"version\":\"$1\""; then
      return 0
    fi
    sleep 1
  done
  return 1
}

[ $# -eq 1 ] || fail "usage: ${0##*/} <release folder>" 2
source=${1%/}
[ -d "$source" ] || fail "no such folder: $source"
[ -f "$source/VERSION" ] || fail "no VERSION in $source"
name=$(basename "$source")
version=$(<"$source/VERSION")
[ ! -e "$app/releases/$name" ] || fail "$name is already released"

before=$(basename "$(readlink -f "$app/current")")
before_version=$(<"$app/current/VERSION")

sudo cp -r "$source" "$app/releases/$name"
sudo chown -R deploy:deploy "$app/releases/$name"
sudo chmod -R u=rwX,go=rX "$app/releases/$name"
sudo chmod 755 "$app/releases/$name/bin/"*
switch_to "$name"

if ! wait_for "$version"; then
  echo "$version is not healthy, going back to $before_version" >&2
  switch_to "$before"
  wait_for "$before_version" || echo "the old version doesn't answer either" >&2
  exit 1
fi

releases=("$app"/releases/*/)
old=$(( ${#releases[@]} - keep ))
for (( i = 0; i < old; i++ )); do
  sudo rm -rf "${releases[i]:?}"
done
echo "$version is live"
