journalctl -u shop-api -n 3 --no-pager
sudo ss -ltnp 'sport = :3000'
ps -fp "$(sudo lsof -t -i :3000 -s TCP:LISTEN)"
sudo kill "$(sudo lsof -t -i :3000 -s TCP:LISTEN)"
sleep 1
sudo systemctl restart shop-api
sleep 1; curl -s http://localhost/health
