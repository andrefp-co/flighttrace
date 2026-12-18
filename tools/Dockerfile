FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0
# Keep Debian signature verification enabled. An unavailable version blocks the build.
RUN apt-get update && apt-get install -y --no-install-recommends \
    ngspice=44.2+ds-1 openfoam=1912.200626-3 \
    && rm -rf /var/lib/apt/lists/*
ENV WM_PROJECT_DIR=/usr/share/openfoam
USER 65534:65534
WORKDIR /tmp
