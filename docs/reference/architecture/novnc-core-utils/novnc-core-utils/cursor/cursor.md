# Cursor

The Cursor utility renders the remote VNC pointer and selects between a native CSS cursor and a fixed canvas overlay. It is implemented by `meshcentral.public.novnc.core.util.cursor::Cursor` in `public/novnc/core/util/cursor.js`.

## Responsibilities

- `attach(target)` binds the utility to one DOM target, detaching any previous target.
- `change(rgba, hotx, hoty, w, h)` paints RGBA data into an internal canvas and applies the image with its hotspot.
- `clear()` hides the cursor and resets the image while preserving logical pointer position.
- `move(clientX, clientY)` updates fallback-canvas coordinates for emulated input.
- `detach()` removes fallback listeners and the overlay canvas.

## Rendering Strategies

The module-level strategy is selected from `supportsCursorURIs` and `isTouchDevice` imported from `browser.js`.

- Native mode converts the canvas to a data URL and assigns a CSS `cursor` value with hotspot coordinates.
- Fallback mode appends a fixed, pointer-events-disabled canvas to the document body and tracks target mouse events.

Fallback visibility considers target membership, child computed cursor styling, and pointer capture. A delayed check after `mouseup` handles browser ordering differences between mouse release and capture release. `move()` compensates for visual viewport offsets when available.

## State and Lifecycle

The instance stores `_target`, `_canvas`, `_position`, `_hotSpot`, and bound `_eventHandlers`. Attach before rendering, call `change()` for each remote pointer image, and detach before disposing the target or instance. Zero dimensions passed to `change()` clear the pointer. The implementation requires browser DOM, canvas, `ImageData`, and viewport APIs.

## Flow

```mermaid
flowchart TD
    Data["RGBA data and hotspot"] --> Change["Cursor.change()"]
    Change --> Canvas["Paint internal canvas"]
    Canvas --> Mode{{"Native cursor mode?"}}
    Mode -->|"Yes"| Css["Set target CSS cursor"]
    Mode -->|"No"| Overlay["Move fixed canvas overlay"]
    Events["Target pointer events"] --> Visibility["Update visibility"]
    Visibility --> Overlay
```

## Compatibility Notes

The fallback uses `visibility` rather than `display` for Firefox compatibility, disables pointer events so it cannot intercept input, and prevents selection on Safari iOS. Changes should preserve hotspot translation, pointer-capture handling, and safe delayed callbacks after detachment.
