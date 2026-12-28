FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update
RUN apt-get install -y python3 make g++
RUN rm -rf /var/lib/apt/lists/*
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
CMD ["node", "src/server.js"]
