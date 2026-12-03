
# Local Development

This guide walks through cloning `flamingo-stack/meshcentral`, installing dependencies, running the server locally, enabling automatic restarts while iterating, and attaching a debugger. MeshCentral is a Node.js/Express **service** (see [the ecosystem reference](../../reference/architecture/ecosystem.md)) that publishes the `meshcentral` npm package (version `1.1.57`) and ships an embedded noVNC remote-desktop client, RDP protocol components, and a web management UI. It has no recorded upstream dependencies or downstream consumers in the organization's code graph — it is a self-contained entry point.

> **Note:** The repository currently ships no `cliFiles`, `shellScripts`, or `dockerComposeFiles` according to verified repository facts. Local development is driven directly through `npm` and the Node.js CLI entry points described below.

## Prerequisites

Before you start, confirm your toolchain matches what the package manifest expects:

| Requirement | Source | Detail |
|---|---|---|
| Node.js | `package.json` → `engines.node` | `>=16.0.0` |
| npm | bundled with Node.js | Used for install and dependency management |
| git | — | To clone the repository |

For a broader walkthrough of account setup and required accounts/tools across the organization, see [Prerequisites](../../getting-started/prerequisites.md) and [Introduction](../../getting-started/introduction.md).

## Clone and Setup

Clone the repository from its canonical location:

```bash
git clone https://github.com/flamingo-stack/meshcentral.git
cd meshcentral
```

Install dependencies declared in `package.json`:

```bash
npm install
```

The `dependencies` block in `package.json` includes the core runtime stack used by the service — `express` (4.22.3), `express-ws` (5.0.2), `express-handlebars` (7.1.3), `body-parser`, `compression`, `cookie-session`, `ws` (8.23.1), `@seald-io/nedb` (the embedded datastore), `node-forge`, `otplib` (two-factor auth), `archiver`, `cbor`, `multiparty`, `yauzl`, and others. There are no `devDependencies` declared in `package.json`, so a plain `npm install` is sufficient to get a working tree — no separate dev-dependency install step is required.

> The container build (`docker/Dockerfile`) additionally injects `modern-syslog`, `telegram`, `mongodb`, `@mongodb-js/saslprep`, and `image-size` into `package.json` at build time before running `npm ci --omit=dev`. These are optional/runtime extras pulled in only for the container image and are not required for a bare local development loop — mention them only if you need MongoDB-backed storage or session recording locally.

## Running Locally

MeshCentral's `package.json` declares `main: meshcentral.js` and exposes a `bin` entry point:

```json
"bin": {
  "meshcentral": "bin/meshcentral"
}
```

`bin/meshcentral` is a thin shebang wrapper:

```javascript
#! /usr/bin/env node
require("../meshcentral.js");
```

To start the server directly from a cloned checkout, run the entry point with Node.js from the repository root:

```bash
node meshcentral.js
```

On first run, MeshCentral will generate its configuration and data directory alongside the source tree. The server listens for HTTPS/WebSocket connections and serves the admin web UI, the agent download/check-in endpoints, and the embedded noVNC and RDP remote session relays described in [the architecture overview](../../reference/architecture/README.md).

To point the server at an explicit data directory (as the container image does), pass `--datapath`:

```bash
node meshcentral.js --datapath ./meshcentral-data
```

This mirrors the production container entrypoint defined in `docker/Dockerfile`:

```dockerfile
CMD ["node", "/opt/meshcentral/meshcentral/meshcentral.js", "--datapath", "/opt/mesh/meshcentral-data"]
```

If you prefer to validate your local changes the same way the container image is built, you can also build and run the Docker image from `docker/Dockerfile` — see [Deploy MeshCentral Using Docker](../../getting-started/how-to/deploy-meshcentral-using-docker.md) for that flow. For a from-scratch narrative of installing and configuring a standalone server, see [Install and Configure a MeshCentral Server](../../getting-started/how-to/install-and-configure-a-meshcentral-server.md). If you are deploying into Kubernetes rather than running bare-metal, the chart in `charts/meshcentral` consumes the same container image (`ghcr.io/flamingo-stack/meshcentral/meshcentral`) — see [Deploy MeshCentral Using the Helm Chart](../../getting-started/how-to/deploy-meshcentral-using-the-helm-chart.md).

Once the server is running, a managed device agent can be installed against it to exercise the full remote-management flow; see [Install the MeshCentral Agent on a Device](../../getting-started/how-to/install-the-meshcentral-agent-on-a-device.md). The bundled command-line tool `meshctrl.js` can also be used to script against a running server — see [Manage a MeshCentral Server Using MeshCtrl](../../getting-started/how-to/manage-a-meshcentral-server-using-meshctrl.md).

### Quick Reference

```bash
git clone https://github.com/flamingo-stack/meshcentral.git
cd meshcentral
npm install
node meshcentral.js
```

For the very first run end-to-end (account creation, initial login), see [Quick Start](../../getting-started/quick-start.md) and [First Steps](../../getting-started/first-steps.md).

## Hot Reload / Watch Mode

No `nodemon`, file-watcher, or hot-module-reload tooling is declared in `package.json` (there is no `devDependencies` section at all), and no watch script is defined. MeshCentral's own update mechanism (`obj.performSelfUpdate` style logic referenced across the codebase) is designed for production self-updates from npm, not for a local edit-reload loop.

For a local inner-development loop, two options are available without adding new tooling:

1. **Manual restart.** Stop the process (`Ctrl+C`) and re-run `node meshcentral.js` after each change. For a service with a single Node.js entry point and no bundler, this is the most predictable option and the one path guaranteed to work with the manifest as published.
2. **`node --watch`.** If your local Node.js version supports the built-in `--watch` flag (Node.js 18.11+), you can start the server with:

   ```bash
   node --watch meshcentral.js
   ```

   This is a Node.js runtime feature rather than a project-provided script, so behavior (including how it handles the large `public/` and `agents/` trees) is not validated by this repository's own tooling — treat it as a convenience, and fall back to a manual restart if file-watching misbehaves on the generated/minified assets under `public/scripts/`.

Because the front-end assets under `public/scripts/` (for example `meshcentral.js`'s companion `meshcentral-min.js`, `marked.js`/`marked-min.js`, `bootstrap.js`/`bootstrap-min.js`) are checked in as both source and pre-minified bundles, editing the non-minified `*.js` file in `public/scripts/` does not automatically regenerate the matching `*-min.js` file — there is no build step declared in `package.json` to do so. Restart the server after editing server-side `.js` files; refresh the browser after editing anything under `public/`.

## Debug Configuration

### VS Code Launch Configuration

The repository's `.vscode/launch.json` ships two configurations:

| Name | Type | Purpose |
|---|---|---|
| `Launch Chrome against localhost` | `pwa-chrome` | Opens Chrome against `http://localhost:8080` with `webRoot` set to the workspace folder, for debugging the browser-side UI and noVNC/RDP clients. |
| `Test docs locally with mkdocs` | `debugpy` | Launches `mkdocs serve` against the `docs/` folder via a `preLaunchTask`, for previewing documentation changes. |

Neither configuration currently launches `meshcentral.js` under Node's debugger directly. To debug the **server-side** code (the files at the repository root such as `meshcentral.js`, `webserver.js`, `meshuser.js`, `meshagent.js`, `db.js`, and the modules under `amt/` and `rdp/`), start the process with Node's inspector flag and attach from your editor:

```bash
node --inspect meshcentral.js
```

or, to pause on the first line until a debugger attaches:

```bash
node --inspect-brk meshcentral.js
```

In VS Code, use the built-in "Attach to Node Process" flow (or add an `attach` configuration pointed at the default inspector port `9229`) once the process is running with `--inspect`.

### Debugging the Browser-Side Client

For the noVNC remote desktop client (`public/novnc/core/rfb.js`, `public/novnc/core/websock.js`, the decoders under `public/novnc/core/decoders/`) and the RDP client (`public/mstsc/*.js`), use the `Launch Chrome against localhost` configuration in `.vscode/launch.json`. It opens Chrome's DevTools-attached instance directly against `http://localhost:8080`, so set breakpoints in the Sources panel against the non-minified files under `public/novnc/` and `public/mstsc/` rather than the `-min.js` bundles in `public/scripts/`.

> Ensure the server is already running (`node meshcentral.js`) and listening on the port the Chrome launch configuration targets before starting that debug session; `webRoot` in the launch configuration is the workspace root, so source maps / direct file matching resolve against the full repository tree.

### Documentation Preview Debugging

If you are iterating on documentation rather than application code, `.vscode/tasks.json` defines a chained task sequence (`Setup Python Environment` → `Install MkDocs Requirements` → `Start MkDocs Server`) that the `Test docs locally with mkdocs` launch configuration depends on. It creates a Python virtual environment under `docs/env`, installs `docs/requirements.txt` into it, and runs `mkdocs serve --dev-addr 127.0.0.1:8010` from the `docs/` directory. This is unrelated to the Node.js service itself and only applies when working inside the `docs/` tree.

### Logging and Diagnostics

MeshCentral's server modules are written with verbose `console.log` diagnostics throughout (for example in `agents/meshcmd.js`, the `amt/` WSMAN/IDER stack, and `crowdsec.js`). When debugging locally without attaching an inspector, redirecting stdout/stderr while running `node meshcentral.js` is often enough to trace request handling, agent check-ins, and WebSocket command dispatch (see `meshuser.js` and `meshagent.js` for the WebSocket `action`-based command switches that the server dispatches on).

## Code Conventions Enforced During Review

A few repository-specific conventions are enforced by the active code review rules and are worth knowing before you start editing server-side `.js` files locally:

- New server-side modules should follow the factory-function pattern: a `Create*` function that builds a local `obj = {}`, attaches methods to it, and returns `obj` — rather than ES classes or bare object literals, to stay compatible with the parent/db/WebSocket lifecycle used throughout the service.
- Every `ws.send()` call must be wrapped in `try { ... } catch (ex) { }`, since a socket can close between a readiness check and the send.
- WebSocket `message` handlers should `JSON.parse` the incoming payload inside a try/catch, validate `command.action` with `common.validateString(...)` before dispatch, and use a `switch (command.action)` with a `default` case that logs unknown actions.
- Any filesystem path derived from user input (query parameters, WebSocket command arguments) must be checked for `'..'` before being used in `path.join()` or filesystem calls.
- Server-side modules conventionally begin with `jshint` directives and a `"use strict";` declaration.

These conventions apply across `meshcentral.js` and the `amt/`, `plugins/` directories, and following them locally will keep new code consistent with what automated review expects. For the full picture of the repository's architecture and module boundaries, see [Architecture](../../reference/architecture/README.md); for security-specific practices see [Security](../security/README.md); for running the test suite see [Testing](../testing/README.md); and for broader contribution norms see [Contributing Guidelines](../contributing/guidelines.md). General environment configuration (ports, TLS, domains) used once the server is running locally is covered in [Environment](./environment.md).
