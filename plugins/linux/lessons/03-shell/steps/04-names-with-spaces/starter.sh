ls -l photos
for f in $(ls photos/*.JPG); do
  echo "would rename: $f"
done
