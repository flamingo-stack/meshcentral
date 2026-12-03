# Event Target Mixin

The Event Target Mixin module provides a small, synchronous event-dispatch mechanism for noVNC components. It stores listeners by event type, prevents duplicate registrations through sets, invokes callbacks with the dispatching object as `this`, and reports whether an event was cancelled through its `defaultPrevented` property.

The implementation is defined in [`public/novnc/core/util/eventtarget.js`](https://github.com/flamingo-stack/meshcentral/blob/main/public/novnc/core/util/eventtarget.js). It is used as a utility within the noVNC core utilities area and can be composed into objects that need browser-like event-target behavior without depending on a browser DOM event target.

## Purpose and Scope

Event Target Mixin addresses four responsibilities:

- Maintain listeners separately for each event type.
- Register callbacks while avoiding duplicate registrations.
- Remove a previously registered callback for a specific event type.
- Dispatch an event synchronously and return whether the event remained uncancelled.

The module does not define event classes, event payload schemas, asynchronous scheduling, listener priorities, or propagation between objects. Those concerns remain with the component that creates and dispatches events.

## Architecture Overview

The module consists of one exported class. Its private listener registry is a map whose keys are event type values and whose values are sets of callbacks.

```mermaid
flowchart LR
    Consumer["noVNC Consumer"] --> Mixin["Event Target Mixin"]
    Mixin --> Registry["Listener Registry"]
    Registry --> Types["Event Type Map"]
    Types --> Callbacks["Callback Sets"]
    Mixin --> Event["Event Object"]
    Event --> Result["Cancellation Result"]
```

### Core State

The constructor initializes `_listeners` as an empty `Map`:

- The map key is the event's `type` value.
- Each map value is a `Set` containing callback functions.
- A set ensures that registering the same callback more than once does not create duplicate invocations.
- Event types are not restricted to a predefined list; a type becomes known when a listener is added or an event is dispatched.

The registry is an implementation detail. Consumers interact with it through the three public operations: `addEventListener`, `removeEventListener`, and `dispatchEvent`.

## Public API

### `constructor()`

Creates an empty listener registry. No event types or callbacks are registered initially.

### `addEventListener(type, callback)`

Registers `callback` for `type`.

Behavior:

1. If `type` has no entry, the method creates a new `Set` for it.
2. The callback is added to that set.
3. If the callback is already present, the set remains unchanged and the callback still runs only once per dispatch.

The method does not return a value and does not validate the callback or event type. Passing an invalid callback will fail later when the event is dispatched, when the registry attempts to call it.

### `removeEventListener(type, callback)`

Removes `callback` from the set associated with `type`, if that event type exists.

Removing an unregistered callback is a no-op. Removing a callback for one event type does not affect the same callback registered under another event type. Empty sets are retained in the map; this has no effect on dispatch behavior because iteration over an empty set produces no callbacks.

### `dispatchEvent(event)`

Synchronously delivers `event` to every callback registered for `event.type`.

For each callback, the implementation calls:

```javascript
callback.call(this, event)
```

Consequently, callbacks receive the event as their only argument and observe the dispatching object as `this` when they are invoked through this method.

Return behavior:

- Returns `true` immediately when no listener set exists for `event.type`.
- After callbacks run, returns `!event.defaultPrevented`.
- Returns `false` when a callback has set `event.defaultPrevented` to a truthy value.

The method does not clone the event, queue callbacks, catch callback exceptions, or explicitly stop iteration when an event is cancelled. A thrown exception therefore propagates to the caller and prevents the normal return path.

## Event Dispatch Flow

```mermaid
flowchart TD
    Start["dispatchEvent(event)"] --> Lookup["Look up event.type"]
    Lookup --> Missing{{"Listener set exists?"}}
    Missing -->|"No"| Accepted["Return true"]
    Missing -->|"Yes"| Iterate["Iterate callbacks synchronously"]
    Iterate --> Invoke["Call callback with event"]
    Invoke --> More{{"More callbacks?"}}
    More -->|"Yes"| Invoke
    More -->|"No"| Prevented{{"event.defaultPrevented?"}}
    Prevented -->|"Yes"| Cancelled["Return false"]
    Prevented -->|"No"| Completed["Return true"]
```

## Registration and Removal Flow

```mermaid
sequenceDiagram
    participant Consumer
    participant Target as Event Target Mixin
    participant Registry as Listener Registry
    Consumer->>Target: addEventListener(type, callback)
    Target->>Registry: Check type entry
    alt type is new
        Target->>Registry: Create callback Set
    else type already exists
        Target->>Registry: Reuse callback Set
    end
    Target->>Registry: Add callback to Set
    Consumer->>Target: removeEventListener(type, callback)
    Target->>Registry: Delete callback when type exists
```

## Component Interaction

An event-producing component owns the event object and decides when to dispatch it. The Event Target Mixin owns only listener registration and delivery. A listener may inspect or mutate the event, including setting `defaultPrevented`, allowing the producer to use the dispatch result as a cancellation signal.

```mermaid
flowchart TD
    Producer["Event Producer"] --> Create["Create Event Object"]
    Create --> Dispatch["dispatchEvent"]
    Dispatch --> ListenerA["Listener A"]
    Dispatch --> ListenerB["Listener B"]
    ListenerA --> State["Event State"]
    ListenerB --> State
    State --> Decision["Producer Observes Boolean Result"]
```

This design keeps event transport independent from the producer's domain logic. For example, a protocol, display, input, or connection component can publish a named event without requiring the mixin to understand that event's payload.

## Behavioral Details

### Synchronous Delivery

Callbacks execute during the `dispatchEvent` call. There is no timer, promise, task queue, or deferred execution. Code immediately after `dispatchEvent` runs only after all applicable callbacks have completed.

### Callback Identity

Removal depends on function identity. A callback must be removed using the same function object that was registered. Creating a new function with identical source text does not remove the original callback.

### Duplicate Registrations

The per-type `Set` provides idempotent registration for the same callback and event type. The same function may still be registered independently for different event types.

### Cancellation

Cancellation is convention-based rather than enforced by the mixin. The mixin reads `event.defaultPrevented` only after callback delivery. It does not set that property itself and does not stop later callbacks when the property becomes truthy.

### Missing Listeners

An event with no registered listeners is considered successfully dispatched and returns `true`. This permits producers to dispatch optional notifications without first checking whether consumers are present.

### Errors

The implementation does not wrap callback execution in a `try`/`catch` block. If a callback throws, the exception propagates to the caller. Later callbacks are not reached through the ordinary `Set.forEach` execution path, and no cancellation Boolean is returned.

## Usage Pattern

A consumer can extend or otherwise compose the class and use its methods as the event surface. The event object only needs a `type` property for lookup; the optional `defaultPrevented` property controls the final Boolean result.

```javascript
import EventTargetMixin from "./eventtarget.js";

class ConnectionEvents extends EventTargetMixin {
    announceState(state) {
        return this.dispatchEvent({
            type: "statechange",
            state,
            defaultPrevented: false,
        });
    }
}

const connection = new ConnectionEvents();
const onStateChange = event => {
    console.log(event.state);
};

connection.addEventListener("statechange", onStateChange);
connection.announceState("connected");
connection.removeEventListener("statechange", onStateChange);
```

The example illustrates the expected lifecycle: create a target, register a stable callback reference, dispatch a typed event, and remove the callback when it is no longer needed.

## Integration with noVNC Utilities

Event Target Mixin is a foundational utility rather than a standalone service. The surrounding noVNC core utilities include cursor-related behavior and this event-target behavior. Higher-level noVNC components can use the event contract to expose notifications while keeping their protocol and rendering logic separate from listener bookkeeping.

The module does not import other local components, external packages, browser APIs, or Node.js APIs. Its dependency surface is therefore limited to standard JavaScript collection and function-call semantics.

## Lifecycle and Resource Considerations

Listeners remain strongly referenced by the registry until they are removed or the target becomes unreachable. Long-lived targets should remove callbacks associated with short-lived consumers to avoid retaining those consumers indirectly.

Because empty listener sets are retained after the last callback is removed, a workload that creates a very large number of unique event types may leave those empty sets in the map for the lifetime of the target. Normal noVNC usage generally uses a bounded set of event types.

## Limitations and Non-Features

Event Target Mixin intentionally does not provide:

- One-time listeners.
- Capture, bubbling, or propagation phases.
- Listener options such as `once`, `passive`, or `signal`.
- Wildcard event types.
- Asynchronous delivery.
- Listener priorities.
- Automatic cleanup through an abort signal.
- Event validation or a built-in event class.

Consumers requiring these behaviors must implement them at the integration boundary rather than assuming browser `EventTarget` compatibility beyond the methods provided here.

## Testing and Maintenance Guidance

Changes to this module should preserve the following observable properties:

1. A new target dispatches an event with no listeners and returns `true`.
2. A registered callback receives the original event object.
3. A callback runs with the target as its `this` value.
4. Registering one callback twice for one type invokes it once.
5. Removing a callback prevents subsequent delivery for that type.
6. A callback registered under another type remains unaffected.
7. A truthy `defaultPrevented` value produces `false` after delivery.
8. A callback exception is not silently swallowed.

The source file is part of the MeshCentral repository's bundled noVNC code. Any API change should be reviewed alongside the consumers that rely on callback context, synchronous execution, or the Boolean cancellation result.

## Summary

Event Target Mixin is a compact event-target abstraction built around a `Map` of callback `Set` objects. It offers deterministic synchronous delivery, identity-based listener management, and a cancellation-aware Boolean return value while leaving event schemas and producer behavior to higher-level noVNC components.
