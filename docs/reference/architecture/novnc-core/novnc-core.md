# Novnc Core

## Purpose

Novnc Core is the browser-side remote desktop engine embedded in MeshCentral. It provides the protocol, transport, authentication, compression, display, and input components required to establish and operate a noVNC session.

The module connects the RFB protocol state machine to browser capabilities and remote desktop data:

- Establishes and manages VNC sessions.
- Negotiates protocol versions, security, authentication, pixel formats, and capabilities.
- Transports binary data over WebSocket-compatible channels.
- Decodes compressed and encoded framebuffer updates.
- Renders remote display data in the browser.
- Converts keyboard, pointer, touch, clipboard, and viewport actions into VNC messages.
- Provides cryptographic and compression primitives used during session negotiation and data exchange.

## Repository Structure

```text
public/
├── js/
│   └── ui-components.js
├── novnc/
│   ├── app/
│   │   └── localization.js
│   └── core/
│       ├── compression-utils
│       │   ├── deflator.js
│       │   └── inflator.js
│       ├── crypto
│       ├── decoders
│       │   ├── direct-and-area-decoders
│       │   └── compressed-and-image-decoders
│       ├── input/
│       │   ├── gesturehandler.js
│       │   └── keyboard.js
│       ├── display.js
│       ├── rfb.js
│       └── websock.js
└── ...
```

The primary Novnc Core components are located under [`public/novnc/core`](https://github.com/flamingo-stack/meshcentral/tree/main/public/novnc/core).

Supporting noVNC-related modules include:

- [`public/js/ui-components.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/js/ui-components.js)
- [`public/novnc/app/localization.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/app/localization.js)
- [`public/novnc/core/crypto`](https://github.com/flamingo-stack/meshcentral/tree/main/public/novnc/core/crypto)
- [`public/novnc/core/decoders`](https://github.com/flamingo-stack/meshcentral/tree/main/public/novnc/core/decoders)
- [`public/novnc/core/util`](https://github.com/flamingo-stack/meshcentral/tree/main/public/novnc/core/util)

## Architecture Overview

```mermaid
flowchart TD
    Client["MeshCentral Browser Client"] --> RFB["RFB Session Controller"]
    RFB --> Websock["Websock Transport Buffer"]
    Websock --> Channel["WebSocket or RTCDataChannel"]
    RFB --> Auth["Crypto and Auth"]
    RFB --> Decoder["Framebuffer Decoders"]
    Decoder --> Compression["Compression Utils"]
    Decoder --> Display["Display Renderer"]
    Client --> Keyboard["Keyboard Input"]
    Client --> Gesture["Gesture Input"]
    Keyboard --> RFB
    Gesture --> RFB
    Display --> Canvas["Browser Canvas"]
    Utils["Core Utilities"] --> RFB
    Utils --> Decoder
```

`RFB` coordinates the session and delegates specialized work to transport, authentication, decoding, rendering, and input components. `Websock` handles byte buffering without interpreting VNC protocol messages. Decoders transform framebuffer updates into display operations, while `Display` maintains and presents the remote framebuffer.

## Core Component Documentation

### Compression Utils

Compression Utils provides stateful zlib compression and decompression wrappers for binary protocol data:

- `Deflator` compresses byte arrays.
- `Inflate` incrementally expands compressed input.
- Vendored Pako and `ZStream` implementations provide the underlying zlib behavior.

Source references:

- [`deflator.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/deflator.js)
- [`inflator.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/inflator.js)

### Crypto and Auth

Crypto and Auth implements the authentication primitives and state machine used during VNC session setup:

- `DES` supports legacy VNC authentication.
- `RA2Cipher` supports authenticated session encryption.
- `RSAAESAuthenticationState` coordinates RSA-assisted authentication, credential handling, server-key verification, and protocol validation.

Source references:

- [`des.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/des.js)
- [`ra2cipher.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/ra2cipher.js)
- [`rsaaesauthenticationstate.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/rsaaesauthenticationstate.js)

### Display and Input

Display and Input forms the browser interaction layer:

- `Display` manages the logical framebuffer, viewport, scaling, damaged regions, and canvas rendering.
- `Keyboard` translates browser keyboard events into VNC key events.
- `GestureHandler` recognizes touch gestures such as taps, drags, long presses, and pinches.

Source references:

- [`display.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/display.js)
- [`gesturehandler.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/input/gesturehandler.js)
- [`keyboard.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/input/keyboard.js)

### Rfb and Websock

Rfb and Websock provide the session protocol and transport boundary:

- `RFB` negotiates the VNC connection, processes server messages, and emits protocol operations.
- `Websock` buffers incoming and outgoing bytes and exposes big-endian queue operations.
- The separation allows the RFB protocol to operate over WebSocket and RTCDataChannel transports.

Source references:

- [`rfb.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/rfb.js)
- [`websock.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/websock.js)

## Data Flow

```mermaid
sequenceDiagram
    participant Server as VNC Server
    participant Transport as Websock Transport
    participant RFB as RFB Controller
    participant Decoder as Framebuffer Decoder
    participant Display as Display Renderer
    participant Input as Keyboard or Gesture Input

    Server->>Transport: Send VNC protocol bytes
    Transport->>RFB: Provide buffered messages
    RFB->>Decoder: Dispatch framebuffer rectangle
    Decoder->>Display: Submit decoded pixels
    Display->>Display: Update browser canvas
    Input->>RFB: Emit local input event
    RFB->>Transport: Encode VNC input message
    Transport->>Server: Send binary protocol bytes
```

## Module Boundaries

Novnc Core owns browser-side VNC session behavior but does not define the MeshCentral server or network service. Its main boundaries are:

- The transport boundary through `Websock`.
- The protocol boundary through `RFB`.
- The decoding boundary through the decoder modules.
- The rendering boundary through `Display`.
- The browser input boundary through `Keyboard` and `GestureHandler`.
- The security boundary through the Crypto and Auth components.
- The binary transformation boundary through Compression Utils.

Together, these components provide the complete client-side foundation for interactive remote desktop sessions in MeshCentral.