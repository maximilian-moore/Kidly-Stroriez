FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

COPY src ./src
COPY public ./public

RUN mkdir -p /data && chown node:node /data && chmod 700 /data

ENV NODE_ENV=production PORT=3000 DATA_DIR=/data

USER node

EXPOSE 3000

CMD ["node", "src/server.js"]
