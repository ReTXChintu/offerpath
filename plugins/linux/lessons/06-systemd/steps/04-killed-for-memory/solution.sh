systemctl status thumbs
sudo journalctl -k -n 2 --no-pager
systemctl cat thumbs
sudo mkdir -p /etc/systemd/system/thumbs.service.d
printf '[Service]\nMemoryMax=80M\n' | sudo tee /etc/systemd/system/thumbs.service.d/memory.conf
sudo systemctl daemon-reload
sudo systemctl restart thumbs
sleep 5; systemctl status thumbs | head -12
