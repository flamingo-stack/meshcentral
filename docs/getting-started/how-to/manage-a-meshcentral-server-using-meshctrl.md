# How to Manage a MeshCentral Server Using meshctrl

This tutorial shows an administrator how to use the `meshctrl` command-line tool, bundled with the MeshCentral server, to perform routine management tasks (such as listing users, listing devices, or running a command on a device) against a running MeshCentral server without opening the web console.

## Prerequisites

- A running MeshCentral server that you can reach over the network, with its WebSocket endpoint available (the default URL is `wss://localhost:443`).
- Node.js installed on the machine where you will run `meshctrl` (the MeshCentral package declares an engine requirement of Node.js 16.0.0 or newer, per `package.json`).
- The `meshcentral` npm package installed, which provides the `meshctrl.js` command-line tool and the `bin/meshcentral` launcher. `meshctrl.js` depends on the `minimist` and `ws` npm packages; if either is missing, running `meshctrl` prints "Missing module "minimist", type "npm install minimist" to install it." or "Missing module "ws", type "npm install ws" to install it." respectively.
- Valid server login credentials: a username (`admin` is the default used by `meshctrl` when no username is supplied) and a password, OR a server login key if you intend to authenticate with `--loginkey`/`--loginkeyfile` instead of a password.
- If the server is reached through an HTTP proxy, the `https-proxy-agent` npm package must also be installed; `meshctrl` checks for it only when you pass `--proxy`.

## Steps

1. Open a terminal on the machine where the `meshcentral` package is installed, and confirm the tool runs by typing `meshctrl` with no action. It prints a list of supported actions and supported login arguments.
2. Decide which action you want to perform and check its required arguments by typing `meshctrl help [action]` (the "Help [action]" entry in the action list is itself one of the supported actions). Required arguments differ per action: for example, `editdevice`, `deviceinfo`, and `removedevice` all require `--id '[deviceid]'`, while `adduser` requires `--user [name]` and either `--pass [password]` or `--randompass`.
3. Choose how `meshctrl` will connect to the server, using the login arguments shown in the action list:
   - `--url [wss://server]` to point at the server (`wss://localhost:443` is used when this is omitted); add `?key=xxx` to the URL if the server requires a login key for the connection itself.
   - `--loginuser [username]` to set the account to log in as (`admin` is the default).
   - `--loginpass [password]` to supply the account password, or leave it off to be prompted for the password instead.
   - `--token [number]` to supply a second-factor authentication token, if the account has 2FA enabled.
   - `--loginkey [hex]` or `--loginkeyfile [file]` to authenticate with a server login key instead of a password, combined with `--logindomain [domainid]` if the account is in a non-default domain.
   - `--proxy [http://proxy:123]` if the connection to the server must go through an HTTP proxy.
4. Run the command for the task you need, combining one of the possible actions with its required arguments and your chosen login arguments. For example, to view server information: `meshctrl serverinfo --url wss://localhost:443 --loginuser admin --loginpass [password]`. To list devices: `meshctrl listdevices --url wss://localhost:443 --loginuser admin --loginpass [password]`. To look up one device: `meshctrl deviceinfo --id '[deviceid]' --url wss://localhost:443 --loginuser admin --loginpass [password]`.
5. For actions that manage device groups or users, supply the identifiers the action asks for. Adding a user to a device group needs both `--id '[groupid]'` (or `--group [groupname]`) and `--userid [userid]`; creating a device group needs `--name [name]`; creating a user account needs `--user [name]` and either `--pass [password]` or `--randompass`.
6. For actions that act on a remote device over its agent connection — `runcommand`, `shell`, `upload`, `download`, `webrelay`, `deviceopenurl`, `devicemessage`, `devicetoast`, `devicepower`, `devicesharing` — supply `--id '[deviceid]'` as required, plus the action's own arguments (for example, `runcommand` additionally requires `--run "command"`).
7. Read the command's console output to confirm the action completed, or to see which required argument was missing.

## Expected Result

- Running `meshctrl` with no action prints the full usage banner, starting with "MeshCtrl performs command line actions on a MeshCentral server." followed by the list of supported actions (ServerInfo, UserInfo, ListUsers, ListDevices, and so on) and the list of supported login arguments (`--url`, `--loginuser`, `--loginpass`, `--token`, `--loginkey`, `--loginkeyfile`, `--logindomain`, `--proxy`).
- Running a correctly-formed action (for example `serverinfo`, `listdevices`, or `deviceinfo --id '[deviceid]'`) connects to the server over the WebSocket URL you supplied and prints the requested information or confirms the requested change.
- Running an action while missing a required argument does not contact the server at all: `meshctrl` prints the specific missing-argument message for that action (for example, "Missing device id, use --id '[deviceid]'" or "New account name missing, use --user [name]") and exits.

## Troubleshooting

- **"Missing module "minimist", type "npm install minimist" to install it."** — the `minimist` package is not installed alongside `meshctrl.js`; install it as the message states.
- **"Missing module "ws", type "npm install ws" to install it."** — the `ws` package is not installed; install it as the message states.
- **"Missing module "https-proxy-agent", type "npm install https-proxy-agent" to install it."** — this appears only when you pass `--proxy`; install the package as the message states.
- **"Invalid command. Possible commands are: ..."** — the action named after `meshctrl` does not match any of the tool's supported actions (or `help`); re-check the spelling against the list shown when you run `meshctrl` with no arguments.
- **A missing-argument message naming a specific flag** (for example "Missing device id, use --id '[deviceid]'", "Device group identifier missing, use --id '[groupid]' or --group [groupname]", or "New account password missing, use --pass [password] or --randompass") — add the named flag with a value and re-run the command.
- The material shown here does not include the actual connection handshake, authentication flow, or server-side response format for each action; if a command fails after connecting (rather than with one of the missing-argument messages above), this tutorial cannot say what the server-side error will look like.

Installing and configuring the MeshCentral server itself, including where its configuration file lives, is a separate task covered in [How to Install and Configure a MeshCentral Server](./install-and-configure-a-meshcentral-server.md).
