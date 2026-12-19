FROM --platform=$BUILDPLATFORM johly/airtrail-airport-overlay:2026.12.17-osm2026.12.07@sha256:0dae105e67a70cb0be8f2dbc0e9fb42de84f5af0aeff3237c39472c97705eb96 AS airport_overlay

# Data processing is independent of the application build and target CPU.
FROM --platform=$BUILDPLATFORM python:3.13-slim@sha256:168d3a5d10f2152f8e8d77b6843ac82c22a846cfefeef7afdf9aa630404e82a7 AS trimmed_overlay
COPY --from=airport_overlay /airport-overlay.pmtiles /data/original.pmtiles
COPY scripts/data/trim-airport-overlay.py /trim-airport-overlay.py
RUN python /trim-airport-overlay.py /data/original.pmtiles /data/airport-overlay.pmtiles

# The build output is plain JavaScript, so it is built on the builder's own
# platform. Emulated builds are slow, and Vite's native bundler crashes under
# Rosetta. Only the production dependencies, which include native modules, are
# installed for the target platform.
FROM --platform=$BUILDPLATFORM oven/bun:debian@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
ENV NODE_ENV=production

# Adapter-node records asset sizes and hashes at build time. The exact final
# archive must be present here, even though its bytes ship in a separate layer.
COPY --from=trimmed_overlay /data/airport-overlay.pmtiles static/airport-overlay.pmtiles
RUN bun run build \
 && rm build/client/airport-overlay.pmtiles \
 && find build/server -type f -name '*.map' -delete

FROM oven/bun:debian@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18 AS install
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production \
 && test -f node_modules/geo-tz/data/timezones-1970.geojson.geo.dat \
 && rm node_modules/geo-tz/data/timezones.geojson.geo.dat \
       node_modules/geo-tz/data/timezones.geojson.index.json \
       node_modules/geo-tz/data/timezones-now.geojson.geo.dat \
       node_modules/geo-tz/data/timezones-now.geojson.index.json \
 && rm -rf node_modules/@img/*linuxmusl* node_modules/@node-rs/*-musl

FROM node:22-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070 AS release
WORKDIR /app
COPY --from=install /app/node_modules node_modules
COPY package.json .
COPY prisma/migrations ./prisma/migrations
COPY docker/migrate.js docker/admin.js docker/healthcheck.js /app/docker/
COPY --chmod=755 docker/entrypoint.sh docker/airtrail-admin docker/airtrail-healthcheck /app/bin/
ENV PATH="${PATH}:/app/bin"
ENV BODY_SIZE_LIMIT=20M PUID=1000 PGID=1000
RUN mkdir -p /app/uploads && chown node:node /app/uploads

# No `USER`: the entrypoint fixes upload permissions as root, then drops to
# PUID:PGID before running anything else.
EXPOSE 3000/tcp
HEALTHCHECK --interval=5m --start-period=30s --start-interval=10s --retries=3 CMD ["airtrail-healthcheck"]
ENTRYPOINT ["/app/bin/entrypoint.sh"]

COPY --from=build /app/build build
# Keep the immutable data layer free of volatile /app directory metadata.
RUN ln -s /airport-overlay.pmtiles /app/build/client/airport-overlay.pmtiles
COPY --link --from=trimmed_overlay /data/airport-overlay.pmtiles /airport-overlay.pmtiles
