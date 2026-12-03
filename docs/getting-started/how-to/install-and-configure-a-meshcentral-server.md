# How to Install and Configure a MeshCentral Server

This tutorial shows an administrator how to install the MeshCentral server package, start it for the first time, and perform the first round of configuration so devices can be managed from a browser.

## Prerequisites

- A machine with Node.js installed, version 16.0.0 or later (the package's `package.json` declares `"node": ">=16.0.0"` under `engines`).
- Administrative (root/sudo) access on the machine, or permission to run long-lived background processes, since the server listens on network ports.
- Network access from the machine to the internet if you plan to let MeshCentral self-update its agents, and inbound access on the port you choose for the web interface (default web server port is typically port 443 in a standard install).
- A terminal/command-line environment capable of running `npm` and `node` commands.
- If you intend to run MeshCentral in a container instead of installing it directly with `npm`, read `./deploy-meshcentral-using-docker.md` or `./deploy-meshcentral-using-the-helm-chart.md` instead of this document.

> **Note:** This document covers installing and starting the `meshcentral` npm package directly on a host. The material available does not show a guided "setup wizard" screen sequence beyond the command-line flags described below, so steps that are not evidenced here are called out explicitly in Troubleshooting and inline notes.

## Steps

1. Open a terminal on the server machine and confirm Node.js meets the minimum version by running `node --version`; MeshCentral requires Node.js 16.0.0 or later.
2. Install the `meshcentral` package globally with `npm install meshcentral -g`, which pulls down the package published as `meshcentral` version `1.1.57`.
3. Start the server for the first time by running the `meshcentral` command (the package exposes this as a binary through `bin/meshcentral`, which in turn runs `meshcentral.js`).
4. Watch the terminal output as the server creates its data and files folders on first run — MeshCentral creates a `meshcentral-data` folder and a `meshcentral-files` folder alongside its installation path if they do not already exist.
5. If you need the server to use custom folders for its state, restart it with the `--datapath` and `--filespath` command-line arguments (for example when running from the `bin/meshcentral` launcher), which override the default `meshcentral-data` and `meshcentral-files` locations.
6. If you need to bind the web interface to a specific port, restart the server with the `--port [number]` argument, and add `--redirport [number]` if you also want an additional HTTP server that redirects users to the HTTPS server.
7. If the server must run with the exact ports you specified rather than falling back to alternates, add the `--exactports` argument when starting it.
8. To see the full list of supported startup arguments at any time, run `meshcentral --help` (or `meshcentral -?`), which prints the current server version together with every available command-line option.
9. Open a web browser and navigate to the server's address and port to reach the MeshCentral web portal once the server reports it is listening.
10. Create the first administrator account from the web portal's account creation screen, or, if the server is offline, use the recovery argument `--createaccount [userid]` from the terminal to create a new user account directly against the database.
11. If you need to promote an existing account to full administrator rights without using the web interface, run the server with `--adminaccount [userid]`.
12. If an account becomes locked, has two-factor authentication you cannot complete, or needs a new password, run the server with `--resetaccount [userid]` to unlock the account, disable 2FA, and set a new password.
13. To run MeshCentral as a persistent background service instead of a foreground terminal process (on Windows or Linux), stop the foreground process and start it again with `--install`, then control it afterwards with `--start`, `--stop`, or `--restart`; use `--uninstall` to remove the service registration.
14. Once the server is confirmed running and reachable, continue to `./install-the-meshcentral-agent-on-a-device.md` to enroll managed devices, or to `./manage-a-meshcentral-server-using-meshctrl.md` to administer the server from the command line.

## Expected Result

- Running `meshcentral --help` (or `-?`) prints a banner similar to `MeshCentral v<version>, remote computer management web portal.` followed by the licensing note and a list of `--install/uninstall`, `--start/stop/restart`, `--user`, `--port`, `--redirport`, `--exactports`, `--noagentupdate`, `--nedbtodb`, `--listuserids`, and `--cert` options, plus the server recovery commands `--createaccount`, `--resetaccount`, and `--adminaccount`.
- After a normal start, the server has created (or confirmed the existence of) its data and files directories and is listening for browser connections on the configured port; navigating to the server's address in a browser shows the MeshCentral web portal.
- The material available does not show the exact first-run browser screen (for example, any initial setup wizard), so if your installation presents a different first screen, treat the command-line output as the authoritative sign that the server started correctly.

## Troubleshooting

- **`Must specify: --mongodb [connectionstring]`** — appears when `--mongodb` is passed with no value; supply a MongoDB connection string, for example per the format documented at `https://docs.mongodb.com/manual/reference/connection-string/`.
- **`Must specify: --mysql [connectionstring]`** — appears when `--mysql` is passed with no value; supply a connection string such as `mysql://user:password@127.0.0.1:3306/database`.
- **`Must specify: --mariadb [connectionstring]`** — appears when `--mariadb` is passed with no value; supply a connection string such as `mariadb://user:password@127.0.0.1:3306/database`.
- **`Invalid argument "<name>", use --help.`** — the server exits immediately when it is started with a command-line argument it does not recognize; re-check the spelling against the list printed by `meshcentral --help`.
- **`Old version of node, must upgrade.`** — the server performs a startup self-test and prints this message and exits if the Node.js runtime is too old; install a newer Node.js (16.0.0 or later) and try again.
- **`Invalid file: <path>: <error>`** — shown when `--dbfix` is pointed at a file that cannot be read; confirm the path passed to `--dbfix` exists and is readable.
- For anything not covered above, such as TLS certificate errors, database connectivity beyond the connection-string checks, or web portal login issues, the material available does not show the exact message, so capture the terminal output and compare it against the startup argument list from `meshcentral --help` before changing configuration.
