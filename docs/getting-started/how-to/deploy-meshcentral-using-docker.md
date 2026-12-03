# How to Deploy MeshCentral Using Docker

This guide walks a server operator through building and running the MeshCentral container image from this repository with Docker, so that the MeshCentral web interface becomes reachable without installing Node.js or npm packages directly on the host.

## Prerequisites

- A machine with Docker installed and the `docker` command available on the `PATH`.
- A local clone of this repository (`git clone https://github.com/flamingo-stack/meshcentral.git`), since the image is built from the repository's own `docker/Dockerfile` rather than pulled pre-built in this walkthrough.
- Enough disk space for two build stages: the Dockerfile's `dep-compiler` stage installs build tooling (bash, gcc, g++, jq, make, nodejs, npm, python3) on Alpine 3.24 to compile native dependencies before the runtime image is assembled.
- Network access during the build, because the `dep-compiler` stage runs `npm i --package-lock-only` and `npm ci --omit=dev` to fetch MeshCentral's dependencies (including packages the Dockerfile adds on top of `package.json`, such as `mongodb`, `modern-syslog`, `telegram`, `@mongodb-js/saslprep`, and `image-size`).
- A place on disk (or a Docker volume) you are willing to use for MeshCentral's data folder, since the container stores its configuration and database under `/opt/mesh/meshcentral-data` inside the container.
- Familiarity with basic Docker commands (`docker build`, `docker run`) is helpful but not required; every command below is given in full.

## Steps

1. Open a terminal and change into the root of your cloned `meshcentral` repository, the directory that contains the `docker/Dockerfile` file.
2. Build the container image by running `docker build -f docker/Dockerfile -t meshcentral:local .` from the repository root. Docker will execute the Dockerfile's two stages: the `dep-compiler` stage (based on `alpine:3.24`) installs build tools and runs `npm ci --omit=dev` to produce a pruned `node_modules`, and the second stage copies the built application into a fresh `alpine:3.24` runtime image that only has `bash` and `nodejs` installed.
3. Wait for the build to finish. The build output will show the `apk add` steps, the `npm i --package-lock-only` and `npm ci --omit=dev` steps, and finally the `COPY` steps that place the MeshCentral source and the `plugins/` folder into the runtime image under `/opt/meshcentral/meshcentral` and `/opt/openframe/plugins/openframe`.
4. Create or choose a directory on your host machine (or a Docker named volume) to hold MeshCentral's persistent data, since the container's default command points at `/opt/mesh/meshcentral-data` for its data path.
5. Start the container by running a command such as `docker run -d --name meshcentral -p 443:443 -v meshcentral-data:/opt/mesh/meshcentral-data meshcentral:local`, mapping whatever host port you want to the container's listening port and mounting your chosen volume at `/opt/mesh/meshcentral-data`.
6. Confirm the container is running by running `docker ps` and checking that the `meshcentral` container shows a status of "Up".
7. Follow the container's logs by running `docker logs -f meshcentral` and watch for MeshCentral's own startup messages as it initializes its database and web server inside the container.
8. Open a web browser and navigate to the host and port you mapped in step 5 to reach the MeshCentral web interface once the logs show the server has started.

## Expected Result

- `docker build` completes without an error and leaves an image tagged `meshcentral:local` (or whatever tag you chose) in `docker images`.
- `docker ps` lists a running container named `meshcentral` with the port mapping you specified.
- `docker logs -f meshcentral` shows MeshCentral's own console output as the Node.js process defined by the image's `CMD` — `node /opt/meshcentral/meshcentral/meshcentral.js --datapath /opt/mesh/meshcentral-data` — starts and begins listening.
- The MeshCentral web interface loads in your browser at the mapped address.

> The material in this repository does not show the exact first-run screen (for example, the initial administrator account creation form) that MeshCentral presents in the browser, so this guide does not describe it. Refer to your environment configuration and the server's own on-screen instructions at first login.

## Troubleshooting

- **The build fails during `npm ci --omit=dev` or `npm i --package-lock-only`:** This step requires network access and a working npm registry connection; verify your build environment can reach the registry and retry `docker build -f docker/Dockerfile -t meshcentral:local .`.
- **`docker run` exits immediately, and `docker logs meshcentral` shows the process exiting right after start:** Check that the volume path you mounted is writable, since the container runs as the non-root `node` user (uid 1000) created in the Dockerfile, and the `/opt/mesh` directory it writes to must be accessible to that user.
- **The browser cannot reach the web interface after the container shows "Up" in `docker ps`:** Double-check the `-p` port mapping you passed to `docker run` matches the port you are browsing to, and confirm with `docker ps` that the mapping was applied as expected.
- **A session-recording-related startup error appears in the logs:** The Dockerfile notes that `meshcentral.js` requires the `image-size` package at startup whenever a domain has `sessionRecording` enabled, and the runtime image has no npm available to install it after the fact; this package is already added to `package.json` during the build, so rebuilding the image from `docker/Dockerfile` is the way to pick up that dependency if it is missing.

The material available here does not describe deploying MeshCentral through the Helm chart in `charts/meshcentral` or through `docker compose`; no `docker-compose` file is present in this repository to document.
