FROM oven/bun:1-slim

WORKDIR /app

COPY package.json bun.lock bunfig.toml tsconfig.base.json space.json ./
COPY packages ./packages
COPY drizzle ./drizzle
COPY server ./server
COPY client ./client

RUN bun install --frozen-lockfile && bun run build

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8080

EXPOSE 8080

CMD ["bun", "./server/local-server.ts"]
