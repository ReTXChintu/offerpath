sudo groupadd reports
sudo usermod -aG reports alice
sudo usermod -aG reports bob
sudo mkdir -p /srv/reports
sudo chown root:reports /srv/reports
sudo chmod 2770 /srv/reports
ls -ld /srv/reports
id alice
