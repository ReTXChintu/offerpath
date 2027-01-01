cat app.env
sed -i -e 's/^PORT=.*/PORT=8080/' -e 's/^LOG_LEVEL=.*/LOG_LEVEL=warn/' app.env
cat app.env
