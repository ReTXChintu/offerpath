FROM node:22-alpine
WORKDIR /app
COPY . .
RUN npm ci
RUN npx prisma generate
RUN npm run build
CMD ["node", "dist/main.js"]
