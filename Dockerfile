FROM oven/bun:1

WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .

RUN bunx prisma generate
RUN bun run build

# SQLite lives on a volume mounted at /data; without one, data is lost on redeploy.
RUN mkdir -p /data && chown -R bun:bun /app /data
USER bun

ENV NODE_ENV=production
ENV DATABASE_URL=file:/data/campaignground.db
EXPOSE 3000

# Apply any pending migrations before the server starts serving traffic.
CMD ["sh", "-c", "bunx prisma migrate deploy && bun run start"]
