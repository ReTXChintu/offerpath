#!/bin/sh
export PORT=4000
echo "starting the shop on port $PORT"

/srv/shop/current/bin/server
