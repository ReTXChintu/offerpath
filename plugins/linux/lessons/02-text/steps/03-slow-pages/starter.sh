head -2 access.log
awk '{ print $NF, $7 }' access.log | sort -rn | head -5
