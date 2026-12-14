FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends ngspice openfoam && rm -rf /var/lib/apt/lists/*
ENV WM_PROJECT_DIR=/usr/share/openfoam
USER 65534:65534
WORKDIR /tmp
