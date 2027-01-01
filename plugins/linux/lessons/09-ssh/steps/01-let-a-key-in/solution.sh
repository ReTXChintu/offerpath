sudo ls -la /home/deploy/.ssh
cat ~/ci_key.pub | sudo tee -a /home/deploy/.ssh/authorized_keys
ssh -i ~/ci_key deploy@localhost whoami
sudo journalctl -u ssh -n 3 --no-pager
sudo chmod 700 /home/deploy/.ssh
sudo chmod 600 /home/deploy/.ssh/authorized_keys
sudo chown -R deploy:deploy /home/deploy/.ssh
ssh -i ~/ci_key deploy@localhost whoami
