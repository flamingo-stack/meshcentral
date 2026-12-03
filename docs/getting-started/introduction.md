## What Is MeshCentral

MeshCentral is a web-based remote device management server. It lets an administrator manage, monitor, and remotely control a fleet of computers from a single browser-based console, without installing a dedicated desktop management application. The server is published to npm as `meshcentral` (version `1.1.57`) and runs as a standalone Node.js service, described in its own `package.json` as a "Web based remote computer management server."

In the Flamingo / OpenFrame ecosystem, MeshCentral is one of the open-source components that [OpenFrame](https://openframe.ai) ([flamingo.run/openframe](https://www.flamingo.run/openframe)) integrates and automates behind a unified, AI-driven interface. Within this repository, however, MeshCentral is a self-contained service: it is not recorded as depending on, or being depended on by, any other repository in the organization's code graph.

## Elevator Pitch

MeshCentral gives a team one browser tab to see, reach, and control every managed device it administers:

- Remote desktop (KVM) sessions into managed machines, rendered in-browser through an embedded noVNC client (see `public/novnc/core`).
- Remote terminal sessions for command-line access.
- Remote file browsing and transfer.
- Intel Active Management Technology (AMT) support for out-of-band, hardware-level management even when the operating system is unresponsive (`amt/`, `amtmanager.js`, `amtscanner.js`, `amtprovisioningserver.js`).
- RDP (Remote Desktop Protocol) connectivity via the bundled `rdp/` protocol stack, including clipboard redirection (`rdp/protocol/pdu/cliprdr.js`).
- Two-factor authentication (via `otplib`) and device-group based access control.
- A lightweight agent (`agents/meshcore.js`, `agents/meshagent.js`) that runs on each managed endpoint and reports back to the server.
- A command-line control tool, `meshctrl.js`, for scripting server operations outside the browser UI.

## Key Features and Benefits

| Area | What It Provides |
|---|---|
| Remote Desktop | Browser-native VNC-based remote control through the embedded noVNC client (`public/novnc/core/rfb.js`, `public/novnc/core/websock.js`) |
| Remote Terminal & Files | Direct shell access and file management on managed devices (`meshrelay.js`, `meshdevicefile.js`) |
| Intel AMT | Out-of-band hardware management, bare-metal activation, and MPS (Management Presence Server) connectivity (`mpsserver.js`, `amtevents.js`, `amtscript.js`) |
| RDP Support | Windows Remote Desktop Protocol sessions with clipboard redirection, documented in [RDP CLIPRDR PDU](../reference/architecture/rdp-cliprdr-pdu/rdp-cliprdr-pdu.md) |
| Multi-Server | Server-to-server peering for scaled deployments (`multiserver.js`) |
| Messaging & Notification | Email (`meshmail.js`), SMS (`meshsms.js`), and chat-style messaging (`meshmessaging.js`) to reach administrators |
| Automation | Scriptable device actions and bots (`meshbot.js`) |
| Security | Cookie-based sessions, OTP two-factor auth, and certificate operations (`certoperations.js`, `webauthn.js`) |
| Web UI Toolkit | Reusable browser components — modals, cards, icon pickers — documented in [UI Components](../reference/architecture/ui-components/ui-components.md) |
| Markdown Rendering | An embedded Markdown compiler for in-app documentation and messages, documented in [Marked Scripts](../reference/architecture/marked-scripts/marked-scripts.md) |

MeshCentral stores its data with `@seald-io/nedb`, serves its web application with `express` and `express-handlebars`, and communicates over WebSockets via `ws` and `express-ws` — all declared in `package.json`.

## Target Audience

MeshCentral is built for people who need to manage computers they do not sit in front of:

- **IT administrators and MSP technicians** who remotely support laptops, desktops, and servers across one or more organizations.
- **Operators of OpenFrame-based MSP environments** who need MeshCentral's remote management and AMT capabilities as part of a broader automated IT support stack.
- **Self-hosters and platform engineers** who want to deploy and operate their own remote-management server, whether directly from the npm package, as a container image, or via the Helm chart.
- **Contributors and integrators** extending MeshCentral's plugin system (`pluginHandler.js`, `plugins/`) or embedding components such as the noVNC client or the RDP stack in other tooling.

## Quick Overview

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

The browser-facing administrator talks to the MeshCentral service through the web UI. The service in turn talks to lightweight agents installed on managed devices, and brokers interactive remote-desktop and RDP sessions between the administrator's browser and those devices. A full architectural breakdown of these pieces — including the noVNC core, decoders, crypto layer, and RDP components — lives in the [Architecture Overview](../reference/architecture/README.md) and the repository's [Ecosystem](../reference/architecture/ecosystem.md) reference.

At the delivery level, the repository publishes a container image to `ghcr.io/flamingo-stack/meshcentral/meshcentral` and a Helm chart to `oci://ghcr.io/flamingo-stack/meshcentral/helm-charts/meshcentral`, built from the chart source under `charts/meshcentral`.

## Getting Started From Here

Once you have the lay of the land, the rest of the getting-started material walks through installing and running MeshCentral:

- [Prerequisites](./prerequisites.md) — what you need before installing or deploying MeshCentral.
- [Quick Start](./quick-start.md) — the fastest path to a running instance.
- [First Steps](./first-steps.md) — what to do once the server is up.
- [Install and Configure a MeshCentral Server](./how-to/install-and-configure-a-meshcentral-server.md) — a full manual installation walkthrough.
- [Deploy MeshCentral Using Docker](./how-to/deploy-meshcentral-using-docker.md) — running the published container image.
- [Deploy MeshCentral Using the Helm Chart](./how-to/deploy-meshcentral-using-the-helm-chart.md) — deploying to Kubernetes.
- [Install the MeshCentral Agent on a Device](./how-to/install-the-meshcentral-agent-on-a-device.md) — enrolling a managed endpoint.
- [Manage a MeshCentral Server Using meshctrl](./how-to/manage-a-meshcentral-server-using-meshctrl.md) — scripting server administration from the command line.

For deeper technical material, see the [Development Overview](../development/README.md), the [Architecture Reference](../reference/architecture/README.md), and the [Local Development Setup](../development/setup/local-development.md) and [Environment Setup](../development/setup/environment.md) guides. Security practices are covered in [Security](../development/security/README.md), and testing conventions in [Testing](../development/testing/README.md). If you plan to contribute code, read the [Contributing Guidelines](../development/contributing/guidelines.md) first.

> This repository does not use GitHub Issues or GitHub Discussions for community support. Discussion happens on the [OpenMSP Slack community](https://www.openmsp.ai/).

## License

This repository ships two license files. `package.json` declares the npm package license as `Apache-2.0`, and the repository's `LICENSE` file is the full text of the **Apache License, Version 2.0** (copyright 2017-2025 Intel Corporation).

The repository also includes a `LICENSE.md` file, **"The Flamingo AI Unified License v1.0"** (copyright 2025 Flamingo AI, Inc.), which governs Flamingo AI's own contributions across its products and explicitly lists "MeshCentral Agent — Apache-2.0" as an upstream component retained under its original license in its appendix.

Review both files in the repository root to understand which terms apply to the portion of the code you are using.
