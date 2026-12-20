#!/bin/sh
# Starts the API in its container. New migrations go in first: if one fails, the
# container stops and the admin panel puts the previous version back.
set -eu
cd /app/packages/database
node_modules/.bin/prisma migrate deploy
cd /app/apps/api
exec node dist/main.js
