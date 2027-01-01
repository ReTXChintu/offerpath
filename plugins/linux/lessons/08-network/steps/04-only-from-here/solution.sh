sudo ss -ltnp 'sport = :3000'
sudo cat /etc/shop-api/env
echo 'HOST=0.0.0.0' | sudo tee -a /etc/shop-api/env
sudo systemctl restart shop-api
sleep 1; curl -sS http://10.0.0.10:3000/health
curl -sS http://localhost/health
