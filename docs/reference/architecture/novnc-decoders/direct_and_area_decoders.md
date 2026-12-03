# Direct And Area Decoders

The Direct And Area Decoders module contains the noVNC framebuffer decoders used for direct pixel data and area-oriented drawing operations. It translates RFB rectangle payloads from the socket receive queue into display updates. The module supports copy operations, uncompressed pixel rows, background-and-subrectangle encoding, and tiled updates.

The module is a child of [Novnc Decoders](novnc-decoders.md). Its decoders are selected by the surrounding framebuffer-update dispatcher when an RFB rectangle advertises one of the supported encodings.

## Responsibilities

The Direct And Area Decoders module is responsible for:

- Reading only the bytes required by the current rectangle or tile from the receive queue.
- Pausing safely when a complete rectangle has not arrived yet.
- Preserving decoder state across calls for fragmented socket input.
- Converting protocol pixels into the display's RGBA representation where required.
- Applying decoded content through the display abstraction rather than manipulating a canvas directly.
- Validating Hextile subencoding values before interpreting tile data.

It does not own socket transport, framebuffer-update dispatch, pixel-format negotiation, or canvas management. Those concerns are supplied by the surrounding noVNC core.

## Architecture Overview

Each decoder exposes a `decodeRect` method with the same operational contract. The caller supplies rectangle geometry, the socket receive queue, the display target, and the negotiated color depth. The decoder consumes input incrementally and returns `true` when the rectangle is complete or `false` when more socket data is needed.

```mermaid
flowchart LR
    Dispatcher["Framebuffer Update Dispatcher"] --> Decoder["Selected Rectangle Decoder"]
    Decoder --> Queue["RFB Receive Queue"]
    Decoder --> Display["Display Abstraction"]
    Queue --> Decoder
    Display --> Screen["Rendered Framebuffer"]
    Decoder --> State["Incremental Decoder State"]
```

The four implementations differ in how they transform the payload:

```mermaid
flowchart TD
    Input["RFB Rectangle"] --> Copy["CopyRect Decoder"]
    Input --> Raw["Raw Decoder"]
    Input --> Rre["RRE Decoder"]
    Input --> Hextile["Hextile Decoder"]
    Copy --> CopyOp["Display Copy Operation"]
    Raw --> PixelRows["RGBA Scanlines"]
    Rre --> FilledAreas["Background And Subrectangles"]
    Hextile --> Tiles["16 By 16 Tile Updates"]
```

## Common Decode Contract

All four decoders implement:

```text
decodeRect(x, y, width, height, sock, display, depth) -> boolean
```

The arguments have these roles:

| Argument | Purpose |
| --- | --- |
| `x`, `y` | Destination rectangle origin in framebuffer coordinates. |
| `width`, `height` | Rectangle dimensions in pixels. |
| `sock` | Receive-queue interface used to test and consume protocol bytes. |
| `display` | Rendering abstraction used to copy, fill, or blit pixels. |
| `depth` | Negotiated pixel depth used by the Raw decoder. |

A `false` result means that decoding must resume after additional bytes are received. A `true` result means that the decoder has completed the rectangle, including the zero-area case. Stateful decoders retain their progress in instance fields, so the dispatcher must reuse the same decoder instance while a rectangle is incomplete.

The socket methods used by this module are:

- `rQwait(label, byteCount)`: checks whether the requested number of bytes is available and records a protocol-specific wait label.
- `rQshift8`, `rQshift16`, and `rQshift32`: consume unsigned integer values.
- `rQshiftBytes(byteCount, copy)`: consume a byte sequence.
- `rQpeek8` and `rQpeekBytes(byteCount)`: inspect bytes without consuming them.

## CopyRect Decoder

Source: [`public/novnc/core/decoders/copyrect.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/decoders/copyrect.js)

`CopyRectDecoder` handles rectangles whose pixels already exist elsewhere in the framebuffer. It reads two 16-bit offsets, `deltaX` and `deltaY`, after confirming that four bytes are available. It then asks the display to copy the source area into the destination area.

```mermaid
sequenceDiagram
    participant D as Dispatcher
    participant C as CopyRect Decoder
    participant S as Receive Queue
    participant V as Display
    D->>C: decodeRect geometry and dependencies
    C->>S: Wait for 4 bytes
    S-->>C: deltaX and deltaY
    C->>V: copyImage(deltaX, deltaY, x, y, width, height)
    V-->>D: Rectangle complete
```

### Behavior

1. Wait for the four-byte payload.
2. Read the horizontal and vertical source offsets as unsigned 16-bit values.
3. Return immediately for a zero-width or zero-height rectangle after consuming the payload.
4. Call `display.copyImage` for non-empty rectangles.
5. Return `true` because CopyRect has no multi-stage state.

The `depth` parameter is accepted for interface compatibility but is not used. The display abstraction is responsible for interpreting the copy coordinates and preserving the correct source pixels when areas overlap.

## Raw Decoder

Source: [`public/novnc/core/decoders/raw.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/decoders/raw.js)

`RawDecoder` renders uncompressed scanlines. It maintains `_lines`, the number of rows still to consume, so a partially received rectangle can resume at the correct row.

For each row, the decoder calculates a protocol pixel size based on `depth`:

- At depth `8`, each pixel occupies one byte and is expanded to four RGBA bytes.
- At other supported depths in this implementation, each pixel occupies four bytes.

The eight-bit conversion extracts three two-bit color channels from each source byte. Red uses bits 0–1, green uses bits 2–3, and blue uses bits 4–5. Each two-bit value is scaled from the range 0–3 to 0–255. Alpha is then forced to 255 for every pixel.

```mermaid
flowchart TD
    Start["Start Raw Rectangle"] --> Empty{"Zero Width Or Height?"}
    Empty -->|"Yes"| Done["Return Complete"]
    Empty -->|"No"| Setup["Set Remaining Lines"]
    Setup --> Wait["Wait For One Scanline"]
    Wait --> Available{"Bytes Available?"}
    Available -->|"No"| Pause["Return Incomplete"]
    Available -->|"Yes"| Read["Read Scanline"]
    Read --> Convert{"Depth Is 8?"}
    Convert -->|"Yes"| Expand["Expand Packed Channels To RGBA"]
    Convert -->|"No"| Opaque["Force Alpha To 255"]
    Expand --> Opaque
    Opaque --> Blit["Blit One Row"]
    Blit --> More{"Rows Remaining?"}
    More -->|"Yes"| Wait
    More -->|"No"| Done
```

### Incremental Row Processing

For a rectangle of width `width`, each row requires `width * pixelSize` bytes. The decoder waits for one complete row rather than requiring the entire rectangle to be buffered. Once a row is available, it computes its destination as:

```text
curY = y + (height - remainingLines)
```

It then calls `display.blitImage(x, curY, width, 1, data, 0)` and decrements `_lines`. This limits the amount of data held while retaining correct ordering when network packets split a rectangle between rows.

### State Reset Assumption

`_lines` is initialized to zero and is set from `height` when a new rectangle begins. The surrounding dispatcher must not reuse an incomplete decoder instance for an unrelated rectangle. After the final row, `_lines` returns to zero, allowing the next rectangle to initialize its own row count.

## RRE Decoder

Source: [`public/novnc/core/decoders/rre.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/decoders/rre.js)

`RREDecoder` renders a rectangle as one background color followed by a count of colored subrectangles. It stores the remaining subrectangle count in `_subrects` so the payload can be consumed over multiple calls.

The initial RRE payload requires:

- Four bytes for the subrectangle count.
- Four bytes for the background color.

The decoder fills the complete destination rectangle with the background color. Each subrectangle then contains four bytes of color and four 16-bit values: `sx`, `sy`, `swidth`, and `sheight`. These offsets are relative to the enclosing rectangle.

```mermaid
flowchart TD
    Begin["Begin RRE Rectangle"] --> Header["Read Subrectangle Count And Background"]
    Header --> Fill["Fill Complete Rectangle With Background"]
    Fill --> Check{"Subrectangles Remaining?"}
    Check -->|"Yes"| Wait["Wait For Color And Geometry"]
    Wait --> Ready{"Payload Available?"}
    Ready -->|"No"| Pause["Return Incomplete"]
    Ready -->|"Yes"| Draw["Fill Relative Subrectangle"]
    Draw --> Check
    Check -->|"No"| Complete["Return Complete"]
```

### Rendering Order

The background is applied before any subrectangle. Subrectangles are processed in wire order, and later subrectangles can overwrite earlier ones if the protocol supplies overlapping geometry. The display calls are:

- `display.fillRect(x, y, width, height, color)` for the background.
- `display.fillRect(x + sx, y + sy, swidth, sheight, color)` for each subrectangle.

The decoder does not perform bounds checks on subrectangle coordinates; the protocol dispatcher and display layer are expected to provide the relevant framebuffer safety guarantees.

## Hextile Decoder

Source: [`public/novnc/core/decoders/hextile.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/decoders/hextile.js)

`HextileDecoder` divides a rectangle into tiles no larger than 16 by 16 pixels. Each tile begins with a one-byte subencoding that determines whether the tile is raw or uses a background, foreground, and optional subrectangle representation.

The decoder tracks:

| Field | Role |
| --- | --- |
| `_tiles` | Number of tiles still to process. |
| `_tilesX`, `_tilesY` | Tile grid dimensions. |
| `_totalTiles` | Total tiles in the current rectangle. |
| `_lastsubencoding` | Previous tile encoding, used for the blank-after-raw case. |
| `_background` | Current background color for encoded tiles. |
| `_foreground` | Current foreground color for encoded tiles. |
| `_tileBuffer` | Reusable 16 by 16 RGBA staging buffer. |

The tile grid is computed with ceiling division. Edge tiles use the remaining width or height, so a rectangle does not need to be aligned to a 16-pixel boundary.

```mermaid
flowchart TD
    Rect["Hextile Rectangle"] --> Grid["Calculate 16 By 16 Tile Grid"]
    Grid --> Header["Peek Tile Subencoding"]
    Header --> Validate{"Subencoding At Most 30?"}
    Validate -->|"No"| Error["Throw Illegal Subencoding Error"]
    Validate -->|"Yes"| Size["Calculate Complete Tile Payload Size"]
    Size --> Wait["Wait For Complete Tile"]
    Wait --> Available{"Tile Available?"}
    Available -->|"No"| Pause["Return Incomplete"]
    Available -->|"Yes"| Consume["Consume Subencoding And Tile Data"]
    Consume --> Mode{"Raw Tile?"}
    Mode -->|"Yes"| RawTile["Blit Raw Tile"]
    Mode -->|"No"| Paint["Paint Background And Subrectangles"]
    RawTile --> Next{"Tiles Remaining?"}
    Paint --> Next
    Next -->|"Yes"| Header
    Next -->|"No"| Complete["Return Complete"]
```

### Subencoding Flags

The implementation recognizes these bit flags:

| Bit | Name | Effect |
| --- | --- | --- |
| `0x01` | Raw | Tile contains `width * height * 4` bytes of pixel data. |
| `0x02` | Background | A new four-byte background color follows. |
| `0x04` | Foreground | A new four-byte foreground color follows. |
| `0x08` | AnySubrects | A subrectangle count and subrectangle data follow. |
| `0x10` | SubrectsColoured | Each subrectangle carries its own four-byte color. |

Values above 30 are rejected as illegal. Before consuming a tile, the decoder calculates the complete payload size, including optional colors, the subrectangle count, and each subrectangle's geometry and optional color. This prevents it from partially applying a tile when the receive queue does not yet contain all of its bytes.

### Raw Tiles

For a raw tile, the decoder reads four bytes per pixel, forces every alpha byte to 255, and calls `display.blitImage` with the tile coordinates and dimensions. The tile buffer is not needed for this path.

### Encoded Tiles

For a non-raw tile, the decoder starts by filling `_tileBuffer` with the current background color. It then applies each subrectangle into the staging buffer:

- The packed position byte stores the subrectangle's x offset in its high nibble and y offset in its low nibble.
- The packed size byte stores width minus one in its high nibble and height minus one in its low nibble.
- Colored subrectangles read a color from the stream; otherwise the current foreground color is reused.

Once all subrectangles are applied, `_finishTile` blits the completed staging buffer to the display. Blank tiles reuse the current background color. A blank tile immediately after a raw tile is ignored as a protocol compatibility behavior, and the decoder records this decision through the noVNC logging utility.

## Data Flow And Backpressure

The decoders are designed around a non-blocking receive queue. They never wait synchronously for network input. Instead, they check availability before each atomic unit of work and return `false` when the unit is incomplete.

```mermaid
sequenceDiagram
    participant Net as Network Input
    participant Q as Receive Queue
    participant D as Decoder
    participant V as Display
    Net->>Q: Append RFB bytes
    Q-->>D: Decode invocation
    D->>Q: Check required byte count
    alt Bytes incomplete
        Q-->>D: Not enough data
        D-->>Q: Return false and preserve state
        Net->>Q: Append remaining bytes
    else Bytes complete
        Q-->>D: Payload available
        D->>Q: Consume payload
        D->>V: Apply display operation
        D-->>Q: Return true or continue
    end
```

This pattern is especially important for Raw, RRE, and Hextile rectangles. Raw resumes by row, RRE resumes by subrectangle, and Hextile resumes by tile. CopyRect requires only one four-byte payload and therefore completes in one stage.

## Display Operations

The module uses three display operations:

| Operation | Used By | Purpose |
| --- | --- | --- |
| `copyImage` | CopyRect | Copies an existing framebuffer area. |
| `fillRect` | RRE and Hextile | Paints a solid-color rectangle. |
| `blitImage` | Raw and Hextile | Writes RGBA pixel data at a destination. |

The decoders normalize pixels that they produce directly to opaque RGBA data by setting alpha to 255. Solid-color operations pass protocol color bytes through to the display abstraction.

## Integration Considerations

- **Decoder selection:** The parent noVNC decoder layer must map RFB encoding identifiers to these implementations and maintain the active instance while `decodeRect` returns `false`.
- **Receive queue ownership:** A decoder assumes that `sock` exposes the noVNC receive-queue API. It must not be passed a generic stream without those methods.
- **Display ownership:** The display object must implement the copy, fill, and blit methods used by the selected decoder.
- **Depth negotiation:** Raw decoding relies on the negotiated `depth` value. The implementation has explicit handling for depth 8 and treats other depths as four-byte pixels.
- **Rectangle boundaries:** RRE subrectangles and Hextile geometry are interpreted relative to the current rectangle. The caller should ensure that rectangle metadata came from a valid framebuffer-update message.
- **State lifecycle:** Stateful decoder instances must not be mixed between concurrent rectangles. A new rectangle starts only after the previous decoder reports completion.

## Failure And Recovery Behavior

The normal incomplete-input path is not an error: `rQwait` causes the decoder to return `false`, and the caller retries after more bytes arrive. Hextile has one explicit validation failure: a subencoding greater than 30 raises an `Error` because it cannot be interpreted safely by this implementation.

After a successful rectangle, the state counters return to zero through normal processing. If a higher-level dispatcher aborts a rectangle midway, it should discard the decoder instance or otherwise reset its state before processing unrelated data.

## Source Summary

| Decoder | Source File | Primary Rendering Strategy |
| --- | --- | --- |
| CopyRect Decoder | [`copyrect.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/decoders/copyrect.js) | Copy an existing framebuffer area. |
| Raw Decoder | [`raw.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/decoders/raw.js) | Decode uncompressed scanlines. |
| RRE Decoder | [`rre.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/decoders/rre.js) | Fill a background and draw colored subrectangles. |
| Hextile Decoder | [`hextile.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/decoders/hextile.js) | Decode 16 by 16 tiles using raw or subrectangle data. |
