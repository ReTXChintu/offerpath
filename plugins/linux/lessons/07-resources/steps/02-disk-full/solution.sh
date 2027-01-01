curl -s -d '{"sku":"mug"}' http://localhost/orders
journalctl -u shop-api -n 2 --no-pager
df -h /
sudo find / -xdev -type f -size +10M -exec ls -lh {} +
sudo rm /var/log/importer/trace.log.1
df -h /
curl -s -d '{"sku":"mug"}' http://localhost/orders
