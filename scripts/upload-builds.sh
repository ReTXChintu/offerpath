#!/usr/bin/env bash
# Copy a release's builds to the server's downloads folder, where the apps'
# own update checks find them. Only adds files: nothing on the server is
# deleted, rebuilt or restarted. Used by release.yml; by hand:
#
#   gh release download vX.Y.Z -D builds
#   DEPLOY_HOST=... DEPLOY_USER=... bash scripts/upload-builds.sh builds
#
# Optional: DEPLOY_PORT (22), DEPLOY_DOWNLOADS (/opt/var/offerpath-data/downloads), DEPLOY_KEY_FILE.
set -euo pipefail

src="${1:?usage: upload-builds.sh <folder with the builds>}"
: "${DEPLOY_HOST:?set DEPLOY_HOST}" "${DEPLOY_USER:?set DEPLOY_USER}"
target="$DEPLOY_USER@$DEPLOY_HOST"
port="${DEPLOY_PORT:-22}"
dest="${DEPLOY_DOWNLOADS:-/opt/var/offerpath-data/downloads}"
opts=(-o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=accept-new)
if [ -n "${DEPLOY_KEY_FILE:-}" ]; then opts+=(-i "$DEPLOY_KEY_FILE"); fi

one() {
  local found
  mapfile -d '' found < <(find "$src" -type f -name "$1" -print0)
  if [ "${#found[@]}" -ne 1 ]; then
    echo "upload-builds: expected one $1 in $src, found ${#found[@]}" >&2
    exit 1
  fi
  printf '%s' "${found[0]}"
}
installer=$(one '*-setup.exe')
signature=$(one '*-setup.exe.sig')
apk=$(one '*.apk')

# The server offers the newest *.apk and *-setup.exe, so upload under a name it
# ignores and rename once the copy is complete. The signature goes first: an
# installer without it can't be installed from inside the app.
ssh "${opts[@]}" -p "$port" "$target" "test -d '$dest'"
for file in "$signature" "$installer" "$apk"; do
  name=$(basename "$file")
  sum=$(sha256sum < "$file" | cut -d' ' -f1)
  echo "Uploading $name"
  scp "${opts[@]}" -P "$port" "$file" "$target:$dest/$name.part"
  ssh "${opts[@]}" -p "$port" "$target" \
    "cd '$dest' && echo '$sum  $name.part' | sha256sum -c --quiet && mv -f '$name.part' '$name'"
done
echo "Uploaded to $dest"
