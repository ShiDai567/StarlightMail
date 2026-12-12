#!/bin/sh
set -eu

if [ -z "${SECRET_KEY:-}" ]; then
    echo "SECRET_KEY must be set" >&2
    exit 1
fi

if [ ! -f "${STARLIGHT_CONFIG_PATH:-/app/backend/data/config.yaml}" ]; then
    echo "Mount a runtime config.yaml at STARLIGHT_CONFIG_PATH" >&2
    exit 1
fi

cd /app/backend
python manage.py migrate --noinput

exec /usr/bin/supervisord -c /etc/supervisor/supervisord.conf
