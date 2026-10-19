FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN node node_modules/prisma/build/index.js generate
RUN chown -R node:node /app
USER node
EXPOSE 5000
CMD ["npm", "start"]
