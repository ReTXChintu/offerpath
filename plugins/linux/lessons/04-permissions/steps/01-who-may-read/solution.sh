ls -ld /etc/shop-api /etc/shop-api/secrets.env
id shop
sudo chown root:shop /etc/shop-api/secrets.env
sudo chmod 640 /etc/shop-api/secrets.env
sudo -u shop cat /etc/shop-api/secrets.env
sudo -u nobody cat /etc/shop-api/secrets.env
