# Novnc Core Utils

The Novnc Core Utils module contains the browser-facing primitives that support a noVNC session without implementing the VNC protocol itself. It provides two complementary capabilities:

- [Cursor](novnc-core-utils/cursor/cursor.md) renders the remote desktop pointer, using a native CSS cursor where possible and a positioned canvas fallback on touch devices or browsers without cursor-URI support.
- [Event Target Mixin](novnc-core-utils/event_target_mixin/event_target_mixin.md) supplies a small in-process event subscription and dispatch mechanism for noVNC objects.

Together, these utilities are consumed by higher-level noVNC components such as display, input, and RFB session code. The related consumers are part of the surrounding Novnc Core module; this module deliberately stays independent of protocol parsing, framebuffer decoding, and authentication.

## Architecture Overview

```mermaid
flowchart TD
    Session["Novnc Core session"] --> Cursor["Cursor utility"]
    Session --> Events["Event Target Mixin"]
    Cursor --> Browser["Browser pointer APIs"]
    Cursor --> Canvas["Canvas cursor image"]
    Events --> Listeners["Listener registry"]
    Browser --> User["Remote pointer experience"]
    Canvas --> User
    Listeners --> User
```

The utilities have different execution models. Cursor is stateful and tied to a DOM target, while Event Target Mixin is stateful only in its listener map and can be mixed into non-DOM objects.

## Component Responsibilities

### Cursor

Cursor maintains the current remote pointer image, hotspot, position, and visibility. Its `attach()` method binds the utility to a target element. `change()` accepts RGBA pixel data and updates either the target's CSS cursor or a fallback canvas. `clear()` removes the displayed pointer image while preserving the pointer position relative to the hotspot. `move()` supports pointer updates that arrive without a native mouse event, which is especially useful for emulated input.

The implementation selects its rendering strategy once, from browser capability and device detection:

- Native mode serializes the canvas to a data URL and assigns it to the target's CSS `cursor` property.
- Fallback mode places a fixed, pointer-events-disabled canvas over the page and updates its position from mouse or viewport coordinates.

Visibility is recalculated when the pointer enters, leaves, moves across, or releases from the target. Pointer capture is treated specially so the remote cursor remains visible during capture operations.

### Event Target Mixin

Event Target Mixin implements the familiar `addEventListener`, `removeEventListener`, and `dispatchEvent` methods with a `Map` of event types to callback `Set`s. Sets prevent duplicate registrations and make removal independent of registration order. Dispatch invokes callbacks with the receiving object as `this` and returns `false` only when the event was canceled through `defaultPrevented`.

The mixin does not provide DOM bubbling, capture phases, asynchronous delivery, or error isolation. It is intended for local noVNC object communication rather than as a replacement for browser event propagation.

## Runtime Flows

### Remote Cursor Update

```mermaid
sequenceDiagram
    participant RFB as "RFB session"
    participant C as "Cursor"
    participant Canvas as "Canvas"
    participant Target as "Display target"

    RFB->>C: change RGBA image and hotspot
    C->>Canvas: Resize and paint image
    alt Native cursor support
        C->>Target: Set CSS cursor data URL
    else Fallback cursor mode
        C->>Canvas: Update fixed position
        C->>Target: Track pointer events
    end
```

### Local Event Delivery

```mermaid
flowchart LR
    Producer["NoVNC object"] --> Add["addEventListener"]
    Add --> Registry["Map of event types to callback sets"]
    Producer --> Dispatch["dispatchEvent"]
    Dispatch --> Registry
    Registry --> Callback["Invoke callbacks with producer as this"]
    Callback --> Result["Return defaultPrevented status"]
```

## Integration Boundaries

The module expects a browser environment. Cursor uses `document`, `window`, `ImageData`, `Image`, a canvas 2D context, and `document.captureElement`; it should therefore be initialized only where DOM and canvas APIs are available. It also imports browser capability checks from the adjacent `browser.js` utility in the same noVNC utility area.

Event Target Mixin is browser-independent at the implementation level, although its primary consumers are browser-side noVNC components. Callers should retain callback references when they need to remove listeners, because removal uses callback identity.

## Lifecycle and State Rules

1. Attach Cursor to one target at a time. Attaching a new target first detaches the previous one.
2. Detach Cursor before disposing its target so listeners and the fallback canvas are removed.
3. Call `change()` with dimensions that match the RGBA buffer. Zero width or height is treated as a clear operation.
4. Register Event Target Mixin callbacks with stable function references when later removal is required.
5. Treat `dispatchEvent()`'s Boolean result as the event's cancellation status: `true` means not canceled, and `false` means `defaultPrevented` was set.

## Failure and Compatibility Considerations

Cursor's fallback mode avoids intercepting pointer input with `pointerEvents: none`, hides the canvas rather than using `display` for Firefox compatibility, and compensates for visual-versus-layout viewport offsets when available. Changes to these browser workarounds can affect touch devices, Safari, Firefox, pointer capture, or virtualized input.

Event Target Mixin iterates the registered callback set directly. Consumers should avoid mutating listener state unexpectedly during dispatch and should define their own error-handling policy for callback exceptions.

## Sub-Module Documentation

Detailed behavior is documented in the child modules:

- [Cursor](novnc-core-utils/cursor/cursor.md) covers pointer image rendering, hotspot tracking, browser fallbacks, and pointer capture.
- [Event Target Mixin](novnc-core-utils/event_target_mixin/event_target_mixin.md) covers listener registration, synchronous dispatch, callback identity, and cancellation results.

## Source Components

The module is implemented by `public/novnc/core/util/cursor.js` (`Cursor`) and `public/novnc/core/util/eventtarget.js` (`EventTargetMixin`). Both are part of the noVNC client code shipped within MeshCentral. The Novnc Core Utils module does not publish a separate runtime artifact; it is assembled into the MeshCentral service's browser assets.
