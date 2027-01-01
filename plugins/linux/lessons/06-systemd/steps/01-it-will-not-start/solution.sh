systemctl status shop-api
journalctl -u shop-api -n 5 --no-pager
systemctl cat shop-api | grep Env
sudo cat /etc/shop-api/env
echo 'DATABASE_PASSWORD=lab-secret' | sudo tee -a /etc/shop-api/env
sudo systemctl restart shop-api
sleep 1; curl -s http://localhost/health
