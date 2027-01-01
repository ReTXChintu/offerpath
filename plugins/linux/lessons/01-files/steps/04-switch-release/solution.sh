ls -l /srv/shop /srv/shop/releases
sudo ln -sfn releases/2026-11-06 /srv/shop/current
sudo systemctl restart shop-api
ls -l /srv/shop
sleep 1; curl -s http://localhost/health
