The user `support` must read `/var/log/payments/payments.log`, and gets "Permission denied". Fix it with the fewest rights that work:

1. `support` can **read** the log, but can't change it, and can't create or delete files in its folder;
2. the program, which runs as the user `payments`, can still write to the log;
3. nobody else can read it, and nobody else can list the folder.

Test it as that user: `sudo -u support tail -1 /var/log/payments/payments.log`.
