head -2 access.log
awk '{ print $10, $1 }' access.log | sort | head -5
