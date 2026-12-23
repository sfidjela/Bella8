FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
ENV DB_FIL=/data/jajumi.db PORT=8080
VOLUME /data
EXPOSE 8080
USER node
CMD ["node", "start.mjs"]
