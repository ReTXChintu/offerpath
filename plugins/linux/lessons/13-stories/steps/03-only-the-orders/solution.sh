curl -i -s -d '{"sku":"mug"}' http://localhost/orders
journalctl -u shop-api -n 2 --no-pager
sudo ls -la /var/lib/shop-api
sudo chown shop:shop /var/lib/shop-api/orders.jsonl
curl -i -s -d '{"sku":"mug"}' http://localhost/orders
