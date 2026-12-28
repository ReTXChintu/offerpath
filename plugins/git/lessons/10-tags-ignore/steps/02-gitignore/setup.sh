git init -q
echo "console.log('api');" > app.js
echo "DATABASE_URL=postgres://shop:s3cret@db/shop" > .env
git add .
git commit -q -m "Add app"
mkdir -p node_modules/express
echo "module.exports = {};" > node_modules/express/index.js
echo "GET /health 200" > app.log
