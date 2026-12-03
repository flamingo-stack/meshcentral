# Compressed And Image Decoders

The Compressed And Image Decoders module implements the compressed and image-based framebuffer encodings used by the noVNC client in MeshCentral. It converts protocol data read from a socket into display operations such as image blits, solid fills, and decoded pixel buffers.

The module contains four decoders:

- `JPEGDecoder` reconstructs JPEG images from protocol segments and supplies them to the display.
- `TightDecoder` handles Tight compression, including zlib streams, fill rectangles, JPEG rectangles, copy filtering, palette filtering, and gradient filtering.
- `TightPNGDecoder` specializes Tight decoding for PNG rectangles.
- `ZRLEDecoder` inflates tiled ZRLE data and expands raw, solid, palette, and run-length encoded tiles.

These decoders are part of the broader [Novnc Decoders](novnc-decoders.md) module. The related [Direct And Area Decoders](direct_and_area_decoders.md) module handles direct and area-oriented encodings such as raw and Hextile data.

## Module Responsibilities

The module has three primary responsibilities:

1. **Consume incremental socket data.** Each decoder checks the receive queue before reading. If a complete unit is not available, it preserves its state and returns `false` so the caller can retry after more network data arrives.
2. **Expand compressed representations.** Zlib streams, palettes, predictors, run lengths, and image segments are converted into display-ready data.
3. **Render decoded rectangles.** Decoders call the display abstraction rather than drawing directly. Depending on the encoding, they use `imageRect`, `fillRect`, or `blitImage`.

```mermaid
flowchart LR
    Server["VNC Server"] --> Socket["Socket Receive Queue"]
    Socket --> Dispatch["Framebuffer Decoder Dispatch"]
    Dispatch --> JPEG["JPEGDecoder"]
    Dispatch --> Tight["TightDecoder"]
    Dispatch --> TightPNG["TightPNGDecoder"]
    Dispatch --> ZRLE["ZRLEDecoder"]
    JPEG --> Display["Display Abstraction"]
    Tight --> Display
    TightPNG --> Display
    ZRLE --> Display
```

## Architecture Overview

Each decoder follows the same integration boundary: the caller supplies rectangle coordinates, dimensions, socket, display, and pixel depth to `decodeRect`. The implementations then read only their own encoding payload and issue display operations.

The socket is treated as an incremental source. Calls to `rQwait` test availability, while methods such as `rQshift8`, `rQshift16`, `rQshift32`, `rQshiftBytes`, and `rQpeekBytes` consume or inspect bytes. The display object is responsible for the final rendering operation.

```mermaid
flowchart TD
    Input["Rectangle Coordinates And Dimensions"] --> Decoder["Selected Decoder"]
    Decoder --> Read["Check And Read Socket Queue"]
    Read --> Transform["Parse Or Inflate Payload"]
    Transform --> Pixels["Image Bytes Or RGBA Pixels"]
    Pixels --> Render["Display Rendering Operation"]
    Read --> Retry["Incomplete Data: Return False"]
    Transform --> Error["Malformed Encoding: Throw Error"]
```

## Decoder Components

### JPEGDecoder

Source: [`public/novnc/core/decoders/jpeg.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/decoders/jpeg.js)

`JPEGDecoder` treats a framebuffer rectangle as a JPEG file. Its `decodeRect` method repeatedly calls `_readSegment` until it receives an end-of-image marker (`0xD9`). It then assembles the segments into one contiguous `Uint8Array` and sends the result to the display with the `image/jpeg` MIME type.

#### Segment Parsing

`_readSegment` performs marker-aware parsing:

- It requires the marker prefix `0xFF`.
- Standalone markers, including restart markers and end-of-image, are returned without a length field.
- Length-bearing segments include their marker, length, and payload in the returned byte array.
- Start-of-scan data is scanned until the JPEG entropy-coded stream reaches a non-stuffed marker. Byte-stuffed `0xFF 0x00` sequences and restart markers are not treated as the end of the scan.
- If the socket does not contain enough data, the method returns `null` and the rectangle remains incomplete.

#### Table Reuse

Some RealVNC servers omit quantization and Huffman tables after sending them once. The decoder therefore caches the most recently received quantization table segments and Huffman table segments. When a subsequent image has a start-of-frame marker but omits either table type, the cached segments are inserted immediately after the start-of-frame segment.

If no start-of-frame marker exists, the decoder rejects the image as illegal. After successful rendering, the segment list is cleared and the newly received tables replace the corresponding caches.

```mermaid
flowchart TD
    Start["Start JPEG Rectangle"] --> Segment["Read JPEG Segment"]
    Segment --> Complete["End Of Image Marker?"]
    Complete -->|"No"| Segment
    Complete -->|"Yes"| Tables["Collect Huffman And Quantization Tables"]
    Tables --> Frame["Find Start Of Frame"]
    Frame --> Inject["Insert Cached Tables When Omitted"]
    Inject --> Assemble["Assemble Contiguous JPEG Bytes"]
    Assemble --> Render["Display image/jpeg"]
    Render --> Cache["Update Table Cache And Reset State"]
```

### TightDecoder

Source: [`public/novnc/core/decoders/tight.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/decoders/tight.js)

`TightDecoder` implements the Tight encoding family. Its constructor creates four independent `Inflator` instances because Tight maintains up to four persistent zlib streams. It also stores the current control byte, filter, compressed-data length, palette, and reusable scratch storage.

#### Control Byte And Stream Selection

On the first call for a rectangle, `decodeRect` reads the compression-control byte. The low four bits request resets for zlib streams zero through three. The decoder resets the requested `Inflator` instances and logs each reset. The high four bits select the Tight subencoding:

| Control value | Operation |
| --- | --- |
| `0x08` | Solid fill rectangle |
| `0x09` | JPEG rectangle |
| `0x0A` | PNG rectangle, supported by `TightPNGDecoder` |
| Bit 3 clear | Basic Tight compression with a filter |
| Other values | Rejected as an illegal Tight encoding |

The control value is retained when a rectangle is incomplete. It is cleared only after the selected operation succeeds.

#### Fill And Image Rectangles

The fill path reads three bytes and calls `display.fillRect`. The JPEG path reads a variable-length payload and calls `display.imageRect` with `image/jpeg`.

Standard `TightDecoder` deliberately rejects PNG rectangles. `TightPNGDecoder` overrides that behavior and renders the payload with `image/png`.

#### Basic Compression

Basic Tight rectangles may specify one of three filters:

- **Copy filter:** Inflated three-byte RGB pixels are expanded to four-byte RGBA pixels with an alpha value of `255`.
- **Palette filter:** A one-byte color count and RGB palette precede indexed pixel data. Two-color data is bit-packed and expanded by `_monoRect`; larger palettes are expanded by `_paletteRect`.
- **Gradient filter:** Three-byte residual values are reconstructed using left, upper, and upper-left pixel predictions before being written as RGBA pixels.

For payloads shorter than twelve uncompressed bytes, the decoder bypasses zlib and reads the bytes directly. Larger payloads use the selected persistent zlib stream.

#### Length Encoding And Resumability

`_readData` reads a variable-length length prefix using up to three bytes. The first byte contributes seven bits, and continuation bits request additional bytes. Once the length is known, the method waits for the complete payload, consumes it, and resets `_len` to zero.

The `_ctl`, `_filter`, `_numColors`, and `_len` fields make the decoder safe to call repeatedly when a network packet ends in the middle of a rectangle.

### TightPNGDecoder

Source: [`public/novnc/core/decoders/tightpng.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/decoders/tightpng.js)

`TightPNGDecoder` extends `TightDecoder` and changes only the Tight operations that are specific to PNG mode:

- `_pngRect` reads the Tight payload and calls `display.imageRect` with `image/png`.
- `_basicRect` rejects basic compression, preventing a standard Tight payload from being interpreted as a TightPNG payload.

All shared control-byte handling, length decoding, zlib stream management, and state retention come from `TightDecoder`.

```mermaid
classDiagram
    class TightDecoder {
        +decodeRect()
        -_readData()
        -_basicRect()
        -_jpegRect()
        -_pngRect()
    }
    class TightPNGDecoder {
        -_pngRect()
        -_basicRect()
    }
    TightPNGDecoder --|> TightDecoder
```

### ZRLEDecoder

Source: [`public/novnc/core/decoders/zrle.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/decoders/zrle.js)

`ZRLEDecoder` inflates a complete compressed rectangle and processes it as tiles no larger than 64 by 64 pixels. Its constructor creates one `Inflate` instance plus reusable pixel and tile buffers sized for the maximum tile.

The rectangle begins with a four-byte big-endian compressed length. After the complete compressed payload is available, the decoder supplies it to the inflator and walks the rectangle in tile order.

#### ZRLE Subencodings

Each tile starts with a one-byte subencoding:

| Subencoding | Meaning | Rendering behavior |
| --- | --- | --- |
| `0` | Raw | Read one RGB pixel for every tile pixel and blit the RGBA result. |
| `1` | Solid | Read one RGB pixel and fill the complete tile. |
| `2` through `16` | Palette | Read a palette and packed palette indexes, then blit the expanded tile. |
| `128` | Run-length encoding | Read pixel and run-length pairs until the tile is full. |
| `130` through `255` | Palette run-length encoding | Read a palette and indexed values, with high-bit values carrying run lengths. |

`_readPixels` converts three-byte RGB input into four-byte RGBA output. Palette indexes are packed according to the palette size: one, two, or four bits per pixel. RLE lengths use repeated `255` extension bytes followed by a final byte, then add one to the accumulated value.

Palette RLE validates both the palette index and the resulting output length. Unknown subencodings, oversized indexes, and runs that exceed the tile size raise errors instead of writing outside the intended tile.

```mermaid
flowchart TD
    Header["Read Four-Byte Compressed Length"] --> Payload["Inflate Complete Rectangle"]
    Payload --> Tile["Select Next Tile Up To 64 By 64"]
    Tile --> Mode["Read Tile Subencoding"]
    Mode --> Raw["Raw RGB Pixels"]
    Mode --> Solid["Solid Pixel"]
    Mode --> Palette["Palette Pixels"]
    Mode --> Rle["Run-Length Pixels"]
    Mode --> PaletteRle["Palette Run-Length Pixels"]
    Raw --> Render["Blit Or Fill Tile"]
    Solid --> Render
    Palette --> Render
    Rle --> Render
    PaletteRle --> Render
    Render --> More["More Tiles?"]
    More -->|"Yes"| Tile
    More -->|"No"| Done["Reset Length And Return True"]
```

## Data Flow And Rendering Contract

The decoders do not own the socket or the display. They depend on two caller-provided abstractions:

- **Socket:** Provides receive-queue availability checks, integer reads, byte reads, peeking, skipping, and bulk transfers.
- **Display:** Provides `imageRect`, `fillRect`, and `blitImage` operations. The decoders pass coordinates and dimensions through unchanged.

The resulting rendering choices are summarized below:

| Decoder path | Display operation | Data supplied |
| --- | --- | --- |
| JPEG rectangle | `imageRect` | Complete `image/jpeg` byte stream |
| Tight JPEG rectangle | `imageRect` | Tight payload as `image/jpeg` |
| Tight PNG rectangle | `imageRect` | Tight payload as `image/png` |
| Tight fill | `fillRect` | Three-byte pixel |
| Tight copy, palette, or gradient | `blitImage` | RGBA pixel buffer |
| ZRLE raw, palette, or RLE | `blitImage` | RGBA tile buffer |
| ZRLE solid | `fillRect` | Three-byte pixel |

```mermaid
sequenceDiagram
    participant Caller
    participant Socket
    participant Decoder
    participant Display
    Caller->>Decoder: decodeRect rectangle and dependencies
    Decoder->>Socket: Check receive queue
    alt Payload incomplete
        Socket-->>Decoder: Not enough bytes
        Decoder-->>Caller: false
    else Payload available
        Decoder->>Socket: Consume encoding bytes
        Decoder->>Decoder: Decode compressed or image data
        Decoder->>Display: Render rectangle or tile
        Decoder-->>Caller: true
    end
```

## State Management

The decoders are stateful because protocol rectangles can span multiple socket reads and because some encodings intentionally reuse compression state.

### JPEG State

`JPEGDecoder` retains:

- `_segments` for the image currently being assembled.
- `_cachedQuantTables` for reusable quantization tables.
- `_cachedHuffmanTables` for reusable Huffman tables.

A successful image resets `_segments`. The table caches remain available for later images.

### Tight State

`TightDecoder` retains:

- `_ctl` while a control-selected rectangle is incomplete.
- `_filter` while a basic rectangle is being read.
- `_numColors` and `_palette` while palette metadata and indexed data are processed.
- `_len` while a variable-length Tight payload is being collected.
- Four persistent `_zlibs` streams across rectangles.
- `_scratchBuffer` for reusable palette conversion output.

The persistent streams must not be replaced with a single shared stream: the control byte identifies independent stream IDs, and each stream can carry history across rectangles.

### ZRLE State

`ZRLEDecoder` retains the expected compressed `_length`, one persistent `_inflator`, and two reusable maximum-tile buffers. Once the complete rectangle has been inflated and rendered, `_length` returns to zero for the next rectangle.

## Error Handling

The decoders distinguish incomplete network input from malformed protocol data:

- Insufficient bytes cause a `false` return, allowing the caller to retry.
- Invalid JPEG markers, missing start-of-frame markers, invalid JPEG lengths, illegal Tight control values, unsupported Tight filters, and unsupported TightPNG modes throw errors.
- Unknown ZRLE subencodings and invalid palette RLE bounds throw errors.

This distinction prevents a fragmented network packet from being treated as a protocol violation while still stopping on data that cannot be decoded safely.

## Performance Characteristics

The implementation reduces allocation and repeated setup in several ways:

- Tight uses four long-lived inflators instead of creating one for each rectangle.
- ZRLE reuses tile-sized pixel buffers.
- Tight palette conversion reuses a scratch buffer that grows only when a larger rectangle requires it.
- JPEG table caching avoids reconstructing omitted server-side tables.
- Small Tight payloads avoid zlib overhead and are copied directly.

The principal memory cost is proportional to the largest active rectangle or tile. Tight copy and gradient paths allocate an RGBA buffer for the rectangle, while ZRLE uses fixed buffers sized for a 64 by 64 tile.

## Integration Guidance

When integrating these decoders with the framebuffer dispatcher:

1. Select the decoder that matches the negotiated VNC encoding.
2. Reuse a decoder instance across rectangles so compression history and cached tables remain valid.
3. Call `decodeRect` again when it returns `false`; do not discard the instance or advance the protocol state externally.
4. Provide a display implementation that accepts the image MIME types and RGBA buffers used by the decoder.
5. Treat thrown errors as malformed or unsupported protocol data and handle them at the session or connection boundary.

For direct pixel and area encodings, use the neighboring [Direct And Area Decoders](direct_and_area_decoders.md) documentation. For the decoder family and its placement in the Novnc client, see [Novnc Decoders](novnc-decoders.md).
