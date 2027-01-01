nohup ~/bin/import > ~/import.log 2>&1 &
echo $! > ~/import.pid
sleep 3
cat import.pid import.log
