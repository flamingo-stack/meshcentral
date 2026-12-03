# Rfb And Websock

The Rfb And Websock module is the browser-side remote desktop transport and protocol layer for MeshCentral's embedded noVNC client. It combines the `RFB` controller with the `Websock` buffering adapter to establish a VNC session, negotiate authentication, exchange framebuffer data, and translate local browser input into VNC protocol messages.

The module is implemented by [`public/novnc/core/rfb.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/rfb.js) and [`public/novnc/core/websock.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/websock.js). `RFB` is the public session façade and protocol state machine. `Websock` is the byte-oriented transport abstraction used by `RFB` and by the framebuffer decoders.

## Purpose and Scope

The module provides four closely related responsibilities:

- Create and manage a VNC session over either a WebSocket URL or an already-created WebSocket or RTCDataChannel.
- Negotiate the RFB protocol version, security type, authentication, pixel format, and server capabilities.
- Parse server messages and framebuffer rectangles, delegating pixel decoding to the noVNC decoder modules.
- Convert keyboard, pointer, wheel, gesture, clipboard, resize, power, and viewport operations into VNC messages.

`Websock` deliberately does not interpret VNC messages. It only validates and adapts the raw channel, buffers binary input, exposes big-endian queue operations, and batches outgoing bytes. This separation lets `RFB` implement protocol semantics without depending on whether the underlying channel is a WebSocket or RTCDataChannel.

## Architecture Overview

```mermaid
flowchart LR
    App["MeshCentral UI"] --> RFB["RFB session controller"]
    RFB --> Websock["Websock byte queues"]
    Websock --> Channel["WebSocket or RTCDataChannel"]
    Channel --> Server["VNC server"]
    RFB --> Display["Display and canvas"]
    RFB --> Input["Keyboard and gesture handlers"]
    RFB --> Decoders["Framebuffer decoders"]
    RFB --> Security["Authentication and crypto"]
    Decoders --> Display
    Input --> RFB
```

The `RFB` constructor creates the display canvas, cursor, keyboard handler, gesture handler, decoder table, `Websock` instance, and resize observer. It registers transport callbacks before transitioning the session to `connecting`. The transport then delivers notifications; the actual binary payload remains in `Websock`'s receive queue until `RFB` consumes it.

## Components

### RFB

`meshcentral.public.novnc.core.rfb::RFB` is the session controller and public API. It owns connection state, protocol state, server capabilities, framebuffer dimensions, input state, viewport configuration, clipboard state, and the decoder registry.

Its main responsibilities are:

- Validate the target element and connection input.
- Create and attach the canvas and interaction handlers.
- Drive the connection state machine: `connecting`, `connected`, `disconnecting`, and permanent `disconnected`.
- Drive the initialization state machine: protocol version, security, authentication, security result, client initialization, and server initialization.
- Dispatch public events such as `connect`, `disconnect`, `desktopname`, `capabilities`, `clipboard`, `credentialsrequired`, `securityfailure`, and `bell`.
- Decode framebuffer updates and apply them to `Display`.
- Send input and control messages through `RFB.messages`.

The constructor accepts a target element, a URL or raw channel, and optional connection settings. The supported options include credentials, shared-session behavior, repeater ID, WebSocket subprotocols, and the deprecated dot-cursor option.

### Websock

`meshcentral.public.novnc.core.websock::Websock` is a high-performance buffering wrapper around a raw WebSocket-compatible channel. It supports both browser `WebSocket` and `RTCDataChannel` state values by normalizing them to `connecting`, `open`, `closing`, and `closed`.

Its main responsibilities are:

- Verify that an attached channel exposes `send`, `close`, `binaryType`, event properties, `protocol`, and `readyState`.
- Configure binary delivery with `binaryType = "arraybuffer"`.
- Buffer incoming messages in a receive queue and notify the owner when bytes are available.
- Expose big-endian readers such as `rQshift8`, `rQshift16`, `rQshift32`, `rQshiftBytes`, and `rQshiftStr`.
- Expose receive-queue lookahead and completeness checks through `rQpeek*`, `rQpeekBytes`, and `rQwait`.
- Buffer outgoing bytes with `sQpush8`, `sQpush16`, `sQpush32`, `sQpushBytes`, and `sQpushString`.
- Flush accumulated bytes as one binary channel send when the channel is open.
- Compact or grow the receive buffer while enforcing a 40 MiB maximum.

## Connection Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Connecting
    Connecting --> Connected: Server initialization succeeds
    Connecting --> Disconnecting: Error or user disconnect
    Connected --> Disconnecting: User or server disconnect
    Disconnecting --> Disconnected: Channel closes or timeout
    Disconnected --> [*]
```

The `RFB` object begins in an internal empty state and enters `connecting` during construction. That transition calls `_connect`, which opens or attaches the channel, appends the screen to the target, attaches input and cursor handlers, and starts observing screen size changes.

A successful server initialization enters `connected` and emits `connect`. A normal `disconnect()` enters `disconnecting`, removes handlers, releases the keyboard, detaches gestures and the cursor, closes the transport, removes the screen, and waits for the close event. A three-second timeout guarantees eventual transition to `disconnected`. Protocol failures mark the disconnect as unclean and emit `disconnect` with `detail.clean` set to `false`.

## RFB Initialization and Authentication

```mermaid
sequenceDiagram
    participant Client as "RFB client"
    participant Transport as "Websock"
    participant Server as "VNC server"

    Client->>Transport: Open or attach channel
    Transport-->>Client: open event
    Client->>Transport: Read server protocol version
    Client->>Transport: Send selected RFB version
    Client->>Transport: Read and select security type
    Client->>Transport: Perform authentication
    Client->>Transport: Send client initialization
    Server-->>Transport: Server initialization
    Client->>Transport: Set pixel format and encodings
    Client->>Transport: Request framebuffer update
    Client-->>Server: Connected event
```

The initialization state machine is advanced by `_initMsg` whenever the receive queue contains enough data:

1. **ProtocolVersion** reads the twelve-byte server banner. Versions are normalized to supported RFB 3.3, 3.7, or 3.8 behavior, with a maximum client version of 3.8. UltraVNC repeater banners are handled by sending a padded repeater ID.
2. **Security** reads the server's security list for newer protocol versions or a four-byte security scheme for older versions. The client selects the first supported type in server preference order.
3. **Authentication** dispatches to the selected mechanism. Supported paths include no authentication, standard VNC authentication, Tight authentication, VeNCrypt Plain, XVP, Apple Remote Desktop, Tight Unix Logon, RA2ne, and MS Logon II.
4. **SecurityResult** reads the four-byte result. Failed results may cause a security-reason message to be read for RFB 3.8 and later.
5. **ClientInitialisation** sends the shared-session flag.
6. **ServerInitialisation** reads display dimensions, pixel format, desktop name, and optional TightVNC capability data. It then configures the display, sends the client pixel format and encoding list, and enters `connected`.

Authentication can pause when credentials or server approval are required. `credentialsrequired` is dispatched with the required credential types, and `sendCredentials` resumes the state machine asynchronously. RA2ne additionally forwards server-verification events and supports `approveServer()`.

## Transport and Buffering Flow

```mermaid
flowchart TD
    Message["Binary channel message"] --> Receive["Websock receive queue"]
    Receive --> Wait["rQwait checks completeness"]
    Wait --> Header["RFB reads protocol header"]
    Header --> Payload["RFB reads payload bytes"]
    Payload --> Handler["Protocol handler or decoder"]
    Handler --> Display["Display update or event"]
    Outbound["RFB message builder"] --> SendQueue["Websock send queue"]
    SendQueue --> Flush["flush when channel is open"]
    Flush --> Channel["Binary channel send"]
```

Incoming channel events call `Websock._recvMessage`. The payload is appended to the receive queue, which is compacted when consumed bytes leave space at the beginning. If the message does not fit, the queue grows, doubling as needed and never exceeding 40 MiB. `Websock` then invokes the registered `message` callback without passing payload data; the owner reads it through queue methods.

`rQwait` is central to incremental parsing. Handlers inspect whether a complete header or payload is available and return without consuming incomplete data. This permits a VNC message to span multiple browser channel events. The optional rollback argument allows a handler to restore a header prefix when a later length-dependent check discovers that more bytes are needed.

Outgoing RFB message helpers append protocol fields in network byte order. `flush` sends the current send queue as a `Uint8Array` and resets the queue only when the channel is open.

## Framebuffer Updates

After initialization, `RFB._handleMessage` repeatedly invokes `_normalMsg` while data is available and display rendering is not flushing. Server message type zero enters `_framebufferUpdate`.

A framebuffer update contains a rectangle count followed by rectangle headers. Each header supplies position, dimensions, and a signed encoding identifier. `_handleRect` routes pseudo-encodings to specialized handlers and all ordinary encodings to the decoder table.

The constructor registers decoders for:

- Raw
- CopyRect
- RRE
- Hextile
- Tight
- TightPNG
- ZRLE
- JPEG

The decoder receives rectangle coordinates, dimensions, the shared `Websock`, the `Display`, and the configured framebuffer depth. The display is flipped after all rectangles in an update are processed. If rendering is pending, the update pauses until `Display.flush()` completes, preventing an unbounded rendering backlog.

The client advertises encodings in preference order, including quality and compression pseudo-encodings. It also advertises optional capabilities for desktop size, desktop naming, continuous updates, cursor modes, QEMU keyboard and LED events, fences, XVP power operations, and extended clipboard support.

## Input and Interaction Handling

`RFB` connects browser events to VNC messages while respecting `viewOnly` mode:

- Keyboard events are translated through the noVNC key table and XT scancode table. QEMU extended key events are used when the server advertises support.
- Caps Lock and Num Lock state is synchronized when the remote LED state is known.
- Mouse coordinates are converted from client coordinates to canvas coordinates and then to display coordinates.
- Mouse movement is rate limited to one message approximately every 17 milliseconds.
- Wheel deltas are accumulated and converted into VNC wheel button presses after a 50-pixel threshold.
- Touch gestures become clicks, drags, button presses, scroll-wheel events, or Control-modified zoom operations.
- `dragViewport` can consume a drag locally for viewport panning rather than sending it to the server.
- `focusOnClick`, `clipViewport`, `scaleViewport`, `resizeSession`, `background`, and `showDotCursor` alter local presentation or interaction behavior.

The public methods `sendKey`, `sendCtrlAltDel`, `focus`, `blur`, and `clipboardPasteFrom` provide application-level control without exposing the transport queue directly.

## Clipboard, Resize, and Server Extensions

### Clipboard

Standard server clipboard messages become `clipboard` events unless the session is view-only. Extended clipboard messages negotiate supported actions and formats, currently centered on text. Text sent to the server is UTF-8 encoded, normalized to protocol line endings, terminated as required, and compressed with `Deflator`. Received extended clipboard payloads are decompressed with `Inflator`, decoded as UTF-8, normalized, and dispatched as clipboard events.

### Remote Resize

The `ResizeObserver` watches the screen container. Viewport clipping and scaling are recalculated on resize. When `resizeSession` is enabled and the server has advertised ExtendedDesktopSize support, a debounced `setDesktopSize` request follows the browser resize. The first extended desktop-size update records the screen ID and flags needed for later requests.

### Continuous Updates and Fences

When the server sends EndOfContinuousUpdates, the client enables continuous updates for the full framebuffer. Fence requests are acknowledged with supported blocking flags while unsupported synchronization flags are ignored. These operations are serialized naturally because `RFB` processes incoming messages synchronously until a display flush is required.

### Power Operations

The XVP extension exposes a `power` capability. Once initialized by the server, `machineShutdown`, `machineReboot`, and `machineReset` send the corresponding XVP operation. Calls are ignored unless the negotiated XVP version supports the requested operation.

## Public API Summary

| API | Responsibility |
| --- | --- |
| `new RFB(target, urlOrChannel, options)` | Create a session and begin connecting. |
| `disconnect()` | Begin teardown and close the underlying channel. |
| `sendCredentials(creds)` | Continue an authentication flow paused for credentials. |
| `approveServer()` | Approve the server during RA2ne verification. |
| `sendKey(keysym, code, down)` | Send a key transition or a complete key press. |
| `sendCtrlAltDel()` | Send the standard three-key administrative sequence. |
| `clipboardPasteFrom(text)` | Send text to the remote clipboard. |
| `machineShutdown()` | Request a server shutdown through XVP. |
| `machineReboot()` | Request a server reboot through XVP. |
| `machineReset()` | Request a server reset through XVP. |
| `getImageData()` | Return display image data. |
| `toDataURL(type, encoderOptions)` | Export the display as a data URL. |
| `toBlob(callback, type, quality)` | Export the display as a blob. |
| `focus(options)` / `blur()` | Manage canvas focus. |

Important properties include `viewOnly`, `capabilities`, `clipViewport`, `clippingViewport`, `scaleViewport`, `resizeSession`, `showDotCursor`, `background`, `qualityLevel`, and `compressionLevel`. Changing quality or compression while connected causes the client encoding list to be resent.

## Events

| Event | Meaning |
| --- | --- |
| `connect` | The RFB handshake and server initialization completed. |
| `disconnect` | The session ended, with a `clean` detail flag. |
| `credentialsrequired` | Authentication needs application-provided credentials. |
| `securityfailure` | Authentication or security negotiation failed. |
| `serververification` | RA2ne requires server verification. |
| `desktopname` | The server desktop name changed. |
| `capabilities` | A server capability, such as power control, changed. |
| `clipboard` | Remote clipboard text is available. |
| `bell` | The server requested a bell notification. |
| `clippingviewport` | The effective clipping state changed. |

## Error Handling and Operational Constraints

The module treats incomplete data as normal and waits for more bytes rather than attempting partial parsing. Unsupported protocol versions, security types, encodings, message types, malformed extension payloads, invalid state transitions, and unexpected channel closures call `_fail` or emit a security failure. `_fail` records an unclean disconnect and forces teardown so callers do not remain in a half-connected state.

Consumers should provide a secure browser context because the implementation relies on modern browser APIs and logs an error when `window.isSecureContext` is false. A raw channel supplied to `RFB` must implement the WebSocket and RTCDataChannel-compatible properties validated by `Websock.attach`. A channel that is already closed cannot be attached for a new session.

## Related Module Boundaries

The Rfb And Websock module coordinates several neighboring noVNC responsibilities without owning their implementations:

- Display rendering, keyboard handling, and gesture recognition are delegated to the display-and-input components in the parent noVNC core module.
- Compression used by extended clipboard messages is delegated to the compression utilities in the parent noVNC core module.
- DES, RA2ne, and other authentication primitives are delegated to the crypto-and-auth components in the parent noVNC core module.
- Raw and compressed framebuffer formats are delegated to the noVNC decoder components listed in the module tree.
- Integer conversion, string encoding, browser coordinate conversion, event capture, and cursor management are utility dependencies of the noVNC core.

This boundary keeps `RFB` responsible for session orchestration and protocol semantics while specialized components handle rendering, cryptography, compression, input normalization, and pixel decoding.

## Source Files

- [`public/novnc/core/rfb.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/rfb.js) — RFB session controller, protocol handlers, message builders, input mapping, and extension support.
- [`public/novnc/core/websock.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/websock.js) — WebSocket and RTCDataChannel adapter with receive and send queues.
