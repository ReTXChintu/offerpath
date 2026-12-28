git init -q
echo "export const SHIPPING_FEE = 49;" > shipping.js
git add .
git commit -q -m "Add shipping fee"
git tag v2.0
echo "export const zones = ['north', 'south'];" > zones.js
git add .
git commit -q -m "Add delivery zones"
author "Ravi Kumar" ravi@example.com
echo "export const SHIPPING_FEE = 490;" > shipping.js
echo "export const FREE_FROM = 999;" >> shipping.js
git commit -q -a -m "Add free shipping threshold"
author "Sam Lee" sam@example.com
echo "export const track = (id) => 'https://track.example.com/' + id;" > track.js
git add .
git commit -q -m "Add tracking links"
echo "export const eta = (zone) => (zone === 'north' ? 2 : 4);" > eta.js
git add .
git commit -q -m "Add delivery estimates"
echo "export const labels = [];" > labels.js
git add .
git commit -q -m "Add shipping labels"
