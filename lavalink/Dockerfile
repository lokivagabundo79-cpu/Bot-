# Kurogane Music - Lavalink + LavaSrc + yt-dlp standalone + Deno + Cookies
FROM alpine:3.20 AS downloader

RUN apk add --no-cache curl unzip ca-certificates

RUN curl -L \
    "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux" \
    -o /yt-dlp \
    && chmod 0755 /yt-dlp

RUN curl -L \
    "https://github.com/denoland/deno/releases/latest/download/deno-x86_64-unknown-linux-gnu.zip" \
    -o /deno.zip \
    && unzip /deno.zip -d /deno-bin \
    && chmod 0755 /deno-bin/deno

FROM ghcr.io/lavalink-devs/lavalink:4.2.2

USER root

COPY --from=downloader /yt-dlp /usr/local/bin/yt-dlp
COPY --from=downloader /deno-bin/deno /usr/local/bin/deno
COPY application.yml /opt/Lavalink/application.yml

# O cookie NÃO é salvo no Git.
# A variável YTDLP_COOKIES_B64 do Railway é decodificada a cada boot.
RUN printf '%s\n' \
  '#!/bin/sh' \
  'set -e' \
  'COOKIE_FILE=/tmp/youtube-cookies.txt' \
  'if [ -n "${YTDLP_COOKIES_B64:-}" ]; then' \
  '  printf "%s" "$YTDLP_COOKIES_B64" | base64 -d > "$COOKIE_FILE"' \
  '  chmod 600 "$COOKIE_FILE"' \
  '  echo "✅ Cookies do yt-dlp carregados."' \
  'else' \
  '  echo "⚠️ YTDLP_COOKIES_B64 não configurado."' \
  'fi' \
  'cd /opt/Lavalink' \
  'exec java -jar Lavalink.jar' \
  > /usr/local/bin/start-kurogane-lavalink \
  && chmod 0755 /usr/local/bin/start-kurogane-lavalink

ENTRYPOINT ["/usr/local/bin/start-kurogane-lavalink"]
