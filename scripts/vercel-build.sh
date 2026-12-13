#!/bin/sh
# Vercel build: migrate the production database, then build.
# Migrations are idempotent (drizzle tracks applied ones). Preview builds skip
# them so pull-request code never touches the production database.
set -e
if [ "$VERCEL_ENV" = "production" ]; then
  echo "Production build: running database migrations"
  npm run db:migrate
else
  echo "VERCEL_ENV=${VERCEL_ENV:-unset}: skipping database migrations"
fi
exec npm run build
