# First Steps

This page walks you through what to do right after you have a MeshCentral instance running: the first checks to perform, the configuration you will likely want to touch early, the key features worth exploring, and where to ask for help when something does not match what you expected.

It assumes you already have the server installed and reachable in a browser, following one of the installation paths described in [Introduction](./introduction.md) and [Quick Start](./quick-start.md). If you have not installed MeshCentral yet, start there, and check [Prerequisites](./prerequisites.md) first.

> **Note**
> MeshCentral is published as the `meshcentral` npm package (version `1.1.57`, see `package.json`). The service is also delivered as a container image (`ghcr.io/flamingo-stack/meshcentral/meshcentral`) and a Helm chart (`oci://ghcr.io/flamingo-stack/meshcentral/helm-charts/meshcentral`), built from the `charts/meshcentral` directory. Which delivery path applies to you determines where some of the steps below (like editing config files or checking logs) actually happen.

## The First 5 Things To Do After Installation

### 1. Confirm The Server Started And The Web UI Loads

Open the server's URL in a browser. You should reach the MeshCentral login/setup page rendered by the Express-based web server (`webserver.js`). If the page does not load:

- For a direct Node.js/npm install, check the terminal output where `meshcentral` was launched for stack traces.
- For a container or Helm deployment, check the running container's logs; the image is built from this repository and tagged `latest` per `charts/meshcentral/values.yaml`.

If you deployed with Docker or the Helm chart and have not finished that part yet, the step-by-step procedures are in [Deploy MeshCentral Using Docker](./how-to/deploy-meshcentral-using-docker.md) and [Deploy MeshCentral Using The Helm Chart](./how-to/deploy-meshcentral-using-the-helm-chart.md).

### 2. Create The First (Administrator) Account

The first account created on a fresh MeshCentral instance becomes the site administrator. Use the signup/login form on the web UI to create it. Treat the credentials you choose as sensitive: refer to your environment configuration for how secrets and initial credentials are supplied in your deployment (environment variables, mounted config, or a secrets manager), rather than relying on any default.

### 3. Review Or Create Your Server Configuration File

MeshCentral's behavior (domains, TLS, authentication options, ports) is driven by a server configuration file. If you have not reviewed yours yet, do that now — this is the single most consequential early configuration step, and it is covered in detail in [Install And Configure A MeshCentral Server](./how-to/install-and-configure-a-meshcentral-server.md). The package also ships `sample-config.json` and `sample-config-advanced.json` as starting points (declared in the `files` list of `package.json`).

### 4. Install An Agent On At Least One Device

A management server is only useful once it manages something. Add a device group in the web UI, download the generated agent, and install it on a test machine to confirm end-to-end connectivity (agent check-in, console/terminal, desktop). The full procedure is in [Install The MeshCentral Agent On A Device](./how-to/install-the-meshcentral-agent-on-a-device.md). The agent logic itself lives in `agents/meshcore.js` and `agents/meshagent.js`, with platform-specific install helpers such as `agents/meshinstall-linux.js`.

### 5. Verify Remote Session Features Work

With an agent connected, try a remote desktop session and a remote terminal session from the device's page. Remote desktop in the browser is served by the embedded noVNC client (`public/novnc/core`), and RDP-based sessions are served by the bundled RDP protocol stack under `rdp/`. If a session fails to establish, that is a good early signal to check networking (WebSocket connectivity) and TLS/certificate configuration before you roll the server out further.

Once these five steps succeed, you have a verified, minimally working MeshCentral deployment: a reachable server, an administrator account, a reviewed configuration, at least one managed device, and confirmed remote access.

## Common Initial Configuration

Beyond the signup/config file step above, a few configuration areas are worth deciding on early because they shape how the rest of the server behaves:

| Area | What To Decide | Where It Is Handled |
|---|---|---|
| Server identity and domains | Hostname, port, and (optionally) multiple domains served from one instance | Server configuration file, see [Install And Configure A MeshCentral Server](./how-to/install-and-configure-a-meshcentral-server.md) |
| TLS / certificates | Whether MeshCentral terminates TLS itself or sits behind a reverse proxy; certificate source | `certoperations.js`, `letsencrypt.js` in the repository; decided during server configuration |
| Database backend | The embedded NeDB datastore (via `@seald-io/nedb`, see `package.json`) versus an external database option supported by `db.js` | Server configuration file |
| Two-factor authentication | Whether to require 2FA for logins (TOTP via `otplib`, or WebAuthn via `webauthn.js`) | Account/domain security settings in the web UI and config file |
| Plugins | Whether to enable the plugin system and which plugins to load | `pluginHandler.js`, which reads `parent.config.settings.plugins` |
| Email and SMS notifications | Outbound mail (`meshmail.js`) and SMS (`meshsms.js`) for invitations and alerts | Server configuration file |
| Intel AMT management | Whether to enable out-of-band management of Intel AMT-capable hardware | `amtmanager.js`, `amtscanner.js`, `amtprovisioningserver.js` |

For any deployment beyond a quick trial, walk through [Install And Configure A MeshCentral Server](./how-to/install-and-configure-a-meshcentral-server.md) in full before exposing the server to real users or devices, since most of the above is set once and is awkward to change later (especially the database backend and domain layout).

If you are managing the server itself (rather than only devices through it) from the command line or automation, look at `meshctrl.js`, the command-line control client, and its companion how-to, [Manage A MeshCentral Server Using Meshctrl](./how-to/manage-a-meshcentral-server-using-meshctrl.md).

## Exploring Key Features

With the basics running, these are the areas most worth exploring next:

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

*Diagram reproduced from [`docs/reference/architecture/README.md`](../reference/architecture/README.md).*

### Device Management And Groups

Devices are organized into mesh/device groups from the web UI. This is the primary unit for granting access, applying policies, and running bulk actions, and it is the natural next thing to explore once your first agent is connected.

### Remote Desktop (noVNC)

MeshCentral embeds a noVNC-based remote desktop client under `public/novnc/`. Its architecture is documented in depth in [Novnc Core](../reference/architecture/novnc-core/novnc-core.md), with focused pages on:

- [Rfb And Websock](../reference/architecture/novnc-core/rfb-and-websock/rfb-and-websock.md) — protocol negotiation and the WebSocket transport.
- [Display And Input](../reference/architecture/novnc-core/display-and-input/display-and-input.md) — rendering and keyboard/pointer handling.
- [Compression Utils](../reference/architecture/novnc-core/compression-utils/compression-utils.md) and the [Novnc Decoders](../reference/architecture/novnc-decoders/novnc-decoders.md) family — how framebuffer updates are decoded ([Compressed And Image Decoders](../reference/architecture/novnc-decoders/compressed_and_image_decoders.md), [Direct And Area Decoders](../reference/architecture/novnc-decoders/direct_and_area_decoders.md)).
- [Crypto And Auth](../reference/architecture/novnc-core/crypto-and-auth/crypto-and-auth.md) and [Novnc Crypto](../reference/architecture/novnc-crypto/novnc-crypto.md) — the in-browser cryptography used by the client, including [Aes And Legacy](../reference/architecture/novnc-crypto/novnc-crypto/aes-and-legacy/aes-and-legacy.md), [Des](../reference/architecture/novnc-crypto/novnc-crypto/des/des.md), and [Key Exchange](../reference/architecture/novnc-crypto/novnc-crypto/key-exchange/key-exchange.md).
- Supporting utilities: [Novnc Core Utils](../reference/architecture/novnc-core-utils/novnc-core-utils.md), with [Cursor](../reference/architecture/novnc-core-utils/cursor.md) handling the remote pointer and [Event Target Mixin](../reference/architecture/novnc-core-utils/event_target_mixin.md) handling in-process event dispatch.
- [Novnc Localization](../reference/architecture/novnc-localization/novnc-localization.md) for the client's language selection and translation behavior.

### RDP-Based Sessions

Alongside noVNC, the repository bundles an RDP protocol stack under `rdp/` (see `rdp/index.js`, `rdp/protocol/`, `rdp/core/`). Clipboard redirection between the browser and the remote session is implemented in the `cliprdr` module, documented at [Rdp-Cliprdr-Pdu](../reference/architecture/rdp-cliprdr-pdu/rdp-cliprdr-pdu.md).

### Intel AMT Out-Of-Band Management

For hardware with Intel AMT, MeshCentral can manage, provision, and remotely redirect to devices even when their OS is unresponsive. Relevant server-side modules include `amtmanager.js`, `amtevents.js`, `amtscanner.js`, and `amtprovisioningserver.js`, alongside the agent-side AMT modules under `agents/modules_meshcmd/` (for example `amt-wsman.js`, `amt-redir-duk.js`, `amt-sol.js`).

### Messaging, Relays, And Scripting

- `meshmessaging.js` and `meshsms.js` handle chat-style and SMS notifications.
- `meshrelay.js`, `apprelays.js`, and `webrelayserver.js` implement the various relay paths used for remote sessions and web-app relaying.
- `meshbot.js` provides scripted/bot-driven automation against the server.

### The Web UI's Shared Components

Administrative pages reuse a shared set of browser UI building blocks (modals, cards, icon pickers) implemented in `public/js/ui-components.js` and documented in [Ui Components](../reference/architecture/ui-components/ui-components.md).

### Markdown Rendering In The UI

Where MeshCentral renders Markdown content in the browser (for example descriptive text fields), it uses a bundled Marked-based compiler, documented in [Marked Scripts](../reference/architecture/marked-scripts/marked-scripts.md). This is generated output based on upstream Marked v14.1.3 and is not meant to be hand-edited.

### Plugins

If you plan to extend the server, review `pluginHandler.js`. It loads plugins either from the database (`parent.db.getPlugins`) or from a static list in `parent.config.settings.plugins.list`, and exposes lifecycle hooks (`obj.callHook`) that plugins can implement. Treat third-party plugin sources with care: `pluginHandler.js` itself warns that downloading plugins may compromise server security.

### The Full Architecture Picture

For a complete map of how these pieces fit together — including the delivery pipeline that produces the container image and Helm chart — see [MeshCentral Repository Overview](../reference/architecture/README.md) and the generated [Ecosystem](../reference/architecture/ecosystem.md) page. According to the ecosystem graph, MeshCentral currently has no recorded upstream dependencies or downstream consumers in this organization's index (coverage is partial, so this does not rule out unindexed consumers), and it is built and published through the `release` and `test` GitHub Actions workflows into the GHCR image and OCI Helm registries shown in that page.

## Where To Get Help

MeshCentral in this organization does not use GitHub Issues or GitHub Discussions for support. Instead:

- Ask questions and discuss usage in the **OpenMSP Slack community**: [openmsp.ai](https://www.openmsp.ai/), or join directly via the [Slack invite link](https://join.slack.com/t/openmsp/shared_invite/zt-36bl7mx0h-3~U2nFH6nqHqoTPXMaHEHA).
- For background on the broader platform this server is part of, see Flamingo ([flamingo.run](https://flamingo.run)) and OpenFrame ([openframe.ai](https://openframe.ai), [flamingo.run/openframe](https://www.flamingo.run/openframe)).
- If you suspect an actual defect in this repository's code rather than a usage question, the repository's [issues](https://github.com/flamingo-stack/meshcentral/issues) and [pull requests](https://github.com/flamingo-stack/meshcentral/pulls) pages exist on GitHub, but day-to-day support and discussion happens on the Slack community above.

Before asking for help, it is usually worth having on hand: your server configuration file (with secrets redacted), the server's startup log output, and the browser console output if the problem is UI- or session-related (remote desktop, terminal).

## Continuing From Here

Once the first five steps and initial configuration are done, the natural next steps depend on your role:

- To deploy MeshCentral in a container rather than directly with Node.js/npm, follow [Deploy MeshCentral Using Docker](./how-to/deploy-meshcentral-using-docker.md).
- To deploy it on Kubernetes, follow [Deploy MeshCentral Using The Helm Chart](./how-to/deploy-meshcentral-using-the-helm-chart.md).
- To automate server administration instead of using the web UI, follow [Manage A MeshCentral Server Using Meshctrl](./how-to/manage-a-meshcentral-server-using-meshctrl.md).
- To onboard more devices, repeat the agent installation procedure in [Install The MeshCentral Agent On A Device](./how-to/install-the-meshcentral-agent-on-a-device.md).
- If you intend to modify or contribute to MeshCentral itself, move on to the development documentation: [Development Overview](../development/README.md), [Environment Setup](../development/setup/environment.md), [Local Development](../development/setup/local-development.md), [Architecture](../development/architecture/README.md), [Security](../development/security/README.md), [Testing](../development/testing/README.md), and [Contributing Guidelines](../development/contributing/guidelines.md).
