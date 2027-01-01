echo 'deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart shop-api' | sudo tee /etc/sudoers.d/deploy
sudo chmod 440 /etc/sudoers.d/deploy
sudo visudo -cf /etc/sudoers.d/deploy
sudo -u deploy sudo -n systemctl restart shop-api; echo "exit code $?"
sudo -u deploy sudo -n systemctl restart nginx; echo "exit code $?"
