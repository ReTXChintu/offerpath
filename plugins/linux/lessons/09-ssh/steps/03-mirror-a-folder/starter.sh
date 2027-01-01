ls -la site
ssh backup ls -la /srv/backups/site
rsync -av --dry-run site backup:/srv/backups/site
