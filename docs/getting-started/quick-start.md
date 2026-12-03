
# Quick Start

This guide gets you from zero to a running MeshCentral server in a few minutes, using the method that best matches your environment: Docker, Helm, or a direct npm install. It then walks through a minimal "Hello World" check — signing in to the web console and confirming the server is healthy — and points you to the deeper how-to guides for real deployments.

> **Scope:** MeshCentral is a **service** published as the npm package `meshcentral` (version `1.1.57`). It ships a web-based remote management console, an embedded noVNC remote-desktop client, RDP protocol support, and device agents, all from this single repository.

## Before You Start

You need one of the following, depending on which path below you pick:

| Path | Requirement |
|---|---|
| npm / CLI | Node.js `>=16.0.0` (per the `engines` field in `package.json`) |
| Docker | A container runtime able to build or pull `ghcr.io/flamingo-stack/meshcentral/meshcentral` |
| Helm | A Kubernetes cluster and Helm, able to pull `oci://ghcr.io/flamingo-stack/meshcentral/helm-charts/meshcentral` |

For a full breakdown of prerequisites, see [Prerequisites](./prerequisites.md). For background on what MeshCentral is and how it fits the broader Flamingo/OpenFrame ecosystem, see [Introduction](./introduction.md).

## TL;DR: 5-Minute Setup

Pick the path that matches how you want to run the server. All three ultimately start the same entry point, `meshcentral.js`.

### Option A — Run From Source With Node.js

Clone the repository and install dependencies declared in `package.json`:

```bash
git clone https://github.com/flamingo-stack/meshcentral.git
cd meshcentral
npm install
```

Start the server using the bundled CLI wrapper at `bin/meshcentral`, which simply requires `meshcentral.js`:

```bash
node bin/meshcentral
```

On first run, MeshCentral generates its configuration and certificates in a data folder and starts the web server. Watch the console output for the URL it is listening on.

> If you installed the package globally or via `npm link`, the same entry point is also exposed as the `meshcentral` binary, per the `bin` field in `package.json`.

### Option B — Run With Docker

The repository provides `docker/Dockerfile`, a two-stage Alpine build: a `dep-compiler` stage that installs dependencies (including optional ones such as `mongodb` and `image-size` added at build time), and a runtime stage that copies the built application into a minimal Node.js/Alpine image.

Build and run locally:

```bash
docker build -t meshcentral -f docker/Dockerfile .
docker run -p 443:443 -v mesh-data:/opt/mesh/meshcentral-data meshcentral
```

The container's default command starts the server with an explicit data path:

```bash
node /opt/meshcentral/meshcentral/meshcentral.js --datapath /opt/mesh/meshcentral-data
```

Published images are also available from the release pipeline at `ghcr.io/flamingo-stack/meshcentral/meshcentral`. For a complete Docker walkthrough (environment variables, volumes, TLS), see [Deploy MeshCentral Using Docker](./how-to/deploy-meshcentral-using-docker.md).

### Option C — Deploy With Helm

For Kubernetes, the Helm chart under `charts/meshcentral` references the same container image (`ghcr.io/flamingo-stack/meshcentral/meshcentral`, per `charts/meshcentral/values.yaml`) and is published as an OCI chart:

```bash
helm install meshcentral oci://ghcr.io/flamingo-stack/meshcentral/helm-charts/meshcentral
```

See [Deploy MeshCentral Using the Helm Chart](./how-to/deploy-meshcentral-using-the-helm-chart.md) for values you will typically want to override (storage, ingress, and TLS settings).

```mermaid
flowchart LR
    Source["MeshCentral Source"] --> Test["Test Workflow"]
    Source --> Release["Release Workflow"]
    Test --> Image["Container Image"]
    Release --> Image
    Release --> Chart["Helm Chart"]
    Image --> Registry["GHCR Image Registry"]
    Chart --> OCI["OCI Helm Registry"]
    Registry --> Runtime["Container Deployment"]
    OCI --> Runtime
```

> **Note:** This repository publishes the `meshcentral` npm package and its container/Helm delivery artifacts; the ecosystem graph currently records no other repository consuming it and no upstream dependencies, and coverage is partial, so this should be read as "nothing recorded yet," not "nothing depends on it."

## Basic "Hello World" Example

Once the server is running (by any of the three options above), the simplest end-to-end check is: open the web console, create the first account, and confirm the service answers.

1. **Open the console.** Point your browser at the host and port MeshCentral is listening on (the console prints this at startup; by default it serves over HTTPS).
2. **Create the first account.** The first user to register on a fresh MeshCentral instance becomes the site administrator. Refer to your environment configuration for the exact URL and any pre-provisioned credentials — this guide does not assume any default login.
3. **Confirm the service is alive.** The web UI itself (`MeshCentral Web UI` in the architecture diagram below) is served by the same Node.js process that accepts agent connections, so a successful login is the simplest "it works" signal.

```mermaid
flowchart LR
    Admin["Administrator Browser"] --> WebUI["MeshCentral Web UI"]
    WebUI --> Service["MeshCentral Service"]
    Service --> Agent["Managed Device Agent"]
    WebUI --> Remote["Remote Session Client"]
    Remote --> RFB["noVNC RFB Session"]
```

### Minimal Node.js Smoke Test

If you only want to confirm the package resolves and the entry point loads without touching a browser, run the CLI wrapper directly, which is exactly what `bin/meshcentral` does:

```javascript
// Equivalent of bin/meshcentral
require("../meshcentral.js");
```

```bash
node bin/meshcentral
```

A healthy start prints server initialization logs to the console and keeps the process running (it does not exit). Stopping it with `Ctrl+C` is the expected way to shut the server down in this quick-start context.

## Expected Output / Results

| Step | What You Should See |
|---|---|
| `npm install` | Dependencies from `package.json` (`express`, `ws`, `node-forge`, `@seald-io/nedb`, and others) install without errors. |
| `node bin/meshcentral` | Console log lines showing the server initializing its data store, generating or loading certificates, and reporting the address/port it is listening on. |
| `docker run ...` | The same startup log lines, now emitted from inside the container, with the explicit `--datapath /opt/mesh/meshcentral-data` argument baked into the image's `CMD`. |
| First browser load | A login/registration page; the first registered account becomes the administrator. |
| `helm install ...` | A Helm release reporting `STATUS: deployed`, with a pod running the `ghcr.io/flamingo-stack/meshcentral/meshcentral` image. |

If the process exits immediately instead of staying up, check that the Node.js version satisfies `>=16.0.0` and that the data directory (for Docker, the `/opt/mesh/meshcentral-data` volume) is writable.

## Core Modules You'll Interact With

A fresh install already includes several browser-facing modules documented in the architecture reference, which are useful to know about once your server is running:

- **noVNC core** (`public/novnc/core`) — the browser-side remote desktop engine: RFB protocol, WebSocket transport, crypto, decoders, and display rendering.
- **RDP clipboard redirection** (`rdp/protocol/pdu/cliprdr.js`) — client-side clipboard channel support for RDP sessions.
- **UI components** (`public/js/ui-components.js`) — shared modal, card, and icon-upload components used across the admin console.
- **Marked scripts** (`public/scripts/marked.js`) — the bundled Markdown renderer used for in-app content.

See [Reference Architecture](../reference/architecture/README.md) for the full breakdown of these modules and how they connect.

## Next Steps

Once your server is up and you have logged in for the first time:

- Walk through [First Steps](./first-steps.md) to configure your instance beyond the defaults.
- Follow [Install and Configure a MeshCentral Server](./how-to/install-and-configure-a-meshcentral-server.md) for a production-oriented setup.
- If you used the quick Docker command above, read [Deploy MeshCentral Using Docker](./how-to/deploy-meshcentral-using-docker.md) for volumes, environment variables, and TLS options.
- For Kubernetes, see [Deploy MeshCentral Using the Helm Chart](./how-to/deploy-meshcentral-using-the-helm-chart.md) for chart values worth overriding.
- To bring a managed device under control, see [Install the MeshCentral Agent on a Device](./how-to/install-the-meshcentral-agent-on-a-device.md).
- To manage the server from the command line instead of the browser, see [Manage a MeshCentral Server Using MeshCtrl](./how-to/manage-a-meshcentral-server-using-meshctrl.md).
- To understand how the pieces fit together, read [Reference Architecture](../reference/architecture/README.md) and the generated [Ecosystem](../reference/architecture/ecosystem.md) overview.
- If you plan to contribute code, start with [Development Overview](../development/README.md), then [Environment Setup](../development/setup/environment.md), [Local Development](../development/setup/local-development.md), and the [Contributing Guidelines](../development/contributing/guidelines.md).
- Review [Security](../development/security/README.md) and [Testing](../development/testing/README.md) before deploying beyond a local trial.

> Questions or discussion happen in the OpenMSP Slack community rather than GitHub Issues or Discussions for this repository.
