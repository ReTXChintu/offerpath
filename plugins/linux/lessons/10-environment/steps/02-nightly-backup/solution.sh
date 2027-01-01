crontab -l
cat bin/backup
type -a dump-shop
cat > my.cron <<'END'
PATH=/usr/local/bin:/usr/bin:/bin
30 2 * * * /home/dev/bin/backup >> /home/dev/backup.log 2>&1
END
crontab my.cron
crontab -l
