FROM oven/bun:1

WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .

RUN bunx prisma generate
RUN bun run build

# SQLite lives on a volume mounted at /data; without one, data is lost on redeploy.
# The container starts as root only so docker-entrypoint.sh can take over a
# root-owned volume; it drops to the bun user before migrating or serving.
RUN mkdir -p /data && chown -R bun:bun /app /data

ENV NODE_ENV=production
ENV DATABASE_URL=file:/data/campaignground.db
EXPOSE 3000

CMD ["sh", "/app/docker-entrypoint.sh"]
