FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
RUN npm install --omit=dev
COPY src ./src
USER node
EXPOSE 4000
CMD ["node","src/index.js"]
