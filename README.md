
<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://shdrojejslhgnojzkzak.supabase.co/storage/v1/object/public/public/doc-orchestrator/logos/1771371901777-lc3cse-logo-openframe-full-dark-bg.png">
    <source media="(prefers-color-scheme: light)" srcset="https://shdrojejslhgnojzkzak.supabase.co/storage/v1/object/public/public/doc-orchestrator/logos/1771372526604-k3y1w-logo-openframe-full-light-bg.png">
    <img alt="OpenFrame" src="https://shdrojejslhgnojzkzak.supabase.co/storage/v1/object/public/public/doc-orchestrator/logos/1771372526604-k3y1w-logo-openframe-full-light-bg.png" width="400">
  </picture>
</div>

<p align="center">
  <a href="LICENSE.md"><img alt="License" src="https://img.shields.io/badge/LICENSE-FLAMINGO%20AI%20Unified%20v1.0-%23FFC109?style=for-the-badge&labelColor=white"></a>
</p>

# MeshCentral

MeshCentral is a web-based remote device management server. It gives an administrator a single browser console to see, reach, and control every managed device: browser-native remote desktop (KVM) through an embedded noVNC client, remote terminal sessions, remote file browsing, Intel AMT out-of-band hardware management, and RDP connectivity with clipboard redirection — all from one Node.js service.

The server is published to npm as `meshcentral` (version `1.1.57`) and is described in its own manifest as a "Web based remote computer management server." In the Flamingo / OpenFrame ecosystem, MeshCentral is one of the open-source components that [OpenFrame](https://openframe.ai) ([flamingo.run/openframe](https://www.flamingo.run/openframe)) integrates and automates behind a unified, AI-driven interface. Within this repository, MeshCentral is self-contained: the organization's code graph records no other repository consuming it and no upstream dependencies for it.

## Features

- **Browser-based remote desktop (KVM)** — an embedded noVNC client (`public/novnc/core`) handles RFB protocol negotiation, WebSocket transport, framebuffer decoding, and display rendering entirely in the browser.
- **Remote terminal and file access** — direct shell access and file management on managed devices.
- **Intel AMT out-of-band management** — manage, provision, and remotely redirect to AMT-capable hardware even when the OS is unresponsive.
- **RDP protocol support** — a bundled RDP stack (`rdp/`) including client-side clipboard channel redirection (`rdp/protocol/pdu/cliprdr.js`).
- **Two-factor authentication** — TOTP-based 2FA and device-group based access control.
- **Device agents** — a lightweight agent that runs on each managed endpoint and reports back to the server.
- **Command-line control** — `meshctrl.js` scripts server operations outside the browser UI.
- **Multi-server peering, messaging, and automation** — server-to-server scaling, email/SMS/chat notifications, and scriptable device bots.
- **Shared browser UI toolkit** — reusable modal, card, and icon-upload components (`public/js/ui-components.js`) used across the admin console.
- **Embedded Markdown rendering** — a bundled Marked-based compiler (`public/scripts/marked.js`) for in-app content.

## Architecture Overview

```mermaid
flowchart LR
    Admin["Administrator Browser"] --> WebUI["MeshCentral Web UI"]
    WebUI --> Service["MeshCentral Service"]
    Service --> Agent["Managed Device Agent"]
    WebUI --> Remote["Remote Session Client"]
    Remote --> RFB["noVNC RFB Session"]
    RFB --> Websock["WebSocket Transport"]
    RFB --> Decoders["Framebuffer Decoders"]
    Decoders --> Display["Browser Display Surface"]
    RFB --> Input["Keyboard and Pointer Input"]
    Input --> RFB
    WebUI --> RDP["RDP Protocol Components"]
    RDP --> Cliprdr["Clipboard Redirection"]
```

The browser-facing administrator talks to the MeshCentral service through the web UI, which in turn talks to lightweight agents installed on managed devices and brokers interactive remote-desktop and RDP sessions between the administrator's browser and those devices.

MeshCentral is indexed in the organization's code graph as a **service** (bash, javascript) that publishes the npm artifact `meshcentral` at version `1.1.57`. Coverage of the graph is currently partial, so the absence of recorded consumers or dependencies reflects what has been indexed so far, not a guarantee that none exist.

At the delivery level, the repository is built and published through automated workflows into a container image (`ghcr.io/flamingo-stack/meshcentral/meshcentral`) and a Helm chart (`oci://ghcr.io/flamingo-stack/meshcentral/helm-charts/meshcentral`, built from `charts/meshcentral`).

## Technology Stack

- **Runtime:** Node.js (`>=16.0.0`)
- **Web server:** `express`, `express-handlebars`, `express-ws`
- **Realtime transport:** `ws` (WebSockets)
- **Data storage:** `@seald-io/nedb`
- **Security:** `node-forge`, `otplib` (two-factor authentication)
- **Browser remote desktop:** an embedded noVNC client under `public/novnc/core`, covering RFB protocol state, WebSocket-compatible transport, compression utilities, cryptography (AES, DES, Diffie–Hellman, RSA), framebuffer decoders, and display/input handling
- **RDP support:** a bundled client-side RDP protocol stack under `rdp/`, including clipboard redirection
- **Markdown rendering:** a bundled Marked v14.1.3 compiler (`public/scripts/marked.js`)
- **Delivery:** container image and Helm chart published via GitHub Actions workflows

## Quick Start

MeshCentral can be started from source with Node.js, from Docker, or via the Helm chart. All three paths run the same entry point, `meshcentral.js`.

### Option A — Run From Source With Node.js

```bash
git clone https://github.com/flamingo-stack/meshcentral.git
cd meshcentral
npm install
node bin/meshcentral
```

On first run, MeshCentral generates its configuration and certificates in a data folder and starts the web server. Watch the console output for the URL it is listening on.

### Option B — Run With Docker

The repository provides `docker/Dockerfile`, a two-stage Alpine build. Build and run it locally:

```bash
docker build -t meshcentral -f docker/Dockerfile .
docker run -p 443:443 -v mesh-data:/opt/mesh/meshcentral-data meshcentral
```

The container's default command starts the server with an explicit data path:

```bash
node /opt/meshcentral/meshcentral/meshcentral.js --datapath /opt/mesh/meshcentral-data
```

### Option C — Deploy With Helm

```bash
helm install meshcentral oci://ghcr.io/flamingo-stack/meshcentral/helm-charts/meshcentral
```

The chart source lives under `charts/meshcentral` and references the same published container image.

### First Login

Once the server is running, open its address in a browser. The first account you register becomes the site administrator. Refer to your environment configuration for the exact URL and any pre-provisioned credentials — none are assumed here.

For full prerequisites, installation walkthroughs, Docker/Helm deployment details, agent enrollment, and `meshctrl` command-line usage, see the Getting Started guides linked from the documentation index below.

## Documentation

📚 See the [Documentation](./docs/README.md) for comprehensive guides.

---
<div align="center">
  Built with 💛 by the <a href="https://www.flamingo.run/about"><b>flamingo</b></a> team
</div>
