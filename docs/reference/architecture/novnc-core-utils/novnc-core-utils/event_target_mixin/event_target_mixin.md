# Event Target Mixin

The Event Target Mixin provides synchronous, browser-like listener registration for noVNC objects without requiring a DOM `EventTarget`. It is implemented by `meshcentral.public.novnc.core.util.eventtarget::EventTargetMixin` in `public/novnc/core/util/eventtarget.js`.

## Registry Model

The constructor creates `_listeners`, a `Map` from event type to callback `Set`. The set makes registering the same callback twice idempotent. Listener identity is based on the function object, so removal requires the same callback reference used during registration.

## Public API

- `addEventListener(type, callback)` creates the type's set when needed and adds the callback.
- `removeEventListener(type, callback)` deletes the callback when the type exists; missing callbacks are a no-op.
- `dispatchEvent(event)` synchronously invokes callbacks registered for `event.type`, using the dispatching object as `this`.

Dispatch returns `true` when no listeners exist or when `event.defaultPrevented` is falsy. It returns `false` after callbacks when `defaultPrevented` is truthy. Callback exceptions are not caught, and cancellation does not stop later callbacks.

## Dispatch Flow

```mermaid
flowchart TD
    Start["dispatchEvent(event)"] --> Lookup["Look up event.type"]
    Lookup --> Found{{"Listener set exists?"}}
    Found -->|"No"| Success["Return true"]
    Found -->|"Yes"| Invoke["Invoke callbacks synchronously"]
    Invoke --> Cancelled{{"event.defaultPrevented?"}}
    Cancelled -->|"Yes"| False["Return false"]
    Cancelled -->|"No"| True["Return true"]
```

## Integration Guidance

Keep stable callback references when removal is required. Remove listeners from long-lived objects to avoid retaining short-lived consumers. The mixin does not provide bubbling, capture, asynchronous delivery, one-time listeners, listener options, wildcard types, event validation, or automatic cleanup. Producers define event payloads and decide how to interpret the Boolean dispatch result.

## Behavioral Contract

Changes should preserve synchronous delivery, callback `this` binding, duplicate suppression per type, callback identity removal, propagation of callback exceptions, and the `defaultPrevented` return convention. The implementation depends only on standard JavaScript `Map`, `Set`, and function-call behavior.
