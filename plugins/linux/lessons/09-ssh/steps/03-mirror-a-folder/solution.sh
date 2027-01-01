ls -la site
ssh backup ls -la /srv/backups/site
rsync -av --delete --exclude node_modules --exclude .env --exclude uploads.keep --dry-run site/ backup:/srv/backups/site/
rsync -av --delete --exclude node_modules --exclude .env --exclude uploads.keep site/ backup:/srv/backups/site/
ssh backup ls -la /srv/backups/site
