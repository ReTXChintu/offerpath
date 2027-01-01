ls -la incoming config
mkdir -p ~/shop/releases/v2 ~/shop/shared/logs
mv ~/incoming/* ~/incoming/.env.example ~/shop/releases/v2/
cp -r ~/config ~/shop/shared/config
ls -A incoming
tree -a shop
