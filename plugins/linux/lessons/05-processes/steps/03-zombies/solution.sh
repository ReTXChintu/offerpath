ps -eo stat,pid,ppid,cmd | grep '^Z'
ps -eo stat,ppid | awk '/^Z/ { print $2; exit }' > ~/parent.txt
cat ~/parent.txt
systemctl status "$(cat ~/parent.txt)" | head -3
sudo systemctl restart newsletter
ps -eo stat,pid,ppid,cmd | grep '^Z'
