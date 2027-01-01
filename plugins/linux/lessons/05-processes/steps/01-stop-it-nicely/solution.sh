pgrep -a report
ls -l reports
pkill -x report-worker
sleep 2
ls -l reports
pgrep -a report
