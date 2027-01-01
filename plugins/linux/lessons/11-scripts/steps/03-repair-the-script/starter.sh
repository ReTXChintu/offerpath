#!/bin/bash
# Deletes old releases. Usage: clean-releases.sh <folder> [keep]
DIR=$1
KEEP=$2
if [ $KEEP = "" ]; then
  KEEP=3
fi

cd $DIR
current=`readlink current`
for r in $(ls -r | tail -n +$KEEP); do
  if [ $r != $current ]; then
    echo "deleting $r"
    rm -rf $r
  fi
done
