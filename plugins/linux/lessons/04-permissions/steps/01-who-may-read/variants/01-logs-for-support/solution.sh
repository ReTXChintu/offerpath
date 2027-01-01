sudo ls -la /var/log/payments
id support
sudo chgrp -R support /var/log/payments
sudo chmod 750 /var/log/payments
sudo chmod 640 /var/log/payments/payments.log
sudo -u support tail -1 /var/log/payments/payments.log
