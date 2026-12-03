# Compression Utils

## Purpose

The Compression Utils module provides the stateful zlib compression and decompression primitives used by the noVNC portion of MeshCentral. It wraps the vendored Pako zlib implementation with a small, typed-array-oriented API:

- `Deflator` compresses byte arrays and returns a new `Uint8Array`.
- `Inflate` incrementally accepts compressed input, expands one expected-size block, and can reset the decompression stream.

The module is intended for binary protocol data rather than text. Callers are responsible for framing, tracking the expected uncompressed length, and coordinating the compressor or decompressor with the surrounding noVNC protocol flow.

## Module Location

The implementation is under `public/novnc/core`:

- [`Deflator`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/deflator.js)
- [`Inflate`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/inflator.js)

Both classes depend on the vendored Pako zlib modules and `ZStream`. No external application service or network endpoint is defined here; the classes operate entirely on in-memory byte buffers.

## Architecture Overview

Compression Utils contains two complementary stream wrappers. `Deflator` owns a persistent compression stream and emits output after each full flush. `Inflate` owns a persistent decompression stream, receives input through `setInput`, and writes exactly the number of bytes requested by `inflate(expected)`.

```mermaid
flowchart LR
    Caller["noVNC Protocol Caller"] -->|"uncompressed bytes"| Deflator["Deflator"]
    Deflator -->|"compressed Uint8Array"| Transport["Protocol Transport"]
    Transport -->|"compressed bytes"| Inflator["Inflate"]
    Inflator -->|"setInput and inflate expected"| Caller
    Deflator -->|"deflateInit and deflate"| Pako["Vendored Pako zlib"]
    Inflator -->|"inflateInit, inflateReset, and inflate"| Pako
    Deflator --> DeflateStream["ZStream"]
    Inflator --> InflateStream["ZStream"]
```

## Responsibilities

### Deflator

`Deflator` adapts the Pako `deflate` API to a single-call operation for each input byte array while retaining the underlying zlib stream between calls.

Its constructor:

1. Creates a `ZStream` instance.
2. Allocates an initial output buffer of `102400` bytes.
3. Initializes the stream with `Z_DEFAULT_COMPRESSION`.

Its `deflate(inData)` method then:

1. Assigns the input `Uint8Array` to the stream and resets the input cursor.
2. Uses the reusable output buffer for the first compression pass.
3. Calls Pako `deflate` with `Z_FULL_FLUSH`.
4. Detects a negative zlib return value and throws `Error("zlib deflate failed")`.
5. Allocates additional output chunks if the first buffer cannot hold all compressed data.
6. Concatenates all chunks into one contiguous `Uint8Array`.
7. Clears the stream's input references before returning.

Because the stream is retained, a `Deflator` instance should normally be reused for the same logical compressed stream. It should not be shared concurrently across unrelated callers.

### Inflate

`Inflate` adapts the Pako `inflate` API to callers that know the expected uncompressed block length.

Its constructor:

1. Creates a `ZStream` instance.
2. Allocates an initial `102400`-byte output buffer.
3. Initializes the decompression stream with `inflateInit`.

The `setInput(data)` method establishes the compressed input and resets the stream's input cursor. Passing a falsy value clears the input reference and counters. The implementation explicitly notes that clearing input does not flush remaining data.

The `inflate(expected)` method:

1. Enlarges the output buffer when `expected` exceeds the current capacity.
2. Resets the output cursor and sets the available output to `expected`.
3. Calls Pako `inflate` without a flush argument.
4. Throws `Error("zlib inflate failed")` when zlib returns a negative status.
5. Throws `Error("Incomplete zlib block")` unless exactly `expected` bytes were produced.
6. Returns a view containing precisely the produced bytes.

`reset()` calls Pako `inflateReset` so that a decompressor can begin a new zlib stream while retaining its allocated output buffer.

## Data Flow

The normal operation sequence is input framing followed by compression or decompression. The decompression side must supply the expected output size before requesting the block.

```mermaid
sequenceDiagram
    participant Caller as "Protocol Caller"
    participant Deflator
    participant Encoder as "Pako Deflate"
    participant Inflator as "Inflate"
    participant Decoder as "Pako Inflate"

    Caller->>Deflator: Provide input Uint8Array
    Deflator->>Encoder: Compress with full flush
    Encoder-->>Deflator: Compressed bytes
    Deflator-->>Caller: Return compressed Uint8Array
    Caller->>Inflator: setInput compressed bytes
    Caller->>Inflator: inflate expected output length
    Inflator->>Decoder: Expand into sized output buffer
    Decoder-->>Inflator: Produce exact expected length
    Inflator-->>Caller: Return uncompressed Uint8Array
```

## API Reference

### `new Deflator()`

Creates a stateful compressor with default zlib compression and an initial output capacity of `102400` bytes.

### `Deflator.deflate(inData)`

| Aspect | Details |
| --- | --- |
| Input | A byte-oriented value with `length`, normally a `Uint8Array` |
| Output | A contiguous `Uint8Array` containing compressed data |
| Stream behavior | Retains compression state between calls |
| Flush mode | `Z_FULL_FLUSH` |
| Failure | Throws when the underlying zlib operation returns a negative status |

The method handles output larger than the initial buffer by repeatedly allocating chunks and flattening them into one result. The caller does not need to manage output chunks.

### `new Inflate()`

Creates a stateful decompressor with an initial output capacity of `102400` bytes.

### `Inflate.setInput(data)`

Sets the compressed input for a subsequent `inflate` call. The input cursor begins at offset zero. Passing no data clears the current input state; it is not a request to flush buffered compressed data.

### `Inflate.inflate(expected)`

| Aspect | Details |
| --- | --- |
| Input setup | Uses the input previously supplied to `setInput` |
| `expected` | Exact number of uncompressed bytes the caller expects |
| Output | A `Uint8Array` view containing exactly `expected` bytes |
| Capacity behavior | Grows the reusable output buffer when necessary |
| Failure | Throws on zlib failure or when the produced length differs from `expected` |

The exact-length check is a framing invariant. Callers should provide the protocol's declared uncompressed size, not an estimate or the compressed input length.

### `Inflate.reset()`

Resets the underlying zlib decompression state. It does not replace the `Inflate` object or shrink its output buffer.

## State and Buffer Management

The two wrappers deliberately reuse stream objects and buffers:

```mermaid
stateDiagram-v2
    [*] --> ReadyDeflator
    ReadyDeflator --> Compressing: deflate input
    Compressing --> ReadyDeflator: output returned
    [*] --> ReadyInflator
    ReadyInflator --> InputLoaded: setInput data
    InputLoaded --> Decompressing: inflate expected
    Decompressing --> InputLoaded: more input remains
    Decompressing --> ReadyInflator: block completed
    ReadyInflator --> ReadyInflator: reset
```

The initial capacity is a performance optimization, not a protocol limit. `Deflator` can emit more than one chunk internally, and `Inflate` expands its output buffer when a larger block is requested. Returned data is independent from the compressor's first reusable output buffer where necessary; decompressed results are views over the current `Inflate` output buffer and should be consumed or copied according to the caller's lifetime requirements.

## Error Handling and Edge Cases

- A negative return from either Pako operation becomes a module-level `Error` with a stable message.
- `Inflate` treats producing fewer bytes than requested as an incomplete zlib block, even if Pako itself does not return a negative status.
- `Deflator` drains additional output while `avail_in` remains greater than zero, preventing large inputs from being silently truncated.
- `Inflate.setInput` with no data clears stream input but does not flush pending decompression data. Callers should not use it as an end-of-stream signal.
- The classes expose no explicit close or destroy method. Their lifetime is controlled by the owning noVNC component and normal JavaScript garbage collection.
- Neither class performs text decoding, protocol validation, authentication, or transport I/O.

## Integration Guidance

Use one compressor for a logical sequence of data that shares compression state, and use one decompressor for the corresponding sequence. Keep calls serialized because each instance mutates its `ZStream`, cursors, available byte counts, and reusable buffers.

A typical decompression caller should:

1. Read the compressed payload and its expected uncompressed size from the surrounding protocol frame.
2. Call `setInput` with the compressed `Uint8Array`.
3. Call `inflate` with the declared uncompressed size.
4. Consume or copy the returned bytes before reusing the instance in a way that could overwrite its output buffer.
5. Call `reset` only when the protocol starts a new decompression stream.

The compression caller should pass binary data directly to `deflate` and forward the returned byte array as a complete compressed result for that operation.

## Relationship to the noVNC Core

Compression Utils is a focused child module of the noVNC core. It supplies byte transformation primitives; protocol orchestration, WebSocket transport, display updates, keyboard and pointer input, and authentication remain outside this module. Those responsibilities should be documented in their respective noVNC core modules rather than duplicated here.

## Source Files

- [`public/novnc/core/deflator.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/deflator.js) contains `Deflator`.
- [`public/novnc/core/inflator.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/inflator.js) contains `Inflate`.
- The classes import the vendored Pako implementation from `public/novnc/vendor/pako/lib/zlib`. That dependency is used as an implementation detail and is not re-exported by Compression Utils.
