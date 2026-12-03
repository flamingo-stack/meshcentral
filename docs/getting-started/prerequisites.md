
# Prerequisites

This page lists what you need installed, configured, and accessible before you set up MeshCentral from the `flamingo-stack/meshcentral` repository. Complete this checklist before following [Introduction](./introduction.md), [Quick Start](./quick-start.md), or any of the How-To guides.

> MeshCentral is published as the npm package `meshcentral` (version `1.1.57`). The repository builds a container image (`ghcr.io/flamingo-stack/meshcentral/meshcentral`) and a Helm chart (`oci://ghcr.io/flamingo-stack/meshcentral/helm-charts/meshcentral`) from `charts/meshcentral`. Choose the installation path — Node.js/npm, Docker, or Helm — that matches how you intend to run the server, and only install the prerequisites for that path.

## Required Software And Versions

| Software | Required Version | Why It Is Needed | Required For |
|---|---|---|---|
| Node.js | `>= 16.0.0` (per `package.json` `engines.node`) | Runs the MeshCentral service (`meshcentral.js`) and the `bin/meshcentral` CLI entry point | npm install / direct server install |
| npm | Bundled with Node.js | Installs the `meshcentral` package and its dependencies declared in `package.json` | npm install |
| Docker | Recent stable release | Builds/runs the image defined in `docker/Dockerfile` (multi-stage Alpine build) | Docker deployment |
| Alpine-compatible build tooling (`bash`, `gcc`, `g++`, `jq`, `make`, `nodejs`, `npm`, `python3`, `tzdata`) | As pinned in `docker/Dockerfile` stage 1 (`alpine:3.24`) | Compiles native dependencies during the `dep-compiler` image stage | Docker image build only (handled inside the Dockerfile; not needed on the host) |
| Helm | Recent stable release compatible with OCI chart registries | Installs the chart `oci://ghcr.io/flamingo-stack/meshcentral/helm-charts/meshcentral` | Helm chart deployment |
| Kubernetes cluster | Any version supported by your Helm client | Runs the chart in `charts/meshcentral` | Helm chart deployment |
| git | Any recent version | Clones the repository | All paths |

> The Docker image is built in two stages: `dep-compiler` (Alpine 3.24, with `bash gcc g++ jq make nodejs npm python3 tzdata`) compiles dependencies with `npm ci --omit=dev`, and the runtime stage (also Alpine 3.24, to keep native-module ABI compatible) installs only `bash nodejs`. You do not need to replicate this toolchain yourself unless you are building the image locally — Docker handles it.

### Key npm Dependencies (from `package.json`)

These are installed automatically by `npm install`; listed here so you know what the server depends on:

| Package | Pinned Version |
|---|---|
| `express` | 4.22.3 |
| `express-ws` | 5.0.2 |
| `express-handlebars` | 7.1.3 |
| `ws` | 8.23.1 |
| `@seald-io/nedb` | 4.1.2 |
| `body-parser` | 1.20.9 |
| `node-forge` | 1.4.3 |
| `otplib` | 12.0.1 |
| `archiver` | 7.0.1 |
| `cbor` | 5.2.0 |
| `compression` | 1.8.2 |
| `cookie-session` | 2.1.1 |
| `multiparty` | 4.3.0 |
| `yauzl` | 2.10.0 |
| `minimist` | 1.2.8 |
| `ipcheck` | 0.1.0 |
| `ua-client-hints-js` | 0.1.2 |
| `ua-parser-js` | 1.0.40 |

> The Docker build additionally injects optional dependencies (`modern-syslog`, `telegram`, `mongodb`, `@mongodb-js/saslprep`, `image-size`) into `package.json` before `npm ci`, because `meshcentral.js` requires `image-size` at startup whenever a domain has session recording enabled, and the runtime image ships without npm. If you install via plain `npm install` outside Docker and plan to use session recording or a MongoDB-backed database, install these packages yourself.

## System Requirements

| Resource | Minimum Guidance |
|---|---|
| Operating System | Linux (the shipped Docker image is Alpine-based); Node.js also runs on other platforms supported by Node.js 16+ |
| Architecture | Any architecture supported by your Node.js/Alpine distribution |
| Disk | Enough free space for the MeshCentral data path (`meshcentral-data`), agent binaries, and uploaded files/recordings |
| Network | Outbound internet access to fetch npm packages and container/Helm artifacts; inbound access on the port(s) you configure for the web/agent interface |
| Persistent storage | A writable data directory is required; the container image uses `--datapath /opt/mesh/meshcentral-data` and defines `MESH_INSTALL_DIR`, `MESH_DIR`, and `MESH_TEMP_DIR` |

> Review [Install and Configure a MeshCentral Server](./how-to/install-and-configure-a-meshcentral-server.md) for configuration-file-level sizing and storage decisions once software prerequisites are satisfied.

## Account And Access Requirements

| Requirement | Purpose |
|---|---|
| GitHub access to `https://github.com/flamingo-stack/meshcentral` | Clone the repository source |
| Container registry pull access to `ghcr.io/flamingo-stack/meshcentral/meshcentral` | Pull the published Docker image, if using the Docker path |
| OCI registry pull access to `oci://ghcr.io/flamingo-stack/meshcentral/helm-charts/meshcentral` | Pull the Helm chart, if using the Helm path |
| Administrative access to the target host or Kubernetes namespace | Install software, open ports, and manage the running MeshCentral process or pod |
| OpenMSP Slack community access (optional, for support) | MeshCentral/OpenFrame-related questions are handled on OpenMSP Slack rather than GitHub Issues — see https://www.openmsp.ai/ |

> This repository does not use GitHub Issues or GitHub Discussions. For questions or help, use the OpenMSP Slack community instead.

No MeshCentral application login/credentials are created until the server is installed and configured for the first time. Refer to your environment configuration for any account details specific to your deployment.

## Environment Variables

The container build and runtime defined in `docker/Dockerfile` use the following environment variables:

| Variable | Default (from `docker/Dockerfile`) | Purpose |
|---|---|---|
| `MESH_INSTALL_DIR` | `/opt/meshcentral` | Directory where the MeshCentral source and dependencies are installed inside the image |
| `MESH_DIR` | `/opt/mesh` | Base directory for the MeshCentral data path at runtime |
| `MESH_TEMP_DIR` | `/opt/openframe` | Directory holding OpenFrame plugins copied into the image; deliberately not `/tmp` so an `emptyDir` mount does not shadow the baked-in plugins |

These three variables are declared with `ARG` and then promoted with `ENV` in `docker/Dockerfile`, so they are available both at image build time and inside the running container. If you build or run the image yourself, you can override them at build time (`--build-arg`) or at container run time (`-e`), but the defaults above match what the shipped image expects, including the `--datapath /opt/mesh/meshcentral-data` argument passed to the `CMD`.

> Additional runtime configuration (listening ports, TLS, database backend, session recording, etc.) is set through MeshCentral's own configuration file rather than environment variables — see [Install and Configure a MeshCentral Server](./how-to/install-and-configure-a-meshcentral-server.md).

## Verification Commands

Run these checks before proceeding, choosing the ones relevant to your installation path.

### Node.js / npm Path

```bash
node --version
npm --version
```

Confirm the reported Node.js version satisfies `>= 16.0.0` as declared in `package.json`.

```bash
git --version
git clone https://github.com/flamingo-stack/meshcentral.git
cd meshcentral
npm install
```

A successful `npm install` confirms your Node.js/npm toolchain can resolve the dependencies pinned in `package.json` (for example `express@4.22.3`, `ws@8.23.1`, `node-forge@1.4.3`).

```bash
node bin/meshcentral
```

Starting the server this way exercises the same entry point declared under `bin` in `package.json` (`bin/meshcentral`, which requires `meshcentral.js`).

### Docker Path

```bash
docker --version
docker pull ghcr.io/flamingo-stack/meshcentral/meshcentral
```

A successful pull confirms registry access and that Docker is functional. To build the image locally instead of pulling it, use the repository's `docker/Dockerfile`:

```bash
docker build -f docker/Dockerfile -t meshcentral-local .
```

### Helm Path

```bash
helm version
kubectl version --client
helm show chart oci://ghcr.io/flamingo-stack/meshcentral/helm-charts/meshcentral
```

A successful `helm show chart` confirms OCI registry access and that your Helm client can resolve the published chart.

### Cluster Access (Helm Path Only)

```bash
kubectl cluster-info
kubectl auth can-i create deployments --namespace <your-namespace>
```

Confirm you have a reachable cluster and sufficient permissions in the target namespace before deploying.

---

Once every relevant verification command above succeeds, continue to [Quick Start](./quick-start.md) or go directly to a specific installation method: [Install and Configure a MeshCentral Server](./how-to/install-and-configure-a-meshcentral-server.md), [Deploy MeshCentral Using Docker](./how-to/deploy-meshcentral-using-docker.md), or [Deploy MeshCentral Using the Helm Chart](./how-to/deploy-meshcentral-using-the-helm-chart.md).
