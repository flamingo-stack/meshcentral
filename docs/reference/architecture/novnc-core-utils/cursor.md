# Cursor

The Cursor module implements the noVNC remote pointer. It renders the pointer image supplied by the VNC server, tracks its hotspot and screen position, and selects an implementation suited to the browser. Browsers with cursor URI support use a CSS cursor generated from a canvas; touch devices and browsers without cursor URI support use a fixed canvas overlay.

The implementation is defined by `meshcentral.public.novnc.core.util.cursor::Cursor` in `public/novnc/core/util/cursor.js`.

## Purpose And Scope

Cursor provides the presentation layer for a remote desktop pointer. It is responsible for:

- Creating and maintaining the canvas used to draw the remote pointer.
- Attaching pointer behavior to a target element and removing it safely.
- Converting RGBA pixel data and hotspot coordinates into a visible cursor.
- Keeping the pointer aligned when the hotspot changes.
- Hiding the pointer when the pointer leaves the target or enters a child element with its own cursor.
- Handling pointer capture and delayed visibility checks after mouse release.
- Compensating for visual viewport offsets when callers move the fallback cursor programmatically.

It does not decode cursor data, communicate with the VNC server, or interpret input protocol messages. Those responsibilities belong to the surrounding noVNC display and input pipeline.

## Architecture Overview

The module has one public class and two rendering strategies. The strategy is selected once when the module is loaded from browser capability checks in `./browser.js`.

```mermaid
flowchart TD
    BrowserChecks["Browser capability checks"] --> Strategy{{"Cursor URI support and non-touch device?"}}
    Strategy -->|"Yes"| CssCursor["CSS cursor strategy"]
    Strategy -->|"No"| CanvasOverlay["Fixed canvas overlay strategy"]
    CursorClass["Cursor class"] --> BrowserChecks
    CursorClass --> TargetElement["Attached target element"]
    CssCursor --> TargetElement
    CanvasOverlay --> DocumentBody["Document body"]
    CanvasOverlay --> TargetElement
```

### CSS Cursor Strategy

When `supportsCursorURIs` is true and `isTouchDevice` is false, `change()` serializes the canvas with `toDataURL()` and assigns a CSS `url(...)` cursor to the attached target. The hotspot is included in the CSS cursor declaration, followed by `default` as a fallback.

This strategy does not install mouse listeners. The browser handles pointer positioning and cursor visibility through the target element's CSS cursor property.

### Canvas Overlay Strategy

When cursor URIs are unavailable or the device is touch-oriented, the class appends its canvas to `document.body`. The canvas is fixed-positioned, placed above other content with a high z-index, and configured with `pointerEvents: none` so it cannot intercept pointer input.

The class listens for `mouseover`, `mouseleave`, `mousemove`, and `mouseup` events on the target. It updates the overlay position and visibility from those events, while preserving the remote pointer's hotspot alignment.

## Component Relationships

```mermaid
flowchart LR
    VncPointer["Remote pointer update"] --> Change["Cursor.change()"]
    Change --> PixelBuffer["RGBA pixel buffer"]
    Change --> CursorCanvas["Internal canvas"]
    CursorCanvas --> CssDeclaration["Target CSS cursor"]
    CursorCanvas --> OverlayImage["Canvas overlay image"]
    TargetEvents["Target mouse events"] --> Visibility["Visibility evaluation"]
    TargetEvents --> Position["Position calculation"]
    Visibility --> OverlayImage
    Position --> OverlayImage
    BrowserModule["browser.js capability flags"] --> RenderingMode["Rendering mode"]
    RenderingMode --> CssDeclaration
    RenderingMode --> OverlayImage
```

The `browser.js` import supplies the two feature flags that determine the rendering mode. The target is any DOM element that can receive the remote desktop pointer. The class itself owns the canvas lifecycle and does not expose the canvas as part of its public API.

## Lifecycle

A typical lifecycle is attach, render, update, and detach:

```mermaid
sequenceDiagram
    participant Owner as Cursor owner
    participant Cursor as Cursor instance
    participant Target as Target element
    participant Body as Document body
    Owner->>Cursor: attach(target)
    Cursor->>Cursor: Detach previous target if present
    Cursor->>Target: Register fallback listeners when needed
    Cursor->>Body: Append overlay canvas when needed
    Cursor->>Cursor: clear()
    Owner->>Cursor: change(rgba, hotx, hoty, width, height)
    Cursor->>Cursor: Draw RGBA data into canvas
    Cursor->>Target: Assign CSS cursor when supported
    Cursor->>Body: Position overlay when fallback is active
    Owner->>Cursor: detach()
    Cursor->>Target: Remove fallback listeners
    Cursor->>Body: Remove overlay canvas
```

### Attach

`attach(target)` first detaches an existing target, making repeated attachment safe. It stores the new target, optionally appends the overlay canvas, registers capturing and passive event listeners for fallback mode, and calls `clear()` so the target starts without a stale pointer image.

The listener options are recreated during attach and detach with the same `capture` and `passive` values. This preserves the intended listener identity semantics for DOM removal.

### Detach

`detach()` is idempotent. If no target is attached, it returns immediately. In fallback mode it removes all four event listeners and removes the canvas from the document body if it is still present. It then clears the target reference.

### Change

`change(rgba, hotx, hoty, w, h)` updates the pointer image:

1. A zero width or height calls `clear()` and stops processing.
2. The current position is adjusted by the old hotspot and the new hotspot.
3. The new hotspot is stored.
4. The canvas is resized to the supplied dimensions.
5. The RGBA byte data is wrapped in `ImageData` and painted at the canvas origin.
6. CSS mode serializes the canvas and updates the target's cursor declaration.
7. Fallback mode moves the overlay to its adjusted position.

Changing the hotspot without moving the remote pointer is handled by translating `_position`, which keeps the pointer's logical tip stable.

## Data And Position Flow

```mermaid
flowchart TD
    PointerData["RGBA data, hotspot, width, height"] --> EmptyCheck{{"Width or height is zero?"}}
    EmptyCheck -->|"Yes"| ClearState["Clear image and reset hotspot"]
    EmptyCheck -->|"No"| AdjustPosition["Adjust position for hotspot delta"]
    AdjustPosition --> DrawImage["Create ImageData and paint canvas"]
    DrawImage --> RenderMode{{"Fallback overlay?"}}
    RenderMode -->|"No"| SetCss["Set target CSS cursor"]
    RenderMode -->|"Yes"| MoveOverlay["Update fixed canvas position"]
    MousePoint["Mouse client coordinates"] --> HotspotOffset["Subtract hotspot or viewport-adjust coordinates"]
    HotspotOffset --> MoveOverlay
```

The position fields use layout-viewport coordinates in fallback mode. `move(clientX, clientY)` accounts for `window.visualViewport.offsetLeft` and `offsetTop` when that API is available, because its input coordinates are relative to the visual viewport.

## Visibility And Pointer Capture

Fallback rendering must decide whether the overlay should be visible independently of the browser's native cursor. `_updateVisibility(target)` evaluates the element under the pointer and then shows or hides the overlay.

The visibility decision follows these rules:

- No target means the overlay is hidden.
- The attached target itself means the overlay is shown.
- An element outside the attached target means the overlay is hidden.
- A descendant is shown only when its computed cursor is `none`.
- If pointer capture is active, the captured element is used instead of the event target.

This allows child controls with their own cursor styling to remain usable while the remote pointer is displayed over the remote desktop surface.

```mermaid
flowchart TD
    EventTarget["Event or elementFromPoint target"] --> CaptureCheck{{"Pointer capture active?"}}
    CaptureCheck -->|"Yes"| CapturedElement["Use document.captureElement"]
    CaptureCheck -->|"No"| Candidate["Use supplied target"]
    CapturedElement --> Membership["Check target membership"]
    Candidate --> Membership
    Membership --> Decision{{"Attached target or descendant with cursor none?"}}
    Decision -->|"Yes"| Show["Show overlay"]
    Decision -->|"No"| Hide["Hide overlay"]
```

`mouseup` performs an additional visibility check using `document.elementFromPoint()`. If capture is still active, it schedules a zero-delay check to handle browsers that deliver mouseup before capture release. The callback verifies that the instance is still attached before touching state.

## Public API

### `constructor()`

Creates the internal canvas, initializes position and hotspot coordinates to zero, and binds the fallback event handlers. In fallback mode it also applies fixed positioning, a high stacking order, pointer-event passthrough, selection prevention, and initial hidden visibility.

### `attach(target)`

Attaches the cursor to a DOM target. A previous target is detached first. In fallback mode the target receives the cursor event listeners and the overlay canvas is appended to the document body.

### `detach()`

Removes the cursor from its target. It removes fallback listeners and the overlay canvas when applicable. Calling it with no attached target has no effect.

### `change(rgba, hotx, hoty, w, h)`

Replaces the pointer image using an RGBA byte sequence, hotspot coordinates, and image dimensions. Zero dimensions clear the pointer instead.

### `clear()`

Hides the target's cursor, clears the canvas dimensions, advances the stored position by the previous hotspot, and resets the hotspot to the origin.

### `move(clientX, clientY)`

Moves the fallback overlay for pointer coordinates that may be emulated by another input layer. It is a no-op in CSS cursor mode. Visibility is refreshed using the element at the supplied client coordinates.

## Internal State

| Field | Purpose |
| --- | --- |
| `_target` | The currently attached DOM element, or `null`. |
| `_canvas` | The canvas used to draw and either serialize or display the pointer. |
| `_position` | Pointer position in the coordinate system used by the active rendering strategy. |
| `_hotSpot` | The active pointer hotspot relative to the image. |
| `_eventHandlers` | Bound fallback event callbacks used for listener registration and removal. |

The module-level `useFallback` constant is derived once from browser capability flags. A single `Cursor` instance therefore does not switch rendering modes during its lifetime.

## Event Handling Details

- `mouseover` delegates to the move handler so transitions among target descendants use one position and visibility path.
- `mouseleave` checks `relatedTarget` to determine whether the cursor is entering an eligible element.
- `mousemove` evaluates visibility, subtracts the hotspot from client coordinates, and updates the overlay position.
- `mouseup` handles drag operations that may have crossed the target boundary and accounts for browser-specific capture ordering.

All fallback listeners use capture phase and passive mode. The class observes events but does not cancel them.

## Integration Considerations

The caller should attach the cursor to the same element that represents the remote desktop surface. It should provide RGBA data in the order expected by `ImageData`, along with image dimensions and hotspot coordinates from the remote pointer update.

The caller should call `detach()` before discarding a cursor instance or removing its target. Although the class guards against a missing target and a removed canvas, explicit detachment prevents retained event listeners and makes ownership clear.

A target should not rely on its existing CSS cursor while the remote pointer is active: `clear()` sets the target cursor to `none`, and CSS mode replaces it with the generated pointer declaration. Fallback mode similarly owns the visible pointer through the overlay canvas.

## Failure Modes And Edge Cases

- **Empty cursor image:** Zero width or height clears the pointer rather than creating an invalid canvas image.
- **Hotspot changes:** Position translation prevents visible jumps when the server changes the hotspot.
- **Touch devices:** The fallback overlay is used because native cursor URIs are not appropriate.
- **Missing visual viewport:** `move()` falls back to the raw client coordinates.
- **Detached target:** `detach()` safely returns when no target exists, and delayed mouseup work exits if detachment occurred.
- **Removed overlay:** Detach checks document containment before removing the canvas.
- **Child cursor styling:** Descendants with a computed cursor other than `none` suppress the remote overlay to avoid covering their own controls.

## Source Location

The implementation is in `public/novnc/core/util/cursor.js`. The browser capability checks used to select the rendering strategy are imported from `public/novnc/core/util/browser.js`.
