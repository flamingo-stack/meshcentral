# How to Install the MeshCentral Agent on a Device

This tutorial explains how a device owner or an IT administrator installs the MeshCentral agent on a managed device so that it connects to the device's assigned mesh and becomes remotely manageable from the MeshCentral web console.

## Prerequisites

Before you start, check the following:

- You can reach the MeshCentral server's web console in a browser (an administrator or user account already exists on the server; see [`../getting-started/introduction.md`](../introduction.md) and [`../getting-started/prerequisites.md`](../prerequisites.md) if the server itself is not yet set up).
- You have permission to view or create a device group ("mesh") on the server, and the rights to download or generate agent install links for it.
- The device you want to manage has network access to the MeshCentral server's URL (the same host and port shown in the web console's address bar).
- On Linux devices, you have a terminal with the ability to run commands as root (the install material shows the agent checking `require('user-sessions').isRoot()` before installing or uninstalling the service, and exiting with an elevation message if you are not root).
- On Linux desktops, a graphical session is available if you plan to use the interactive installer dialogs (the installer falls back to printing command-line instructions when no `DISPLAY`/`XAUTHORITY` is present and no dialog tool is found).

## Steps

1. Open the MeshCentral web console in your browser and sign in with your account.
2. Go to the device group ("mesh") you want the device to join, or create a new device group if one does not already exist for this device.
3. Open the group's agent install options and download the agent installer, or copy the one-line install command/link offered for the device's operating system (Windows, Linux, or macOS).
4. On the target device, run the downloaded installer, or paste the copied install command into a terminal.
5. On Linux, when the installer script presents its menu of buttons (for example Install, Update, Uninstall, Connect, Cancel), choose the installation option for your situation: choose **Install** (or **Setup** after installation, depending on whether the agent is already registered as a service) if you want the agent to run continuously as a background service, or choose **Connect** if you only want a one-time, foreground connection to the server.
6. If the installer reports that elevated rights are required, re-run the install command as root (for example with `sudo`) and repeat the previous step.
7. Wait for the installer to finish; on Linux it writes the agent's `.msh` configuration file next to the agent executable and starts or registers the `meshagent` service.
8. Return to the MeshCentral web console and open the device group you installed into, to confirm the device now appears as an online agent.

## Expected Result

Once the agent installs and connects successfully:

- On Linux, the installer's status dialog (or the equivalent text printed when no graphical dialog is available) shows the agent's name, the group it belongs to (`msh.MeshName`), and the server URL it connects to (`msh.MeshServer`), together with a status line indicating whether the agent is running.
- In the MeshCentral web console, the device appears inside the device group you selected and shows as online/connected, after which you can open its remote desktop, terminal, and file sessions from the console.

## Troubleshooting

- **"`elevation`" message and the process exits** — the installer detected that it is not running as root (Linux) or not an administrator (macOS/Windows) and refuses to install or uninstall the service. Re-run the installer with elevated privileges (for example with `sudo` on Linux) as instructed by the accompanying `sudo` hint message.
- **"`graphicalerror`" message, followed by a list of commands** — the Linux installer could not find a supported dialog tool (no `zenity` with the required extra features, and no `kdialog`) to show its interactive menu. The script prints the `-connect`, `-install`, `-update`, and `-uninstall` command-line options instead; run the appropriate one directly from the terminal.
- **Running with `-help` (or with no arguments and no graphical session) prints a list of commands and exits** — this is expected: the installer is telling you which `-connect`, `-install`, or `-update`/`-uninstall` commands are available for this build. Re-run with one of the listed options.
- **Running with `-lang` set to an unsupported language prints "`Language: <lang> is not translated.`"** — pass a supported language code with `-lang=en` (or omit the argument to fall back to English) as suggested by the printed message.
- If the device still does not appear in the web console after the agent reports it is running, the material here does not show further server-side diagnostic steps; check the device group and agent install link again from the console, as described in [`./install-and-configure-a-meshcentral-server.md`](./install-and-configure-a-meshcentral-server.md).
