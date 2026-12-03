ic# Development

## Overview

This section of the documentation collects everything you need to work on the MeshCentral codebase: environment setup, local development workflow, architecture references, testing guidance, security practices, and contribution guidelines. MeshCentral is a JavaScript/Bash **service** that publishes the `meshcentral` npm package (currently version `1.1.57`) and ships as a container image and Helm chart for deployment.

The service is built around an Express-based web server (`express`, `express-ws`, `express-handlebars`), embeds a browser-side noVNC remote desktop client (`public/novnc/core`), includes RDP protocol components (`rdp/`), and uses `@seald-io/nedb` for its default embedded datastore. If you are new to the project, start with the [Introduction](../getting-started/introduction.md) and [Prerequisites](../getting-started/prerequisites.md) before diving into development tasks here.

> **Note:** MeshCentral does not use GitHub Issues or GitHub Discussions for coordination. Community discussion, support, and contribution conversations happen on the OpenMSP Slack community.

## Who This Section Is For

Use this Development section if you are:

- Setting up a local copy of MeshCentral to modify or extend its server, agent, or browser-side code.
- Trying to understand how the pieces of the repository (service layer, noVNC client, RDP protocol stack, UI components) fit together before changing them.
- Writing or running tests against your changes.
- Reviewing the security practices expected of contributions.
- Preparing a contribution and need to know the expected workflow and conventions.

## What's Covered

| Document | What You'll Find There |
|---|---|
| [Environment Setup](./setup/environment.md) | How to prepare a development environment for MeshCentral, including required tooling and configuration. |
| [Local Development](./setup/local-development.md) | Running MeshCentral locally while you iterate on changes. |
| [Architecture](./architecture/README.md) | How the MeshCentral service, the embedded noVNC browser client, and the RDP protocol stack are organized and interact. |
| [Testing](./testing/README.md) | How to validate changes before submitting them. |
| [Security](./security/README.md) | Security practices and considerations relevant to MeshCentral development. |
| [Contributing Guidelines](./contributing/guidelines.md) | Conventions and expectations for contributions to this repository. |

## How the Pieces Fit Together

MeshCentral combines a Node.js service with a browser-facing management UI and embedded remote-session clients. The high-level shape of the repository, as captured in the [Architecture Reference](../reference/architecture/README.md), looks like this:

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

Key areas a developer will touch most often:

- **Core service** — entry point `meshcentral.js`, plus supporting modules such as `webserver.js`, `db.js`, `meshuser.js`, `meshagent.js`, `meshrelay.js`, and `multiserver.js` at the repository root.
- **Agents** — the `agents/` directory contains agent-side code (`meshcore.js`, `meshcmd.js`, platform install scripts) that runs on managed devices.
- **AMT / Intel management** — the `amt/` directory implements Intel Active Management Technology protocol handling.
- **RDP stack** — `rdp/` contains the RDP protocol implementation, including PDU handling under `rdp/protocol/pdu/`.
- **Browser client (noVNC)** — `public/novnc/core` implements the RFB session, WebSocket transport, crypto, decoders, and display/input handling used for remote desktop sessions in the browser. See the [noVNC Core reference](../reference/architecture/novnc-core/novnc-core.md) for a deeper breakdown.
- **Shared UI components** — `public/js/ui-components.js` provides reusable modal, card, and icon-selection components used across management pages.
- **Charts and delivery** — `charts/meshcentral` holds the Helm chart used to deploy the published container image.

For the full module-by-module breakdown — including the decoder pipeline, crypto primitives, localization, and the Marked Markdown bundle used for rendering — see the [Architecture](./architecture/README.md) document and the deeper [Architecture Reference](../reference/architecture/README.md) and [Ecosystem Reference](../reference/architecture/ecosystem.md).

## Quick Navigation

Use this guide to jump to the right document depending on what you're trying to do:

```mermaid
flowchart TD
    Start["I want to..."] --> Setup["Set up my environment"]
    Start --> Run["Run MeshCentral locally"]
    Start --> Understand["Understand the architecture"]
    Start --> Test["Test my changes"]
    Start --> Secure["Follow security practices"]
    Start --> Contribute["Submit a contribution"]

    Setup --> SetupDoc["setup/environment.md"]
    Run --> RunDoc["setup/local-development.md"]
    Understand --> ArchDoc["architecture/README.md"]
    Test --> TestDoc["testing/README.md"]
    Secure --> SecDoc["security/README.md"]
    Contribute --> ContribDoc["contributing/guidelines.md"]
```

| If you want to... | Go to |
|---|---|
| Prepare your machine with the tools MeshCentral needs | [Environment Setup](./setup/environment.md) |
| Run the service locally while developing | [Local Development](./setup/local-development.md) |
| Learn how the service, noVNC client, and RDP stack are structured | [Architecture](./architecture/README.md) |
| Run or write tests | [Testing](./testing/README.md) |
| Review security-relevant practices before contributing | [Security](./security/README.md) |
| Follow the expected contribution workflow and conventions | [Contributing Guidelines](./contributing/guidelines.md) |
| Install and configure a standalone MeshCentral server | [Install and Configure a MeshCentral Server](../getting-started/how-to/install-and-configure-a-meshcentral-server.md) |
| Deploy MeshCentral with Docker | [Deploy MeshCentral Using Docker](../getting-started/how-to/deploy-meshcentral-using-docker.md) |
| Deploy MeshCentral with the Helm chart | [Deploy MeshCentral Using the Helm Chart](../getting-started/how-to/deploy-meshcentral-using-the-helm-chart.md) |
| Install the MeshCentral agent on a device | [Install the MeshCentral Agent on a Device](../getting-started/how-to/install-the-meshcentral-agent-on-a-device.md) |
| Manage a server from the command line | [Manage a MeshCentral Server Using Meshctrl](../getting-started/how-to/manage-a-meshcentral-server-using-meshctrl.md) |

## Relationship to Getting Started

If you have not yet installed or run MeshCentral at all, the [Getting Started](../getting-started/introduction.md) section — starting with [Prerequisites](../getting-started/prerequisites.md), the [Quick Start](../getting-started/quick-start.md), and [First Steps](../getting-started/first-steps.md) — walks through running the published package before you start modifying source. The Development section assumes you are working from a clone of this repository rather than the published `meshcentral` npm package alone.

To clone the repository for development:

```bash
git clone https://github.com/flamingo-stack/meshcentral.git
cd meshcentral
```

The package's `engines` field requires Node.js `>=16.0.0`, and the project is published to npm as `meshcentral` (see `package.json`). The service's primary dependencies include `express`, `express-ws`, `express-handlebars`, `cookie-session`, `ws`, `node-forge`, `otplib`, `@seald-io/nedb`, `multiparty`, `archiver`, `cbor`, and `yauzl` — all declared in the root `package.json`.

## Delivery Pipeline Context

Beyond local development, MeshCentral's CI builds and publishes two artifacts on every release: a container image (`ghcr.io/flamingo-stack/meshcentral/meshcentral`) and a Helm chart (`oci://ghcr.io/flamingo-stack/meshcentral/helm-charts/meshcentral`), sourced from `charts/meshcentral`. Understanding this pipeline is useful context when your development changes need to flow through to a deployed environment, and it is described in more depth in the [Architecture Reference](../reference/architecture/README.md) under "Delivery Architecture."

```mermaid
flowchart TD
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

> **Note:** The repository graph currently records no upstream dependencies on other internal repositories and no downstream consumers of the `meshcentral` npm package. Coverage of the graph is partial, so this should be read as "none currently recorded," not as proof that nothing depends on it.

## Getting Help

Since this project does not use GitHub Issues or Discussions, development questions, proposals, and troubleshooting should go through the OpenMSP Slack community rather than the repository's issue tracker.
