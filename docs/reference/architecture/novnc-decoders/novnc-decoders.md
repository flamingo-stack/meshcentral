# Novnc Decoders

The Novnc Decoders module translates framebuffer rectangles received through the noVNC protocol into drawing operations on a display surface. It supports direct pixel data, copy operations, tiled encodings, run-length encodings, compressed streams, and image-based rectangles.

The decoders are incremental: each decoder reads from a socket-like receive queue, checks whether enough bytes are available, and returns `false` when the rectangle must be resumed after more network data arrives. Completed rectangles return `true` and update the display through operations such as `blitImage`, `fillRect`, `copyImage`, and `imageRect`.

## Architecture Overview

```mermaid
flowchart LR
    RFB["RFB Rectangle Dispatcher"] --> S["Websock Receive Queue"]
    RFB --> D["Selected Decoder"]
    D --> P["Decode Pixels or Image Data"]
    P --> V["Display Surface"]
    D --> I["Inflator"]
    I --> P
    S --> D
```

The module is protocol-facing rather than responsible for transport or display ownership. The socket supplies encoded bytes, while the display abstraction owns the final rendering behavior. The Novnc Core module provides the surrounding RFB, Websock, Inflator, and Display components that orchestrate these boundaries.

## Decoder Families

| Decoder | Encoding strategy | Display operation |
| --- | --- | --- |
| `CopyRectDecoder` | Reuses pixels already present in the display | `copyImage` |
| `RawDecoder` | Reads scanlines directly, with optional 8-bit expansion | `blitImage` |
| `RREDecoder` | Paints a background and subrectangles | `fillRect` |
| `HextileDecoder` | Processes a rectangle as 16 × 16 tiles | `blitImage` and `fillRect` |
| `TightDecoder` | Handles fill, JPEG, palette, copy, and gradient filters over zlib streams | `fillRect`, `imageRect`, and `blitImage` |
| `TightPNGDecoder` | Specializes Tight for PNG image rectangles | `imageRect` |
| `ZRLEDecoder` | Inflates 64 × 64 tiles using raw, solid, palette, and RLE modes | `blitImage` and `fillRect` |
| `JPEGDecoder` | Reconstructs a JPEG stream and caches reusable tables | `imageRect` |

## Incremental Decode Flow

```mermaid
flowchart TD
    Start["Rectangle Decode Request"] --> State["Restore Decoder State"]
    State --> Available{"Enough Bytes?"}
    Available -->|"No"| Pause["Return false and wait"]
    Available -->|"Yes"| Read["Consume Encoding Data"]
    Read --> Transform["Expand, Inflate, or Reconstruct Pixels"]
    Transform --> Draw["Issue Display Operation"]
    Draw --> More{"Rectangle Complete?"}
    More -->|"No"| Available
    More -->|"Yes"| Done["Return true"]
```

State is retained in decoder instances. Examples include pending raw scanlines, remaining RRE subrectangles, remaining Hextile tiles, Tight control and length fields, JPEG segments, and ZRLE compressed length. This allows a decoder to stop at a receive-queue boundary without losing its position.

## Sub-Module Documentation

The implementation is organized into focused decoder groups:

- [Direct And Area Decoders](direct_and_area_decoders.md) cover raw pixels, copy operations, background-plus-subrectangle rendering, and Hextile tiles.
- [Compressed And Image Decoders](compressed_and_image_decoders.md) cover JPEG, Tight, TightPNG, and ZRLE processing.

## Integration Boundaries

### Receive Queue

Every decoder expects a receive queue with queue-length checks such as `rQwait`, byte and integer readers such as `rQshift8`, `rQshift16`, and `rQshift32`, and byte-array readers such as `rQshiftBytes`. The surrounding Novnc Core implementation owns the transport and protocol components that provide this boundary.

### Display

Decoders emit normalized rendering commands rather than drawing directly to a canvas. Raw, Hextile, Tight, and ZRLE paths produce RGBA buffers; RRE and Tight fill paths use colors; CopyRect reuses an existing display region; JPEG and PNG paths pass encoded image data to the display. The display implementation is part of Novnc Core.

### Compression

Tight and ZRLE use an Inflator to maintain zlib state and expand compressed payloads. Tight maintains four independent streams and honors server-requested resets. ZRLE uses one stream per compressed rectangle. The Inflator implementation is part of Novnc Core.

## Error and Validation Behavior

The decoders reject malformed or unsupported protocol data instead of rendering it silently. Examples include illegal Hextile subencodings, missing JPEG frame markers, invalid JPEG lengths, unsupported Tight filters, TightPNG basic compression, unknown ZRLE subencodings, and palette or RLE lengths that exceed the tile bounds.

A `false` result is not an error: it indicates that the receive queue does not yet contain enough bytes. Exceptions indicate invalid encoding data or an unsupported combination of protocol features.

## Performance Characteristics

- Direct paths avoid unnecessary intermediate allocations where possible and reuse scratch buffers in Tight and ZRLE.
- Hextile reuses a 16 × 16 RGBA tile buffer.
- ZRLE reuses 64 × 64 pixel and tile buffers.
- Tight keeps four persistent inflators because the protocol can interleave compressed streams.
- JPEG caches quantization and Huffman table segments because servers may omit tables from later rectangles.
- Image encodings defer image decoding to the display layer through MIME-typed `image/jpeg` or `image/png` payloads.

## Operational Considerations

The decoder selected by the RFB protocol layer must match the server's announced rectangle encoding. Decoder instances should remain associated with the active connection so their incremental state, compression streams, and cached JPEG tables are not mixed between sessions. When a connection is reset, the surrounding protocol layer should discard or reinitialize decoder instances and their compression state.
