
# Project Documentation

Welcome to the documentation for MeshCentral.

MeshCentral is a web-based remote device management server. It lets an administrator manage, monitor, and remotely control a fleet of computers from a single browser-based console. This repository (`flamingo-stack/meshcentral`) publishes the `meshcentral` npm package (version 1.1.57) and tracks upstream `Ylianst/MeshCentral` while layering Flamingo/OpenFrame-specific additions.

## 📚 Table of Contents

### Getting Started

- [Introduction](./getting-started/introduction.md) - MeshCentral is a web-based remote device management server. It lets an administrator manage, monitor, and remotely control a fleet of computers from a single browser-based console.
- [Prerequisites](./getting-started/prerequisites.md) - This page lists what you need installed, configured, and accessible before you set up MeshCentral from the `flamingo-stack/meshcentral` repository.
- [Quick Start](./getting-started/quick-start.md) - This guide gets you from zero to a running MeshCentral server in a few minutes, using the method that best matches your environment: Docker, Helm, or a direct node install.
- [First Steps](./getting-started/first-steps.md) - This page walks you through what to do right after you have a MeshCentral instance running: the first checks to perform, and the configuration you will likely want.

**How-to guides:**

- [How to Deploy MeshCentral Using Docker](./getting-started/how-to/deploy-meshcentral-using-docker.md) - This guide walks a server operator through building and running the MeshCentral container image from this repository with Docker.
- [How to Deploy MeshCentral Using the Helm Chart](./getting-started/how-to/deploy-meshcentral-using-the-helm-chart.md) - A walkthrough of deploying MeshCentral with its Helm chart.
- [How to Install and Configure a MeshCentral Server](./getting-started/how-to/install-and-configure-a-meshcentral-server.md) - This tutorial shows an administrator how to install the MeshCentral server package, start it for the first time, and perform the first round of configuration.
- [How to Install the MeshCentral Agent on a Device](./getting-started/how-to/install-the-meshcentral-agent-on-a-device.md) - This tutorial explains how a device owner or an IT administrator installs the MeshCentral agent on a managed device so that it connects to the device's assigned server.
- [How to Manage a MeshCentral Server Using meshctrl](./getting-started/how-to/manage-a-meshcentral-server-using-meshctrl.md) - This tutorial shows an administrator how to use the `meshctrl` command-line tool, bundled with the MeshCentral server, to perform routine management tasks.

### Development

- [Development](./development/README.md) - An overview of the development workflow for this repository.
- [Architecture Overview](./development/architecture/README.md) - A high-level overview of the MeshCentral architecture.
- [Contributing Guidelines](./development/contributing/guidelines.md) - MeshCentral (this repository, `flamingo-stack/meshcentral`) is a fork-and-sync service repository: it tracks upstream `Ylianst/MeshCentral` while layering Flamingo-specific changes.
- [Security](./development/security/README.md) - MeshCentral is a browser-based remote management and administration service: it terminates sensitive sessions and credentials, so security practices matter.
- [Development Environment Setup](./development/setup/environment.md) - Guidance for preparing a local development environment.
- [Local Development](./development/setup/local-development.md) - This guide walks through cloning `flamingo-stack/meshcentral`, installing dependencies, running the server locally, and enabling automatic restarts while iterating.
- [Testing](./development/testing/README.md) - This document covers how automated tests are organized and run in the `flamingo-stack/meshcentral` repository: a fork of MeshCentral that adds OpenFrame-specific behavior.

### Reference

Reference docs are in `./reference/architecture/`.

- [MeshCentral Repository Overview](./reference/architecture/README.md) - MeshCentral is a JavaScript and Bash service for browser-based remote management and administration. The repository publishes the `meshcentral` npm package.
- [Ecosystem: MeshCentral](./reference/architecture/ecosystem.md) - MeshCentral is a **service** (bash, javascript), describing how this repository publishes its artifacts and fits the wider system.
- [Marked Scripts](./reference/architecture/marked-scripts/marked-scripts.md) - The Marked Scripts module is the browser-distributed Markdown compiler bundled in `public/scripts/marked.js`, based on Marked v14.1.3.
- [Cursor](./reference/architecture/novnc-core-utils/cursor.md) - The Cursor module implements the noVNC remote pointer, rendering the pointer image supplied by the VNC server and tracking its hotspot and screen position.
- [Event Target Mixin](./reference/architecture/novnc-core-utils/event_target_mixin.md) - The Event Target Mixin module provides a small, synchronous event-dispatch mechanism for noVNC components.
- [Novnc Core Utils](./reference/architecture/novnc-core-utils/novnc-core-utils.md) - The Novnc Core Utils module contains browser-facing primitives that support a noVNC session without implementing the VNC protocol itself.
- [Cursor (detail)](./reference/architecture/novnc-core-utils/novnc-core-utils/cursor/cursor.md) - The Cursor utility renders the remote VNC pointer and selects between a native CSS cursor and a fixed canvas overlay.
- [Event Target Mixin (detail)](./reference/architecture/novnc-core-utils/novnc-core-utils/event_target_mixin/event_target_mixin.md) - The Event Target Mixin provides synchronous, browser-like listener registration for noVNC objects without requiring a DOM `EventTarget`.
- [Compression Utils](./reference/architecture/novnc-core/compression-utils/compression-utils.md) - The Compression Utils module provides the stateful zlib compression and decompression primitives used by the noVNC portion of MeshCentral.
- [Crypto And Auth](./reference/architecture/novnc-core/crypto-and-auth/crypto-and-auth.md) - The Crypto And Auth module provides the cryptographic primitives and authentication state machine used by the noVNC client embedded in MeshCentral.
- [Display And Input](./reference/architecture/novnc-core/display-and-input/display-and-input.md) - The Display And Input module is the browser-side interaction layer for the embedded noVNC client.
- [Novnc Core](./reference/architecture/novnc-core/novnc-core.md) - Novnc Core is the browser-side remote desktop engine embedded in MeshCentral, combining protocol, transport, authentication, compression, display, and input.
- [Rfb And Websock](./reference/architecture/novnc-core/rfb-and-websock/rfb-and-websock.md) - The Rfb And Websock module is the browser-side remote desktop transport and protocol layer for MeshCentral's embedded noVNC client.
- [Novnc Crypto](./reference/architecture/novnc-crypto/novnc-crypto.md) - Novnc Crypto provides the cryptographic compatibility layer used by the embedded noVNC client in MeshCentral.
- [AES and Legacy Dispatch](./reference/architecture/novnc-crypto/novnc-crypto/aes-and-legacy/aes-and-legacy.md) - The AES and Legacy Dispatch sub-module contains browser-backed AES adapters and the `LegacyCrypto` singleton, presented through a Web Crypto-like interface.
- [DES](./reference/architecture/novnc-crypto/novnc-crypto/des/des.md) - The DES sub-module contains a local DES implementation and two protocol-shaped wrappers: `DESECBCipher` and `DESCBCCipher`.
- [Key Exchange and RSA](./reference/architecture/novnc-crypto/novnc-crypto/key-exchange/key-exchange.md) - The Key Exchange and RSA sub-module contains Diffie–Hellman key agreement and the custom RSA implementation used by the legacy cryptographic interface.
- [Compressed And Image Decoders](./reference/architecture/novnc-decoders/compressed_and_image_decoders.md) - The Compressed And Image Decoders module implements the compressed and image-based framebuffer encodings used by the noVNC client in MeshCentral.
- [Direct And Area Decoders](./reference/architecture/novnc-decoders/direct_and_area_decoders.md) - The Direct And Area Decoders module contains the noVNC framebuffer decoders used for direct pixel data and area-oriented drawing operations.
- [Novnc Decoders](./reference/architecture/novnc-decoders/novnc-decoders.md) - The Novnc Decoders module translates framebuffer rectangles received through the noVNC protocol into drawing operations on a display surface.
- [Novnc Localization](./reference/architecture/novnc-localization/novnc-localization.md) - The Novnc Localization module provides language selection, translation dictionary loading, string lookup, and browser DOM translation for the embedded noVNC client.
- [Rdp Cliprdr Pdu](./reference/architecture/rdp-cliprdr-pdu/rdp-cliprdr-pdu.md) - The Rdp Cliprdr Pdu module implements the client side of the Remote Desktop Protocol (RDP) Clipboard Redirection (`cliprdr`) virtual channel.
- [Ui Components](./reference/architecture/ui-components/ui-components.md) - The Ui Components module provides reusable browser-side JavaScript components for common MeshCentral interface patterns, centralizing modal presentation and state.

### Diagrams

Visual documentation - View Mermaid diagrams in: `./diagrams/architecture/`

The diagram set covers the noVNC remote desktop engine and its sub-modules (core utils, crypto, decoders, localization, RFB/WebSock transport), the RDP clipboard redirection channel, the browser-distributed Markdown compiler (`marked-scripts`), and the shared UI components — each reference module above links to its own `.mmd` diagrams under this directory.

## 📖 Quick Links

- [Project README](../README.md) - Main project README
- [Contributing](../CONTRIBUTING.md) - How to contribute
- [License](../LICENSE.md) - License information

---
*Documentation generated by [🦩 flamingo Code Documentation](https://flamingo.run)*
