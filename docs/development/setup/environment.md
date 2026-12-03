okay
# Development Environment Setup

This guide covers setting up a local development environment for MeshCentral, a Node.js and Bash service that provides browser-based remote device management, remote desktop (noVNC/RDP), and remote administration. It publishes the `meshcentral` npm package (currently version `1.1.57`) and ships an embedded noVNC client, RDP protocol stack, and the MeshCentral web UI from this repository.

> For first-time setup instructions (cloning, installing, running the server), see `../../getting-started/quick-start.md` and `../../getting-started/prerequisites.md`. This document focuses on the editor, tools, and environment configuration used while developing against the codebase.

## Required Development Tools

MeshCentral's server (`meshcentral.js` and the modules alongside it at the repository root) and its agents, AMT tooling, and RDP/noVNC client code are plain JavaScript, run on Node.js, and distributed through npm.

| Tool | Purpose | Notes |
|---|---|---|
| Node.js | Runs the MeshCentral service | `package.json` declares `"engines": { "node": ">=16.0.0" }` — use Node.js 16 or newer |
| npm | Installs dependencies and runs the package | Ships with Node.js; `package.json` defines the `meshcentral` bin at `bin/meshcentral` |
| git | Source control | Needed to clone `https://github.com/flamingo-stack/meshcentral.git` |
| Python 3 | Builds the local documentation site | Used only for the `docs/` MkDocs site, via a virtual environment at `docs/env` |

### Node.js and npm

The project is a standard npm package. Its runtime dependencies, as declared in `package.json`, include `express`, `express-ws`, `express-handlebars`, `body-parser`, `compression`, `cookie-session`, `ws`, `node-forge`, `otplib`, `archiver`, `cbor`, `multiparty`, `yauzl`, `@seald-io/nedb`, `ipcheck`, `minimist`, `ua-client-hints-js`, and `ua-parser-js`. There are no `devDependencies` declared in `package.json`.

Install dependencies from the repository root:

```bash
npm install
```

Because `package.json` pins `"glob": "^14.0.7"` under `overrides`, running a plain `npm install` is sufficient — you do not need to manage that transitive dependency manually.

### Python (Documentation Site Only)

The `docs/` directory hosts a separate MkDocs-based documentation site with its own Python virtual environment. This is unrelated to the Node.js runtime and is only needed if you intend to preview or edit that documentation locally. See the VS Code Tasks section below for the exact commands used to set it up.

## IDE Recommendations and Setup

This repository ships editor configuration for **Visual Studio Code** at `.vscode/launch.json`, `.vscode/settings.json`, and `.vscode/tasks.json`. Using VS Code picks up this configuration automatically and is the recommended editor for working in this codebase.

### Opening the Project

Clone the repository and open the folder in VS Code:

```bash
git clone https://github.com/flamingo-stack/meshcentral.git
cd meshcentral
code .
```

### Launch Configurations

`.vscode/launch.json` defines two launch configurations usable from VS Code's Run and Debug panel:

1. **Launch Chrome against localhost** — a `pwa-chrome` configuration that opens `http://localhost:8080` with `webRoot` set to `${workspaceFolder}`. Use this to debug the MeshCentral web UI in Chrome once the server is running locally and listening on port 8080.
2. **Test docs locally with mkdocs** — a `debugpy` configuration that runs `docs/env/Scripts/mkdocs.exe serve --dev-addr 127.0.0.1:8010` with the working directory set to `${workspaceFolder}/docs`. It depends on the `Start MkDocs Server` task (see below) and is intended for previewing the documentation site.

> The Chrome launch configuration assumes a MeshCentral server is already running and accessible at `http://localhost:8080`. Refer to `../../getting-started/quick-start.md` for how to start the server itself.

### VS Code Tasks

`.vscode/tasks.json` defines a chain of three tasks for setting up and running the MkDocs documentation site, each depending on the previous one:

| Task | Command | Working Directory |
|---|---|---|
| `Setup Python Environment` | `python -m venv env` | `${workspaceFolder}/docs` |
| `Install MkDocs Requirements` | `.\env\Scripts\activate.ps1; python -m pip install --upgrade pip; pip install -r requirements.txt` | `${workspaceFolder}/docs` |
| `Start MkDocs Server` | `.\env\Scripts\activate.ps1; Start-Process http://localhost:8010; mkdocs serve` | `${workspaceFolder}/docs` |

These tasks are written for a Windows/PowerShell shell (they invoke `env\Scripts\activate.ps1`). On macOS or Linux, activate the virtual environment with the POSIX equivalent (`source env/bin/activate`) and run the remaining `pip`/`mkdocs` commands directly instead of relying on the VS Code task chain.

`Start MkDocs Server` is marked as the default build task (`"group": { "kind": "build", "isDefault": true }`) and runs in the background, so it can be triggered directly from VS Code's **Run Build Task** command, or indirectly as the `preLaunchTask` for the **Test docs locally with mkdocs** debug configuration.

### Workspace Settings

`.vscode/settings.json` configures the `cSpell.words` list for the Code Spell Checker extension, pre-populating it with hundreds of MeshCentral-specific identifiers (API parameter names, CLI flags, and domain terms such as `meshcmd`, `meshagent`, `amtscanner`, `ciraconn`, `webauthn`, `crowdsec`, and many others). This keeps the spell checker from flagging legitimate project vocabulary while editing server code, CLI help text, or documentation.

## Editor Extensions and Plugins

Based on the committed `.vscode` configuration, install the following VS Code extensions:

| Extension | Why |
|---|---|
| Code Spell Checker (`cSpell`) | The repository ships a large custom dictionary in `.vscode/settings.json`; without the extension installed this configuration has no effect |
| Python | Required to run and debug the `Test docs locally with mkdocs` launch configuration, which uses the `debugpy` debug type |
| JavaScript/Node.js debugging (built into VS Code) | Needed for the `pwa-chrome` launch configuration used to debug the web UI |

No `.eslintrc`, Prettier configuration, or other linting/formatting tool configuration is present in the inlined material, so no additional linting extensions are prescribed beyond what is listed above.

## Environment Variables for Development

No `.env` file, environment-variable loader (such as `dotenv`), or CI/CD environment variable manifest is present in the material inlined for this repository. MeshCentral's own configuration is driven primarily by its JSON configuration files (for example `sample-config.json` and `sample-config-advanced.json`, listed under `files` in `package.json`) rather than by process environment variables.

Two environment-sensitive values appear directly in the VS Code configuration and are useful to know while developing:

| Value | Where Used | Meaning |
|---|---|---|
| `http://localhost:8080` | `.vscode/launch.json` (Chrome launch config) | Default local address the web UI is expected to be reachable at during debugging |
| `127.0.0.1:8010` | `.vscode/tasks.json` (`Start MkDocs Server` task) | Local address for the MkDocs documentation preview server |

If your local MeshCentral server listens on a different port than 8080, update the `url` field in `.vscode/launch.json` to match before launching the Chrome debug session.

For server runtime configuration — ports, TLS certificates, database backend, and other MeshCentral settings — consult `../../getting-started/how-to/install-and-configure-a-meshcentral-server.md`, which documents the config-file-driven configuration model in detail.

## Where to Go Next

Once your editor and tools are configured, continue with:

- `../../getting-started/prerequisites.md` for the baseline tooling needed before cloning
- `../../getting-started/quick-start.md` to install dependencies and start the server for the first time
- `../../getting-started/first-steps.md` for an initial walkthrough after the server is running
- `./local-development.md` for the day-to-day local development workflow once the environment above is in place
- `../architecture/README.md` for how the server, agents, noVNC client, and RDP components fit together
- `../contributing/guidelines.md` before submitting changes

Questions about local setup that aren't answered by this guide are best directed to the OpenMSP Slack community rather than GitHub Issues, since this project does not use GitHub Issues or Discussions for support.
