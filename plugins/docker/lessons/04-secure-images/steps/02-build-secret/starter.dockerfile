FROM node:22-alpine
WORKDIR /app
ARG NPM_TOKEN
COPY package*.json ./
RUN echo "//registry.npmjs.org/:_authToken=${NPM_TOKEN}" > .npmrc \
    && npm ci --omit=dev \
    && rm .npmrc
COPY --chown=node:node . .
USER node
CMD ["node", "src/server.js"]
