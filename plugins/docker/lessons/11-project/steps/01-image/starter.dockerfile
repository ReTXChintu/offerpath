# The orders API: TypeScript + Express, compiled by npm run build into dist/.
FROM node:latest
WORKDIR /app
COPY . .
RUN npm install
RUN npm run build
CMD npm start

# ==== file: .dockerignore ====
node_modules
