# Build the Next.js application.
FROM node:22-bookworm-slim AS frontend-build
WORKDIR /frontend

ARG NEXT_PUBLIC_API_BASE_URL=/api/v1
ARG NEXT_PUBLIC_OAUTH_BASE_URL=/oauth
ARG NEXT_PUBLIC_MEDIA_BASE_URL=/media/
ENV NEXT_PUBLIC_API_BASE_URL=$NEXT_PUBLIC_API_BASE_URL \
    NEXT_PUBLIC_OAUTH_BASE_URL=$NEXT_PUBLIC_OAUTH_BASE_URL \
    NEXT_PUBLIC_MEDIA_BASE_URL=$NEXT_PUBLIC_MEDIA_BASE_URL

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Install Django dependencies in a separate layer.
FROM python:3.12-slim AS backend-build
WORKDIR /backend
ENV PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_NO_CACHE_DIR=1 \
    PYTHONPATH=/install/lib/python3.12/site-packages
COPY backend/requirements.txt ./
RUN pip install --prefix=/install -r requirements.txt
COPY backend/ ./
COPY backend/data/config.example.yaml ./data/config.yaml
RUN SECRET_KEY=build-only-not-for-runtime python manage.py collectstatic --noinput

# One runtime image runs Next.js, Gunicorn, and Nginx.
FROM python:3.12-slim AS runtime
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    NODE_ENV=production \
    PORT=3000 \
    STARLIGHT_CONFIG_PATH=/app/backend/data/config.yaml
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends nginx supervisor nodejs \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /run/nginx /var/log/supervisor

COPY --from=backend-build /install /usr/local
COPY --from=backend-build /backend /app/backend
COPY --from=frontend-build /frontend/package.json /frontend/package-lock.json /app/frontend/
COPY --from=frontend-build /frontend/node_modules /app/frontend/node_modules
COPY --from=frontend-build /frontend/.next /app/frontend/.next
COPY --from=frontend-build /frontend/public /app/frontend/public
COPY --from=frontend-build /frontend/next.config.ts /app/frontend/next.config.ts
COPY nginx/nginx-container.conf /etc/nginx/nginx.conf
COPY docker/supervisord.conf /etc/supervisor/conf.d/starlightmail.conf
COPY docker/entrypoint.sh /entrypoint.sh

RUN chmod +x /entrypoint.sh \
    && rm -f /app/backend/data/config.yaml \
    && mkdir -p /app/backend/data/media \
    && chown -R www-data:www-data /app/backend/data/media

EXPOSE 80
ENTRYPOINT ["/entrypoint.sh"]
