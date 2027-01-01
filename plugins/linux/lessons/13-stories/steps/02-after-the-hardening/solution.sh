curl -i http://localhost/health
systemctl status shop-api
sudo namei -l /srv/shop/current/bin/server
sudo chmod 755 /srv/shop/releases
sudo systemctl restart shop-api
sleep 1; curl -s http://localhost/health
