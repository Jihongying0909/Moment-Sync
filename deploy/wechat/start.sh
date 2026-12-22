#!/bin/sh
set -eu
: "${DB_HOST:?Set DB_HOST to the internal MySQL host}"
: "${DB_USERNAME:?Missing DB_USERNAME}"
: "${DB_PASSWORD:?Missing DB_PASSWORD}"
: "${JWT_SECRET:?Missing JWT_SECRET}"
: "${UPLOAD_PUBLIC_BASE_URL:?Missing UPLOAD_PUBLIC_BASE_URL}"
exec java -XX:MaxRAMPercentage=65 -Djava.awt.headless=true -jar app.jar
