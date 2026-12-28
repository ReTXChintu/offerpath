# The expenses API: an Express app on port 3000.
FROM node
COPY . .
RUN npm install
CMD npm start
