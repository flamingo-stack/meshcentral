ic# Architecture Overview

MeshCentral is the browser-based remote device management service used in the Flamingo/OpenFrame stack for remote desktop, remote terminal, file access, and Intel AMT management. This document describes the repository's high-level architecture, its core components, how a remote desktop session flows end to end, and the key design decisions that shape the codebase.

> This repository publishes the npm package `meshcentral` (version `1.1.57`). No downstream consumers are currently recorded in the organization's code graph, and coverage for this repository is **partial** — an empty consumer list does not prove nothing depends on it, only that nothing has been indexed yet.

## Role in the Ecosystem

MeshCentral is registered in the organization graph as a **service** (bash, javascript). It has no recorded upstream dependencies on other internal repositories and no recorded internal consumers. Its primary distribution is through container and Helm delivery artifacts rather than as a library consumed by other source repositories:

| Artifact | Value |
| --- | --- |
| npm package | `meshcentral` at version `1.1.57` |
| Container image | `ghcr.io/flamingo-stack/meshcentral/meshcentral` |
| Helm chart | `oci://ghcr.io/flamingo-stack/meshcentral/helm-charts/meshcentral` |
| Helm chart source | `charts/meshcentral` |

```mermaid
flowchart LR
    r_meshcentral["MeshCentral Service"]
```

The delivery chain (from `.github/workflows/release.yml`, `.github/workflows/test.yml`, and `charts/meshcentral/values.yaml`) builds and publishes the image and chart on every release:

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

For how to deploy the published image or chart, see the how-to guides on [installing and configuring a MeshCentral server](../../getting-started/how-to/install-and-configure-a-meshcentral-server.md), [deploying with Docker](../../getting-started/how-to/deploy-meshcentral-using-docker.md), and [deploying with the Helm chart](../../getting-started/how-to/deploy-meshcentral-using-the-helm-chart.md).

## High-Level Architecture

MeshCentral combines three concerns in one repository: the Node.js/Express service layer that administrators and agents talk to, an embedded browser-side noVNC remote-desktop client, and RDP protocol components (including clipboard redirection). The service layer is implemented with `express` (`4.22.3`), `express-ws` (`5.0.2`) for WebSocket upgrade handling, `express-handlebars` (`7.1.3`) for server-rendered views, `cookie-session` (`2.1.1`) for session state, and `ws` (`8.23.1`) as the WebSocket implementation, per `package.json`.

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

At the top, the MeshCentral **service** (entry point `meshcentral.js`, per `package.json`'s `main` field) exposes the administrative web UI and accepts connections from managed-device agents (`agents/meshcore.js`, `agents/meshcmd.js`, and related agent modules). The browser-facing **noVNC core** under `public/novnc/core` implements the remote desktop protocol client, and the **RDP components** under `rdp/` implement an RDP client stack including the clipboard redirection channel at `rdp/protocol/pdu/cliprdr.js`.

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

Server-side modules live at the repository root — for example `meshcentral.js` (main entry), `webserver.js`, `meshuser.js`, `meshagent.js`, `db.js`, `mpsserver.js`, `amtmanager.js`, `webauthn.js`, and `pluginHandler.js` — alongside the `amt/` directory (Intel AMT redirection and WS-Management), the `agents/` directory (cross-platform agent code shipped to managed devices), and the `rdp/` and `public/` directories described above.

## Core Components

The table below summarizes the major components documented in this repository's architecture reference material, their location, and their responsibility.

| Component | Path | Responsibility |
| --- | --- | --- |
| Novnc Core | `public/novnc/core` | Browser-side remote desktop engine: RFB protocol negotiation, session state, transport, decoding, and rendering orchestration. |
| Rfb and Websock | `public/novnc/core/rfb.js`, `public/novnc/core/websock.js` | `RFB` is the session controller and public API that negotiates protocol version, security, authentication, pixel format, and capabilities. `Websock` is the byte-buffering transport adapter over WebSocket or RTCDataChannel. |
| Novnc Decoders | `public/novnc/core/decoders` | Translate framebuffer rectangles into display operations: `CopyRectDecoder`, `RawDecoder`, `RREDecoder`, `HextileDecoder`, `TightDecoder`, `TightPNGDecoder`, `ZRLEDecoder`, `JPEGDecoder`. |
| Novnc Crypto | `public/novnc/core/crypto` (also `des.js`, `ra2.js` under `public/novnc/core`) | Browser cryptography compatibility layer: AES-ECB/EAX, DES-ECB/CBC, Diffie–Hellman, RSA PKCS#1 v1.5, and the `LegacyCrypto` dispatcher. |
| Display and Input | `public/novnc/core/display.js`, `public/novnc/core/input/keyboard.js`, `public/novnc/core/input/gesturehandler.js` | Canvas-backed framebuffer rendering (`Display`), keyboard-to-keysym translation (`Keyboard`), and touch gesture recognition (`GestureHandler`). |
| Compression Utils | `public/novnc/core/deflator.js`, `public/novnc/core/inflator.js` | Stateful zlib compression (`Deflator`) and decompression (`Inflate`) wrappers over vendored Pako, used by Tight and ZRLE decoders and extended clipboard transfer. |
| Novnc Core Utils | `public/novnc/core/util/cursor.js`, `public/novnc/core/util/eventtarget.js` | `Cursor` renders the remote pointer image (CSS cursor or canvas fallback); `EventTargetMixin` provides synchronous listener registration and dispatch for noVNC objects. |
| Novnc Localization | `public/novnc/app/localization.js` | Selects a supported browser language, loads translation dictionaries, performs string lookup, and translates DOM content for the noVNC UI. |
| UI Components | `public/js/ui-components.js` | Reusable browser components: `ModernModal`/`openModal` for dialogs, `ModernCard` for status cards, `IconUploadComponent` for icon upload and preview. |
| Marked Scripts | `public/scripts/marked.js` | Generated, vendored Markdown-to-HTML compiler (based on Marked v14.1.3) used for rendering Markdown content in the browser UI. |
| RDP Clipboard Redirection | `rdp/protocol/pdu/cliprdr.js` | Client-side `cliprdr` virtual channel: capability negotiation, format-list/format-data exchange, and a `clipboard` event emitted with decoded text. |

Each of these areas has a deeper reference document: see the [reference architecture overview](../../reference/architecture/README.md) and the [ecosystem reference](../../reference/architecture/ecosystem.md) for the generated, graph-backed view of this repository, plus the dedicated pages for [Novnc Core](../../reference/architecture/novnc-core/novnc-core.md), [Novnc Decoders](../../reference/architecture/novnc-decoders/novnc-decoders.md), [Novnc Crypto](../../reference/architecture/novnc-crypto/novnc-crypto.md), [Novnc Core Utils](../../reference/architecture/novnc-core-utils/novnc-core-utils.md), [Novnc Localization](../../reference/architecture/novnc-localization/novnc-localization.md), [UI Components](../../reference/architecture/ui-components/ui-components.md), [Marked Scripts](../../reference/architecture/marked-scripts/marked-scripts.md), and [RDP Clipboard Redirection](../../reference/architecture/rdp-cliprdr-pdu/rdp-cliprdr-pdu.md).

## Data Flow: Remote Desktop Session

The most central interaction in MeshCentral is establishing and operating a browser-based remote desktop session through the embedded noVNC client. The sequence below traces a session from the administrator's browser through the RFB protocol state machine, the WebSocket transport, decoding, and rendering.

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

`RFB` (`public/novnc/core/rfb.js`) drives the connection lifecycle (`connecting` → `connected` → `disconnecting` → `disconnected`) and the protocol initialization state machine (ProtocolVersion, Security, Authentication, SecurityResult, ClientInitialisation, ServerInitialisation). `Websock` (`public/novnc/core/websock.js`) buffers binary data in both directions and exposes big-endian queue operations (`rQshift8`, `rQshift16`, `rQshift32`, `rQshiftBytes`, `sQpush*`) so that `RFB` and the decoders can read and write protocol fields without owning the transport.

Once a framebuffer update arrives, `RFB._handleRect` dispatches each rectangle to the decoder registered for its encoding — Raw, CopyRect, RRE, Hextile, Tight, TightPNG, ZRLE, or JPEG — and the decoder calls one of the `Display` operations (`blitImage`, `fillRect`, `copyImage`, `imageRect`). `Display` (`public/novnc/core/display.js`) maintains a hidden backbuffer canvas and flips only the damaged region to the visible target canvas. Local input is captured by `Keyboard` (`public/novnc/core/input/keyboard.js`) and `GestureHandler` (`public/novnc/core/input/gesturehandler.js`), normalized, and sent back through `RFB.messages` over the same `Websock` transport.

## Authentication Data Flow

Before framebuffer data flows, the session must authenticate. For RA2ne (RSA-assisted) authentication, `RSAAESAuthenticationState` (`public/novnc/core/ra2.js`) coordinates an asynchronous exchange with the server:

```mermaid
sequenceDiagram
    participant Server
    participant State as RA2 Authentication State
    participant Socket as Socket Queues
    participant UI as Verification and Credential UI
    Server->>Socket: Send RSA key length, modulus, and exponent
    State->>Socket: Read and validate server key
    State->>UI: Emit serververification
    UI->>State: approveServer
    State->>Socket: Send client public key and encrypted client random
    Server->>Socket: Send encrypted server random
    State->>Socket: Send authenticated client hash
    Server->>Socket: Send authenticated server hash
    State->>UI: Emit credentialsrequired when needed
    UI->>State: Provide credentials through callback
    State->>Socket: Send authenticated credentials
```

Server-key approval is an explicit step (`approveServer()`), not an implicit trust decision, and credentials are only transmitted after the authenticated key exchange completes, encrypted and authenticated through `RA2Cipher` (AES-EAX).

## Key Design Decisions

### Incremental, Resumable Protocol Decoding

Every framebuffer decoder (`CopyRectDecoder`, `RawDecoder`, `RREDecoder`, `HextileDecoder`, `TightDecoder`, `TightPNGDecoder`, `ZRLEDecoder`, `JPEGDecoder`) implements the same `decodeRect(x, y, width, height, sock, display, depth)` contract and returns `false` when the receive queue does not yet hold enough bytes, preserving its state (for example `RawDecoder._lines`, `HextileDecoder._tiles`, `TightDecoder._ctl`/`_len`, `ZRLEDecoder._length`) so it can resume on the next socket event rather than blocking or discarding partial data. This keeps the browser event loop non-blocking under fragmented network input, at the cost of each decoder needing careful, explicit state-machine bookkeeping.

### Separation of Transport, Protocol, and Rendering

`Websock` only buffers bytes and exposes queue primitives; it does not interpret VNC messages. `RFB` owns protocol semantics and dispatches to decoders; `Display` owns only canvas rendering and viewport/scaling logic. This boundary lets the same `RFB` protocol logic run over either a WebSocket or an RTCDataChannel (both are normalized to the same `connecting`/`open`/`closing`/`closed` state model in `Websock`), and lets decoders be tested and reasoned about independently of transport concerns.

### Browser Cryptography as a Compatibility Layer, Not a General Library

`LegacyCrypto` (`public/novnc/core` crypto files) exists specifically to support protocol-mandated algorithms — DES-ECB/CBC for legacy VNC authentication, AES-EAX for RA2 session encryption, RSA PKCS#1 v1.5 for key exchange — that are not directly exposed by, or not suitable through, the browser's native Web Crypto API. It deliberately returns `null` for invalid block sizes or failed authentication instead of throwing in those specific cases, so callers must distinguish a dispatcher error (thrown) from a cryptographic-operation failure (`null` return). This is an explicit interoperability design, not a recommendation for new cryptographic work.

### Event Delivery Kept Synchronous and Minimal

`EventTargetMixin` (`public/novnc/core/util/eventtarget.js`) deliberately implements only `addEventListener`/`removeEventListener`/`dispatchEvent` backed by a `Map` of callback `Set`s, with synchronous delivery and no bubbling, capture, or one-time listeners. This keeps internal noVNC object communication cheap and predictable; any browser-DOM-like behavior beyond that must be built by the consumer at the integration boundary.

### Narrow, Extensible Protocol Coverage for RDP Clipboard

`rdp/protocol/pdu/cliprdr.js` implements only the clipboard negotiation and text-transfer sequence currently needed (`CB_MONITOR_READY` → `CB_CLIP_CAPS` → `CB_FORMAT_LIST` → `CB_FORMAT_DATA_REQUEST`/`RESPONSE`), while recognizing but not implementing other message types such as `CB_TEMP_DIRECTORY` and `CB_FILECONTENTS_REQUEST`. The module emits a single `clipboard` event with decoded UTF-16 text, leaving transport-level error propagation and file-content transfer as explicit, documented extension points rather than speculative generality.

### Presentation Components Own Rendering, Not Persistence

`ui-components.js` (`ModernModal`, `ModernCard`, `IconUploadComponent`) consistently owns DOM markup and interaction state but delegates persistence, upload transport, and domain-specific status decisions to caller-supplied callbacks (`onUpload`, `onRemove`, `onUrlInput`). This allows existing pages to adopt the shared components incrementally without rewriting their storage or API logic.

### Vendored, Generated Dependencies Treated as Build Output

`public/scripts/marked.js` is explicitly a generated UMD bundle based on an upstream project and is documented as not to be edited directly; the same treatment applies to the vendored Pako zlib implementation used by `Deflator`/`Inflate`. Changes to that behavior belong in the upstream source or build process, keeping the application code and vendored/generated code clearly separated.

## Runtime Dependencies

The service's core npm dependencies (from `package.json`) reflect the architecture above:

| Package | Version | Used for |
| --- | --- | --- |
| `express` | 4.22.3 | HTTP server and routing |
| `express-ws` | 5.0.2 | WebSocket upgrade handling within Express |
| `express-handlebars` | 7.1.3 | Server-rendered view templates |
| `ws` | 8.23.1 | WebSocket implementation |
| `cookie-session` | 2.1.1 | Session state |
| `@seald-io/nedb` | 4.1.2 | Embedded database |
| `node-forge` | 1.4.3 | Cryptographic and certificate operations |
| `otplib` | 12.0.1 | Two-factor authentication (TOTP) |
| `body-parser`, `multiparty` | 1.20.9, 4.3.0 | Request body and multipart upload parsing |
| `compression` | 1.8.2 | HTTP response compression |
| `cbor`, `archiver`, `yauzl` | 5.2.0, 7.0.1, 2.10.0 | Binary encoding and archive handling |
| `ua-parser-js`, `ua-client-hints-js` | 1.0.40, 0.1.2 | User-agent parsing |
| `ipcheck`, `minimist` | 0.1.0, 1.2.8 | IP validation and CLI argument parsing |

The embedded noVNC client (`public/novnc`) declares its own `public/novnc/package.json` with `version: 1.5.0`, tracked separately from the top-level `meshcentral` package.

## Where to Go Next

For environment configuration and local development workflows, see [Development](../README.md), [Environment Setup](../setup/environment.md), and [Local Development](../setup/local-development.md). For security practices, see [Security](../security/README.md); for test conventions, see [Testing](../testing/README.md); for contribution conventions, see [Contributing Guidelines](../contributing/guidelines.md). For installation and deployment paths, see the how-to guides under Getting Started referenced earlier in this document, as well as [installing the MeshCentral agent on a device](../../getting-started/how-to/install-the-meshcentral-agent-on-a-device.md) and [managing a MeshCentral server using meshctrl](../../getting-started/how-to/manage-a-meshcentral-server-using-meshctrl.md).
