# Bun installs the packages; Node builds and runs the app
FROM oven/bun:1.4.4-slim AS packages
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

FROM oven/bun:1.4.4-slim AS production-packages
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM node:24-slim AS build
WORKDIR /app
COPY --from=packages /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
COPY --from=production-packages /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY server ./server
USER node
EXPOSE 3000
# Not `npm start`: node has to receive the stop signal itself to shut down cleanly
CMD ["node", "server/index.mjs"]
