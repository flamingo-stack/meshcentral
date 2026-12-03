# Rdp Cliprdr Pdu

The Rdp Cliprdr Pdu module implements the client side of the Remote Desktop Protocol (RDP) Clipboard Redirection (`cliprdr`) virtual channel. It builds clipboard protocol data units (PDUs), sends them through the channel transport, receives server messages, and exposes clipboard text through an event-driven interface.

The module is intentionally narrow: it handles channel framing and the currently supported clipboard negotiation and text-transfer sequence. It does not provide a user-interface clipboard adapter, persistent clipboard storage, or a general-purpose implementation of every `cliprdr` message defined by RDP.

## Scope and Responsibilities

The Rdp Cliprdr Pdu module is responsible for:

- Registering a client with the channel transport when the RDP connection is established.
- Wrapping clipboard PDUs in a channel header before transmission.
- Parsing the clipboard PDU header and dispatching supported message types.
- Negotiating the client clipboard capability set after `CB_MONITOR_READY`.
- Advertising a fixed set of clipboard formats.
- Responding to format-list and format-data requests.
- Encoding and decoding clipboard text as UTF-16 little-endian data.
- Emitting a `clipboard` event when text is received from the server.

The module does not currently complete every protocol branch. Temporary-directory handling is a placeholder, capability data received from the server is not persisted, and file-content requests are recognized but have no implementation.

## Architecture Overview

The implementation has two classes. `Cliprdr` owns the shared channel state and event-emitter behavior. `Client` extends it with transport listeners, protocol dispatch, PDU serialization, and clipboard state.

```mermaid
flowchart LR
    Transport["RDP Channel Transport"] --> Client["Client"]
    Client --> Cliprdr["Cliprdr Base State"]
    Client --> Parser["clipPDU Parser"]
    Client --> TypeSystem["Core Type System"]
    Client --> DataDefs["Clipboard Message Definitions"]
    Client --> ClipboardEvent["clipboard Event"]
    Parser --> Client
    TypeSystem --> Transport
```

## Components

### Cliprdr

`Cliprdr` extends Node.js `EventEmitter` and stores the state shared by clipboard-channel implementations:

- `transport`: the channel transport supplied to the constructor.
- `userId`: initialized to `0` and replaced when the transport emits `connect`.
- `serverCapabilities`: an initially empty capability collection.
- `clientCapabilities`: an initially empty capability collection.

The base class does not itself connect, send, or receive messages. Those operations are implemented by `Client`.

### Client

`Client` is the exported implementation and extends `Cliprdr`. Its constructor registers listeners for the transport's `connect`, `close`, and `error` events. The `connect` listener initializes connection-specific values and starts listening for `cliprdr` channel packets.

The class maintains `content`, a string used both as the local clipboard value to send and as the most recently received clipboard value. It emits `clipboard` when a format-data response is decoded.

The module exports only `Client`:

```javascript
const { Client } = require('./rdp/protocol/pdu/cliprdr');
```

The `Cliprdr` base class is used internally and is not included in `module.exports`.

## Dependencies and Data Model

The module uses four local dependencies:

| Dependency | Role |
| --- | --- |
| `../../core`.type | Constructs little-endian integers, structured components, binary strings, and deferred-length readers. |
| `events`.EventEmitter | Provides the `clipboard` event interface. |
| `./caps` | Imported for clipboard capability support; the current file does not directly use it. |
| `../../core`.log | Imported for logging; the current file does not directly use it. |
| `./data` | Supplies `clipPDU()` and `ClipPDUMsgType` definitions. |

The message layout is represented by `type.Component` objects. Integer fields use little-endian encodings such as `UInt16Le` and `UInt32Le`. Text payloads use `BinaryString` over a Node.js `Buffer` encoded as `ucs2`, which corresponds to the UTF-16 representation expected by this implementation.

## Channel Framing

Every outgoing clipboard message is wrapped by `send(message)` in a channel PDU header:

1. A 32-bit little-endian length equal to `message.size()`.
2. A 32-bit little-endian flag value of `0x13`.
3. The serialized clipboard message.

The flag value combines the first, last, and show-protocol channel flags as documented by the source comment. Incoming messages are expected to include an 18-byte transport/channel prefix before the clipboard PDU payload. The receive handlers therefore set the stream offset to `18` before reading protocol fields.

```mermaid
flowchart TD
    Message["Clipboard Message"] --> Size["Compute Message Size"]
    Size --> Header["Write Channel Length and Flags"]
    Header --> Frame["Append Clipboard PDU"]
    Frame --> Send["transport.send cliprdr"]
    Incoming["Incoming Channel Packet"] --> Skip["Set Stream Offset to 18"]
    Skip --> Read["Read clipPDU Header"]
    Read --> Dispatch["Dispatch by Message Type"]
```

## Connection Lifecycle

The transport controls connection timing. `Client` waits for the transport's `connect` event rather than initializing channel identifiers in its constructor.

When `connect` fires, `connect(gccCore, userId, channelId)` stores the supplied GCC core data, user identifier, and channel identifier. It then installs a one-shot `cliprdr` listener. Each received packet is handled and causes the next one-shot listener to be registered.

```mermaid
sequenceDiagram
    participant T as Transport
    participant C as Client
    participant S as RDP Server
    T-->>C: connect(gccCore, userId, channelId)
    C->>C: Store connection and channel state
    C->>T: Register one-shot cliprdr listener
    S-->>T: Clipboard channel packet
    T-->>C: cliprdr stream
    C->>C: Parse and dispatch packet
    C->>T: Register next one-shot cliprdr listener
```

The `close` and `error` listeners currently contain commented-out event forwarding. Consequently, this module does not currently re-emit transport closure or error events from those callbacks.

## Protocol State Flow

The supported interaction begins when the server reports that the remote monitor is ready. The client sends capabilities and a format list. Subsequent format-list and format-data exchanges transfer clipboard text.

```mermaid
flowchart TD
    Ready["CB_MONITOR_READY"] --> Caps["Send CB_CLIP_CAPS"]
    Caps --> Formats["Send CB_FORMAT_LIST"]
    Formats --> ListRequest["Receive CB_FORMAT_LIST"]
    ListRequest --> ListResponse["Send CB_FORMAT_LIST_RESPONSE"]
    ListResponse --> DataRequest["Send CB_FORMAT_DATA_REQUEST"]
    DataRequest --> DataResponseRequest["Receive CB_FORMAT_DATA_REQUEST"]
    DataResponseRequest --> DataResponse["Send CB_FORMAT_DATA_RESPONSE"]
    DataResponse["Receive CB_FORMAT_DATA_RESPONSE"] --> Emit["Emit clipboard Text"]
```

## Receiving and Dispatching Messages

`recv(s)` performs three steps:

1. Sets `s.offset` to `18`.
2. Reads the clipboard PDU with `data.clipPDU().read(s)`.
3. Selects a handler using `pdu.obj.header.obj.msgType.value`.

The implemented dispatch cases are:

| Message type | Handler or behavior |
| --- | --- |
| `CB_MONITOR_READY` | Calls `recvMonitorReadyPDU`, which sends capabilities and a format list. |
| `CB_FORMAT_LIST` | Calls `recvFormatListPDU`, which sends a format-list response and requests format data. |
| `CB_FORMAT_LIST_RESPONSE` | Calls `recvFormatListResponsePDU`; currently only resets the offset. |
| `CB_FORMAT_DATA_REQUEST` | Calls `recvFormatDataRequestPDU`, which sends the current clipboard text. |
| `CB_FORMAT_DATA_RESPONSE` | Calls `recvFormatDataResponsePDU`, decodes text, stores it, and emits `clipboard`. |
| `CB_TEMP_DIRECTORY` | Recognized but ignored. |
| `CB_CLIP_CAPS` | Calls `recvClipboardCapsPDU`; currently no capability fields are processed. |
| `CB_FILECONTENTS_REQUEST` | Recognized by the switch but has no action. |

After dispatch, `recv` registers another one-shot `cliprdr` listener. This preserves the module's sequential event-consumption model, but it also means that packets arriving outside the expected listener lifecycle depend on transport behavior and buffering.

## Outgoing PDUs

### Clipboard Capabilities

`sendClipboardCapsPDU()` sends one capability set with:

- Message type `CB_CLIP_CAPS`.
- No message flags.
- A data length of `0x10`.
- One capability set.
- Capability-set type `0x01`.
- Capability-set length `0x0c`.
- Protocol version `0x02`.
- Capability flags `0x02`.

This is a fixed capability structure rather than a serialization of the `clientCapabilities` property.

### Temporary Directory

`sendClientTemporaryDirectoryPDU(path = '')` is marked TODO. It currently ignores the `path` argument and constructs a fixed `D:\Vectors` UTF-16 string padded to the declared 520-byte field size. The method is not called by the current monitor-ready flow.

### Format List

`sendFormatListPDU()` advertises a fixed group of formats. The active entries include:

- Format ID `0xc004` with the UTF-16 name `Native`.
- Format IDs `0x0d`, `0x10`, `0x01`, and `0x07` with empty names.

Several additional formats are present only as commented-out code, including rich text and object-related formats. The declared data length is `0x24`, matching the currently active structure assembled by the method.

### Format-List Response and Data Request

`sendFormatListResponsePDU()` sends `CB_FORMAT_LIST_RESPONSE` with a success-style message flag of `0x01` and no payload. It immediately follows that response with `sendFormatDataRequestPDU()`.

`sendFormatDataRequestPDU(formartId = 0x0d)` requests format ID `0x0d`. The parameter name is misspelled as `formartId` in the source, but its value is serialized into the correctly named protocol field `requestedFormatId`.

### Format-Data Response

`sendFormatDataResponsePDU()` converts `content` to a UTF-16 buffer after appending a null character. It sends that buffer as the `requestedFormatData` field with message type `CB_FORMAT_DATA_RESPONSE`, flag `0x01`, and a data length equal to the buffer length.

## Clipboard Data Flow

The local clipboard API is `setClipboardData(content)`. It stores the supplied value in `this.content` and sends a new format list. The actual text is not sent immediately. Instead, the server must request the selected format through `CB_FORMAT_DATA_REQUEST`, at which point the client responds with the current `content` value.

Incoming text is decoded in `recvFormatDataResponsePDU(s)` by reading the stream buffer from byte offset `26` through two bytes before the end. The resulting UTF-16 string becomes `this.content` and is emitted as the only event currently produced by the module.

```mermaid
sequenceDiagram
    participant App as Clipboard Consumer
    participant C as Client
    participant S as RDP Server
    App->>C: setClipboardData(content)
    C->>C: Store content
    C->>S: CB_FORMAT_LIST
    S->>C: CB_FORMAT_LIST
    C->>S: CB_FORMAT_LIST_RESPONSE
    C->>S: CB_FORMAT_DATA_REQUEST
    S->>C: CB_FORMAT_DATA_REQUEST
    C->>S: CB_FORMAT_DATA_RESPONSE with UTF-16 content
    S->>C: CB_FORMAT_DATA_RESPONSE
    C->>App: clipboard event with decoded text
```

## Event Contract

The module emits:

| Event | Payload | Meaning |
| --- | --- | --- |
| `clipboard` | A decoded string | The server supplied clipboard text in a format-data response. |

No event is emitted for capabilities, monitor readiness, format-list completion, transport closure, or transport errors by the current implementation.

A consumer can subscribe after constructing the client:

```javascript
client.on('clipboard', (text) => {
    // Synchronize the received text with the application clipboard.
});
```

## Error Handling and Edge Cases

The current implementation has several operational constraints that maintainers should account for:

- The receive path assumes the stream has at least the expected 18-byte prefix and that `data.clipPDU()` can parse the following bytes.
- The format-data decoder assumes a UTF-16 payload with a trailing two-byte null terminator and removes the final two bytes unconditionally.
- There is no validation that an incoming format ID is supported before responding.
- `CB_FILECONTENTS_REQUEST` is not implemented, so file clipboard transfers are not supported by this module.
- Server capability data is not decoded into `serverCapabilities`.
- The temporary-directory method ignores its argument and is not part of the active negotiation path.
- Transport `close` and `error` notifications are currently swallowed by empty callbacks.
- A malformed or unexpected PDU does not have a local error boundary in `recv`; parsing errors therefore propagate according to the transport's event handling behavior.

## Extension Points

Future protocol work can be added without changing the channel framing contract:

1. Add message definitions to `./data` and extend the dispatch switch in `recv`.
2. Implement capability parsing in `recvClipboardCapsPDU` and populate `serverCapabilities`.
3. Replace the fixed format list with a negotiated list derived from application clipboard support.
4. Implement `CB_TEMP_DIRECTORY` and file-content request/response handling.
5. Validate message lengths and UTF-16 terminators before decoding.
6. Re-emit transport lifecycle errors and closure events for callers.
7. Replace the one-shot receive listener with a transport-safe packet-consumption strategy if concurrent channel packets are possible.

## Summary

The Rdp Cliprdr Pdu module provides a compact, event-driven RDP clipboard client. `Client` connects to the `cliprdr` channel, frames and parses PDUs, performs the monitor-ready and format negotiation sequence, and transfers clipboard text using UTF-16 data. Its current design covers basic text clipboard synchronization while leaving capability negotiation, temporary directories, file contents, comprehensive validation, and transport error propagation for future implementation.
