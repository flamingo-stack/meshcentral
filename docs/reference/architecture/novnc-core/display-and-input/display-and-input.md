# Display And Input

The Display And Input module is the browser-side interaction layer for the embedded noVNC client. It combines three responsibilities:

- `Display` maintains a logical framebuffer, renders updates through an off-screen canvas, and presents only the damaged viewport region to the visible canvas.
- `Keyboard` translates browser keyboard events into stable VNC key events while handling browser, operating-system, layout, and focus differences.
- `GestureHandler` converts touch sequences into semantic gestures such as taps, drags, long presses, two-finger drags, and pinches.

Together, these components form the boundary between browser input and the remote desktop session. The display path consumes decoded framebuffer operations from the surrounding noVNC core, while the input paths emit events that an RFB session can encode and send to the remote server.

## Module Scope

The module is implemented by three components in the MeshCentral noVNC tree:

| Component | Source file | Primary responsibility |
| --- | --- | --- |
| `Display` | `public/novnc/core/display.js` | Canvas-backed framebuffer storage, viewport management, scaling, and ordered rendering |
| `GestureHandler` | `public/novnc/core/input/gesturehandler.js` | Touch tracking, gesture recognition, and custom gesture event dispatch |
| `Keyboard` | `public/novnc/core/input/keyboard.js` | Keyboard capture, keysym translation, modifier tracking, and release recovery |

The module deliberately does not own the network transport or the RFB protocol. Those concerns belong to the surrounding noVNC core, particularly the RFB and Websock components. Decoders and cryptographic components are upstream or parallel protocol services rather than responsibilities of this module.

## Architecture Overview

The three components have different event directions. `Display` receives drawing commands and updates the visible canvas. `Keyboard` and `GestureHandler` receive browser events and emit normalized events for the session controller.

```mermaid
flowchart LR
    RFB["RFB Session"] -->|"Framebuffer Operations"| Display["Display"]
    Display -->|"Visible Canvas"| Browser["Browser Viewport"]
    Browser -->|"Keyboard Events"| Keyboard["Keyboard"]
    Browser -->|"Touch Events"| Gesture["GestureHandler"]
    Keyboard -->|"Normalized Key Events"| RFB
    Gesture -->|"Custom Gesture Events"| RFB
    Util["noVNC Input And Canvas Utilities"] --> Keyboard
    Util --> Display
```

The browser supplies DOM events and canvas primitives. The noVNC session supplies framebuffer operations and consumes normalized input. No component assumes that the remote endpoint is directly accessible from the DOM; the surrounding RFB layer remains responsible for serialization and transport.

## Rendering And Display Flow

`Display` uses two canvases:

1. The hidden backbuffer is the logical framebuffer and is the destination for drawing operations.
2. The target canvas is the visible viewport presented to the user.

Drawing operations mark a damage rectangle. A later `flip()` copies the intersecting damaged region from the backbuffer to the target canvas. This minimizes visible-canvas work and allows viewport movement, clipping, and scaling without making the remote framebuffer itself smaller.

```mermaid
flowchart TD
    Update["Decoded Framebuffer Update"] --> Queue["Render Queue"]
    Queue --> Ready{{"Resource Ready?"}}
    Ready -->|"No"| Wait["Wait For Image Load"]
    Wait --> Queue
    Ready -->|"Yes"| Backbuffer["Draw To Backbuffer"]
    Backbuffer --> Damage["Expand Damage Bounds"]
    Damage --> Flip["Flip Damaged Region"]
    Flip --> Viewport["Apply Viewport Offset And Clip"]
    Viewport --> Target["Update Visible Canvas"]
```

### Framebuffer And Viewport State

The logical framebuffer dimensions are stored in `_fbWidth` and `_fbHeight`. `resize(width, height)` changes these dimensions and preserves existing backbuffer pixels when the underlying canvas must be resized. The viewport is represented by an origin and size in `_viewportLoc`.

`viewportChangePos(deltaX, deltaY)` clamps movement to the framebuffer bounds. When clipping is disabled, the viewport expands conceptually to the full display region. `viewportChangeSize(width, height)` clamps the visible size to the framebuffer and resizes the target canvas. The `clipViewport` property controls whether a smaller viewport is allowed.

Scaling is a presentation concern. Setting `scale` or calling `autoscale(containerWidth, containerHeight)` changes the target canvas CSS dimensions through `_rescale()` while preserving logical framebuffer coordinates. `absX()` and `absY()` convert coordinates from scaled viewport space back to framebuffer coordinates, returning signed 32-bit values through the noVNC integer utility.

### Drawing Operations

The public drawing methods map directly to common framebuffer update operations:

- `fillRect()` fills a region using an RGB triplet and caches the previous fill style.
- `copyImage()` copies pixels inside the backbuffer and disables image smoothing so copied desktop pixels remain sharp.
- `blitImage()` writes raw RGBA data through `ImageData`.
- `imageRect()` queues a base64-encoded image for asynchronous decoding.
- `drawImage()` draws a decoded image and records its damaged area.
- `getImageData()`, `toDataURL()`, and `toBlob()` expose framebuffer export operations.

### Ordered Rendering And Flush Semantics

The render queue preserves update ordering when an image is not immediately available. Queue entries represent flips, copies, fills, raw pixel blits, or decoded images. `_scanRenderQ()` processes entries in order and pauses at an image that has not fired its `load` event. The image resumes the queue through `_resumeRenderQ()`.

`pending()` reports whether work remains queued. `flush()` returns an already-resolved promise when the queue is empty, or a shared promise that resolves after the queue drains. This gives callers a synchronization point without exposing queue internals.

## Keyboard Input Flow

`Keyboard` attaches to a target element with `grab()` and removes its listeners with `ungrab()`. It listens for `keydown` and `keyup` and listens for `window` blur events so keys cannot remain logically pressed after the browser loses focus.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Browser as "Browser"
    participant Keyboard as "Keyboard"
    participant Session as "RFB Session"

    User->>Browser: Press Or Release Key
    Browser->>Keyboard: keydown Or keyup
    Keyboard->>Keyboard: Resolve Code And Keysym
    Keyboard->>Keyboard: Normalize Platform Quirks
    Keyboard->>Session: onkeyevent(keysym, code, down)
    Session->>Browser: Send Encoded Key Event
```

### Key Tracking And Normalization

`_keyDownList` records the keys currently considered depressed, indexed by physical code. This prevents inconsistent repeated events from changing the keysym during a press and suppresses releases for keys that were never tracked.

`_getKeyCode()` prefers the modern browser code utility, then falls back to legacy `keyCode` and `keyIdentifier` values. An unidentified key can still produce a synthetic press and release when a keysym is available, which supports virtual keyboards that omit reliable physical key data.

`_sendKeyEvent()` is the single emission point. It updates tracking, logs the event, and calls the public `onkeyevent` callback with the keysym, code, pressed state, and optional NumLock and CapsLock state.

### Platform-Specific Behavior

The implementation handles several browser and operating-system differences:

- NumLock state is reported as unknown on macOS and iOS because those platforms do not reliably expose it.
- Windows fake Ctrl plus Alt sequences are merged into an AltGr keysym when the timing indicates an AltGr press.
- macOS and iOS modifier mappings are adjusted to match the expectations of remote VNC servers.
- macOS and iOS CapsLock changes are represented as an immediate press and release.
- Windows Japanese input keys are also released immediately because some browsers omit their release events.
- Windows Shift cleanup releases both tracked Shift keys when one of the pair is released.
- A blur event calls `_allKeysUp()` to recover from focus changes that prevent normal keyup delivery.

The class stops browser propagation and default handling for captured keyboard events through the shared noVNC event utility. This prevents local browser shortcuts from competing with the remote desktop session.

## Gesture Input Flow

`GestureHandler` translates low-level touch events into `CustomEvent` instances named `gesturestart`, `gesturemove`, and `gestureend`. Consumers read the gesture name and coordinates from `event.detail`.

```mermaid
stateDiagram-v2
    [*] --> Initial
    Initial --> Tracking: touchstart
    Tracking --> Tracking: touchmove below threshold
    Tracking --> Candidate: touchmove beyond threshold
    Tracking --> ReleaseWait: touchend for tap
    Candidate --> GestureActive: gesture identified
    ReleaseWait --> GestureActive: tap requirements satisfied
    Candidate --> NoGesture: timeout or conflicting touch
    ReleaseWait --> NoGesture: timeout or late release
    GestureActive --> GestureActive: touchmove
    GestureActive --> Initial: all touches ended
    NoGesture --> Initial: ignored touches ended
```

### Recognition Model

The recognizer stores each touch identifier, start position, latest position, start time, active status, and movement angle. A bitmask state records all gestures still possible:

- One-, two-, and three-finger taps
- Single-finger drag
- Long press
- Two-finger drag
- Pinch

Movement below `GH_MOVE_THRESHOLD` is ignored while a gesture remains undecided. Once movement exceeds the threshold, tap and long-press candidates are removed. A two-touch gesture remains ambiguous briefly: the 50 ms two-touch timeout compares average movement with the change in distance between touch points to select pinch or two-finger drag. Touch angles can also eliminate one of those candidates when both fingers have moved sufficiently.

Long press is selected after the 1000 ms timeout if no conflicting gesture has been detected. Tap recognition requires coordinated release timing and is rejected when the touch duration or release gap exceeds the configured limits.

### Event Payloads

Every emitted event contains a gesture type and an average client position. The start event uses the average initial position, while later events use the average latest position. Pinch events include `magnitudeX` and `magnitudeY` describing the distance between the tracked touches. Two-finger drag events include movement magnitudes, with zero magnitude at gesture start.

The handler stops propagation and prevents the default browser touch behavior. `attach(target)` first detaches any existing target, then installs handlers for touch start, move, end, and cancel. `detach()` removes those listeners and clears active timers, which is important when the display target is replaced or the session is closed.

## Component Contracts

| Component | Inputs | Outputs | Lifecycle |
| --- | --- | --- | --- |
| `Display` | Framebuffer dimensions, drawing commands, viewport and scale changes | Canvas pixels, flush promise, image and framebuffer exports | Construct with a DOM canvas, resize as framebuffer changes, use until session teardown |
| `Keyboard` | Browser key events and window blur | `onkeyevent` callback with keysym and press state | Construct with an event target, `grab()`, then `ungrab()` |
| `GestureHandler` | Touch events on an attached DOM target | `gesturestart`, `gesturemove`, and `gestureend` custom events | `attach()` and `detach()` around the active interaction surface |

## Integration Considerations

The surrounding RFB component should treat `Keyboard.onkeyevent` as the normalized keyboard boundary and translate gesture custom events into the remote pointer protocol. It should also submit framebuffer updates to `Display` in protocol order and use `flush()` when it must wait for queued image rendering.

The module depends on shared noVNC utilities for logging, integer conversion, event suppression, keycode and keysym lookup, browser detection, and keysym tables. Those utilities are intentionally kept outside this module so display and input behavior can be reused by the broader noVNC core.

When integrating the module, callers should:

1. Provide a real 2D canvas element to `Display`; constructor validation rejects missing targets, strings, and objects without `getContext()`.
2. Call `resize()` before applying framebuffer updates so viewport limits and damage tracking use current dimensions.
3. Call `grab()` only while the remote session owns keyboard focus, and always call `ungrab()` during teardown.
4. Attach gestures only to the intended touch surface and detach them when that surface is removed.
5. Wait for `flush()` when application logic depends on all asynchronous image rectangles being presented.
6. Preserve the `onkeyevent` callback contract and custom gesture event detail fields when adapting events to a transport layer.

## Failure Modes And Recovery

- A missing or invalid display target fails immediately during construction rather than producing a partially initialized renderer.
- An image with dimensions different from its expected rectangle is logged as an error and stops queue progress, preventing later updates from being rendered out of order.
- A browser focus loss is recovered by releasing all tracked keyboard keys.
- Touch cancellation follows the same cleanup path as touch release, and detached gesture handlers stop both recognition timers.
- Viewport movement and sizing are clamped to framebuffer bounds, so callers cannot expose pixels outside the logical display.

## Source Components

The implementation documented here is contained in the following repository files:

- `public/novnc/core/display.js`
- `public/novnc/core/input/gesturehandler.js`
- `public/novnc/core/input/keyboard.js`

These files provide the complete Display And Input module boundary described above; protocol transport, framebuffer decoding, and session authentication remain responsibilities of neighboring noVNC components.
