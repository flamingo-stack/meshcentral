# MeshCentral Repository Overview

## Purpose

MeshCentral is a JavaScript and Bash service for browser-based remote management and administration. The repository publishes the `meshcentral` npm package, version `1.1.57`, and includes the web assets, embedded noVNC remote desktop client, RDP protocol components, and deployment configuration required to operate the service.

The repository also provides container and Helm delivery artifacts:

- Container image: `ghcr.io/flamingo-stack/meshcentral/meshcentral`
- Helm chart: `oci://ghcr.io/flamingo-stack/meshcentral/helm-charts/meshcentral`
- Helm chart source: `charts/meshcentral`

## Repository Structure

```text
public/
├── js/
│   └── ui-components.js
├── novnc/
│   ├── app/
│   │   └── localization.js
│   └── core/
│       ├── compression-utils/
│       ├── crypto/
│       ├── decoders/
│       ├── display.js
│       ├── input/
│       ├── rfb.js
│       └── websock.js
└── scripts/
    └── marked.js

rdp/
└── protocol/
    └── pdu/
        └── cliprdr.js

charts/
└── meshcentral/
```

The embedded noVNC core is available under [`public/novnc/core`](https://github.com/flamingo-stack/meshcentral/tree/main/public/novnc/core).

## Architecture Overview

The repository combines the MeshCentral service layer with browser-facing management interfaces and remote-session clients.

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

## Browser Remote Desktop Flow

The noVNC components implement the browser-side remote desktop pipeline. RFB manages protocol state, Websock transports binary data, decoders process framebuffer updates, and display components render the result.

```mermaid
sequenceDiagram
    participant User as Browser User
    participant RFB as RFB Session
    participant Socket as WebSocket Transport
    participant Decoder as Framebuffer Decoder
    participant Display as Display Surface
    User->>RFB: Start remote desktop session
    RFB->>Socket: Negotiate and exchange RFB messages
    Socket-->>RFB: Receive framebuffer rectangle
    RFB->>Decoder: Select encoding decoder
    Decoder->>Display: Apply decoded pixels or image
    Display-->>User: Render remote desktop
    User->>RFB: Send keyboard or pointer input
    RFB->>Socket: Transmit input event
```

## Core Modules

### Novnc Core

**Path:** `public/novnc/core`

The Novnc Core module is the browser-side remote desktop engine. It provides:

- RFB protocol negotiation and session state.
- WebSocket-compatible binary transport.
- Authentication and cryptographic operations.
- Compression and decompression utilities.
- Framebuffer decoding.
- Display rendering.
- Keyboard, pointer, touch, clipboard, and viewport input handling.

Core documentation: [`public/novnc/core`](https://github.com/flamingo-stack/meshcentral/tree/main/public/novnc/core)

### Novnc Decoders

**Path:** `public/novnc/core/decoders`

The decoder modules translate received framebuffer rectangles into display operations. They support direct pixel data, copy operations, tiled and run-length encodings, compressed streams, and image-based rectangles.

Decoders operate incrementally against a receive queue and can pause until additional network data is available.

### Novnc Crypto

**Path:** `public/novnc/core/crypto`

The crypto module provides protocol-oriented browser cryptography for the embedded noVNC client, including:

- AES-ECB and AES-EAX.
- DES-ECB and DES-CBC.
- Diffie–Hellman key agreement.
- RSA PKCS#1 v1.5 operations.
- The `LegacyCrypto` algorithm dispatcher.

### Novnc Core Utils

**Path:** `public/novnc/core/util`

This module contains supporting noVNC utilities:

- `Cursor` manages the remote pointer image and touch-device fallback rendering.
- `Event Target Mixin` provides listener registration and event dispatch for noVNC objects.

### Novnc Localization

**Path:** `public/novnc/app/localization.js`

The localization module selects a supported browser language, loads translation dictionaries when needed, performs string lookup, and translates eligible document content for the embedded noVNC interface.

### UI Components

**Path:** `public/js/ui-components.js`

The shared UI module provides reusable browser components for:

- Modal dialogs through `ModernModal` and `openModal`.
- Status cards through `ModernCard`.
- Icon selection and preview through `IconUploadComponent`.

The components own presentation and interaction state while page-specific persistence and callbacks remain with their consumers.

### Marked Scripts

**Path:** `public/scripts/marked.js`

This generated browser bundle contains the Marked Markdown compiler. It provides Markdown lexing, parsing, rendering, token traversal, hooks, extensions, and synchronous or asynchronous compilation.

The bundle is based on Marked v14.1.3 and should be treated as generated output.

### RDP Clipboard Redirection

**Path:** `rdp/protocol/pdu/cliprdr.js`

The RDP `cliprdr` module implements client-side clipboard channel behavior. It handles channel framing, capability negotiation, supported clipboard formats, text encoding and decoding, and clipboard events emitted to consumers.

## Delivery Architecture

MeshCentral is built and delivered through automated workflows that publish both a container image and a Helm chart.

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

The Helm chart references the MeshCentral container image and provides the Kubernetes deployment configuration under `charts/meshcentral`.