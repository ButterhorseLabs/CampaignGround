#!/bin/sh
set -e

# Hosts such as Railway mount volumes owned by root. Take /data over for the
# bun user, then drop root before running anything else.
if [ "$(id -u)" = 0 ]; then
  chown -R bun:bun /data
  exec setpriv --reuid=bun --regid=bun --init-groups sh "$0"
fi

# Apply any pending migrations before the server starts serving traffic.
bunx prisma migrate deploy
exec bun run start
