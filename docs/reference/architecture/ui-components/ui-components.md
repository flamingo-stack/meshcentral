# Ui Components

The Ui Components module provides reusable browser-side JavaScript components for common MeshCentral interface patterns. It centralizes modal presentation, status-bearing cards, and icon upload controls while retaining compatibility with the existing modal helpers and page-level persistence logic.

The module is implemented in `public/js/ui-components.js`. It exposes three component classes, factory helpers, and a legacy-compatible `openModal` function. The file also supports CommonJS consumers when `module.exports` is available.

## Purpose and Scope

Ui Components addresses three recurring interface needs:

- **Modal dialogs** through `ModernModal` and `openModal`.
- **Status cards** through `ModernCard`.
- **Icon selection and preview** through `IconUploadComponent`.

The components own DOM rendering and interaction state. Application-specific operations, such as saving an uploaded icon or reacting to a changed URL, are supplied as callbacks. This keeps persistence and page-specific status handling outside the shared UI layer.

## Architecture Overview

```mermaid
flowchart TD
    Page["MeshCentral Page Logic"] --> Factories["Component Factories"]
    Page --> Legacy["Existing Modal Helpers"]
    Factories --> Modal["ModernModal"]
    Factories --> Card["ModernCard"]
    Factories --> Upload["IconUploadComponent"]
    Modal --> Legacy
    Upload --> Callbacks["Page Callbacks"]
    Card --> DOM["Browser DOM"]
    Modal --> DOM
    Upload --> DOM
    Legacy --> Bootstrap["Bootstrap Modal"]
    DOM --> Bootstrap
```

The module is a browser-oriented adapter around existing page infrastructure:

- `ModernModal` delegates modal content and visibility to `setModalContent` and `showModal`.
- `ModernCard` writes a complete card structure into a supplied container and updates status classes in place.
- `IconUploadComponent` writes an icon input, preview, and file input into a supplied container, then invokes callbacks for application behavior.
- Bootstrap supplies modal instances and styling classes; Font Awesome supplies the icon class names used by the generated markup.

## Public Components

### Modern Modal

`ModernModal` represents a reusable modal identified by `modalId`.

#### Construction

```javascript
const modal = new ModernModal('settingsModal', {
    size: 'large',
    showCloseButton: true,
    backdrop: true,
    keyboard: true
});
```

Supported options and defaults are:

| Option | Default | Description |
| --- | --- | --- |
| `size` | `medium` | `medium` produces no size modifier, `large` produces `modal-lg`, and `extra-large` produces `modal-xl`. |
| `showCloseButton` | `true` | Controls whether the generated close button is included in the locally assembled markup. |
| `backdrop` | `true` | Stored as configuration for compatibility, but not passed directly to the legacy helper in `show`. |
| `keyboard` | `true` | Stored as configuration for compatibility, but not passed directly to the legacy helper in `show`. |

#### Showing And Hiding A Modal

```javascript
modal.show('Agent Details', '<p>Agent information</p>', () => {
    saveAgent();
}, 'Save');

modal.hide();
```

`show(title, content, okCallback, okButtonText)` performs these steps:

1. Determines the Bootstrap size class from `options.size`.
2. Assembles modal markup, including title, body, cancel button, and optional OK button.
3. Calls `setModalContent(this.modalId, title, content, this.options.size)` to update the existing modal structure.
4. Calls `showModal` with the OK button identifier when an OK callback exists, or without it otherwise.

The locally assembled `modalContent` string is not passed to the helper and therefore does not itself replace the modal DOM. The effective rendering behavior comes from `setModalContent` and `showModal`.

`hide()` looks up the element by `modalId`, obtains its Bootstrap modal instance, and calls `hide()` when an instance exists. It safely does nothing when the element or instance cannot be found.

#### Modal Invocation Flow

```mermaid
sequenceDiagram
    participant Page as Page Logic
    participant Component as ModernModal
    participant Helpers as Legacy Modal Helpers
    participant Bootstrap as Bootstrap Modal
    Page->>Component: show(title, content, callback, button text)
    Component->>Helpers: setModalContent(modalId, title, content, size)
    Component->>Helpers: showModal(modalId, okButtonId, callback)
    Helpers->>Bootstrap: Display configured modal
    Bootstrap-->>Page: User clicks OK or Cancel
    Page-->>Component: hide() when dismissal is requested
```

### Modern Card

`ModernCard` renders a status-oriented card into a supplied DOM container.

#### Construction And Rendering

```javascript
const card = createModernCard(document.getElementById('agentCard'), {
    title: 'Agent Health',
    icon: 'fa-server',
    status: 'success',
    content: '<p>Agent is online.</p>',
    actions: [
        {
            label: 'Open',
            class: 'btn-primary',
            onclick: 'openAgentDetails()'
        }
    ]
});
```

The constructor accepts these options:

| Option | Default | Description |
| --- | --- | --- |
| `title` | Empty string | Card heading. |
| `icon` | Empty string | Font Awesome class suffix used in the header icon. |
| `status` | `default` | Status presentation: `default`, `success`, `warning`, or `danger`. |
| `actions` | Empty array | Button definitions rendered in the footer. |
| `content` | Empty string | HTML inserted into the card body. |

`render()` replaces `container.innerHTML` with a card containing a header, status badge, body, and optional action footer. Status presentation maps as follows:

| Status | Border | Status icon | Text color |
| --- | --- | --- | --- |
| `default` | None | `fa-circle` | `text-muted` |
| `success` | `border-success` | `fa-check-circle` | `text-success` |
| `warning` | `border-warning` | `fa-exclamation-circle` | `text-warning` |
| `danger` | `border-danger` | `fa-times-circle` | `text-danger` |

#### Updating Status

```javascript
card.updateStatus('warning');
```

`updateStatus(status)` changes the existing card without rerendering the whole container. It removes known border and text-color classes, applies the classes for the new status, updates the status icon class, and replaces the visible status text.

The method assumes that `render()` has already created `.modern-card`, `.status-text`, and `.status-badge i` descendants. It also assumes that the supplied status is one of the four supported values; unsupported values result in empty class additions and an undefined icon class.

### Icon Upload Component

`IconUploadComponent` provides a reusable text-input, file-upload, preview, and remove control for an icon identified by `iconKey`.

```javascript
const iconUpload = createIconUploadComponent(
    'company',
    document.getElementById('companyIcon'),
    {
        label: 'Company',
        currentValue: '/images/company.png',
        normalizePreviewUrl: value => value,
        onUrlInput: (key, value) => updateIconValue(key, value),
        onUpload: async (key, file) => uploadIcon(key, file),
        onRemove: key => resetIcon(key)
    }
);
```

Options are:

| Option | Default | Description |
| --- | --- | --- |
| `label` | `iconKey` | Human-readable label used in the URL input placeholder. |
| `currentValue` | Empty string | Initial URL or data URL. |
| `onUpload` | `null` | Async-capable callback receiving `(iconKey, file)`. |
| `onRemove` | `null` | Callback receiving `iconKey` after the preview is cleared. |
| `onUrlInput` | `null` | Callback receiving `(iconKey, value)` after URL input changes or removal. |
| `normalizePreviewUrl` | `null` | Optional function used to turn a stored value into a preview URL. |

#### Rendering And Global Registration

`render()` creates:

- A text input for a URL or data URL.
- An upload button accepting SVG and PNG files.
- A hidden preview row containing an image and a default-icon button.
- A hidden file input.

After rendering, the instance is registered at `window.iconUploadComponents[iconKey]`. Inline event handlers use this registry to route input, upload, and removal events back to the component instance.

#### URL Input Flow

```mermaid
flowchart TD
    Input["User Enters URL"] --> Handler["handleUrlInput"]
    Handler --> Value["Trim Input Value"]
    Value --> HasValue{"Value Present?"}
    HasValue -->|"Yes"| Preview["Show Preview And Set Source"]
    HasValue -->|"No"| Clear["Hide Preview And Clear Source"]
    Preview --> Callback["Invoke onUrlInput"]
    Clear --> Callback
    Callback --> Page["Page-Level State Handling"]
```

`handleUrlInput(input)` trims the input value, shows or hides the preview container, updates an image source or background image, and invokes `onUrlInput` when configured. For image previews, the value is passed through `getPreviewSrc`, which calls `normalizePreviewUrl` when it is a function and falls back to the original value if normalization throws.

#### File Upload Flow

```mermaid
flowchart TD
    User["User Selects File"] --> Upload["handleFileUpload"]
    Upload --> Validate{"File Available?"}
    Validate -->|"No"| Stop["Return"]
    Validate -->|"Yes"| Loading["Disable Button And Show Loading"]
    Loading --> Callback["Await onUpload"]
    Callback --> Result{"Upload Succeeds?"}
    Result -->|"Yes"| Success["Show Success State"]
    Success --> Path{"Result Has Path?"}
    Path -->|"Yes"| Update["Update Preview And Text Input"]
    Path -->|"No"| ResetSuccess["Restore Button After Delay"]
    Update --> ResetSuccess
    Result -->|"No"| Failure["Show Failure State And Restore Button"]
    ResetSuccess --> ClearInput["Clear File Input Value"]
    Failure --> ClearInput
```

`handleFileUpload(input)` returns immediately when no file is selected. Otherwise, it temporarily disables the upload button and invokes `onUpload` with the selected file. A successful callback result containing `path` updates the preview and text input. Success and failure presentation states are restored after two seconds, and the file input value is cleared at the end of the operation.

Errors from the callback are caught and represented by a temporary failure state. The component does not display the caught error or persist the file itself; upload transport and storage remain page responsibilities.

#### Removing An Icon

`removeIcon()` hides the preview, clears the image source or background image, empties the text input, invokes `onUrlInput(iconKey, '')`, and then invokes `onRemove(iconKey)` when configured.

## Utility Functions

### `createModernModal`

Constructs and returns a `ModernModal` instance without showing it.

```javascript
const modal = createModernModal('helpModal', { size: 'large' });
```

### `createModernCard`

Constructs a `ModernCard`, immediately calls `render()`, and returns the rendered instance.

```javascript
const card = createModernCard(container, { title: 'Status' });
```

### `createIconUploadComponent`

Constructs an `IconUploadComponent`, immediately calls `render()`, and returns the registered instance.

### `openModal`

`openModal(options)` is a procedural compatibility helper for migrating repeated modal setup code.

```javascript
openModal({
    modalId: 'agent',
    title: 'Add Agent',
    body: '<p>Enter agent details.</p>',
    size: 'large',
    okButtonId: 'saveAgent',
    onOk: saveAgent
});
```

Its defaults are:

| Option | Default |
| --- | --- |
| `modalId` | `xxAddAgent` |
| `title` | Empty string |
| `body` | Empty string |
| `size` | `null` |
| `okButtonId` | `idx_dlgOkButton` |
| `onOk` | `null` |
| `b` | `null` |
| `tag` | `null` |

The helper calls `setModalContent(modalId, title, body, size)` and then calls `showModal(`${modalId}Modal`, okButtonId, onOk, b, tag)`. Callers should account for the distinction between the identifier passed to `setModalContent` and the identifier passed to `showModal`.

## Component Relationships

```mermaid
classDiagram
    class ModernModal {
        +modalId
        +options
        +show(title, content, okCallback, okButtonText)
        +hide()
    }
    class ModernCard {
        +container
        +options
        +render()
        +updateStatus(status)
    }
    class IconUploadComponent {
        +iconKey
        +container
        +options
        +getPreviewSrc(value)
        +render()
        +triggerFileUpload()
        +handleUrlInput(input)
        +handleFileUpload(input)
        +removeIcon()
    }
    class PageLogic {
        +persistence callbacks
        +status handling
    }
    class ModalHelpers {
        +setModalContent()
        +showModal()
    }
    ModernModal --> ModalHelpers
    IconUploadComponent --> PageLogic
    ModernCard --> PageLogic
```

## Lifecycle And State Ownership

| Concern | Owned By Ui Components | Owned By Calling Page |
| --- | --- | --- |
| Input and preview markup | Yes | No |
| Modal and card presentation markup | Yes, through the component or existing helper | No |
| Upload transport and storage | No | Yes, through `onUpload` |
| Persistence of URL or uploaded path | No | Yes, through callbacks |
| Domain-specific status changes | Only visual rendering | Yes |
| Modal helper implementation | No | Existing shared modal infrastructure |

This split allows pages to migrate incrementally. A page can use `ModernCard` or `IconUploadComponent` while retaining its current persistence and API code. Modal migration can use `openModal` first, then move to `ModernModal` where an object-oriented lifecycle is useful.

## Integration Requirements

Before using the components in a browser page, ensure that:

1. `public/js/ui-components.js` is loaded after or alongside the code that provides `setModalContent` and `showModal` when modal functionality is needed.
2. Bootstrap is available for modal instance lookup and modal CSS classes.
3. Font Awesome is available if the generated status and action icons should render as intended.
4. Each `IconUploadComponent` receives a unique `iconKey` within `window.iconUploadComponents` and within the generated element IDs.
5. The supplied container exists before calling a factory or `render()`.

## Security And Robustness Considerations

The components interpolate titles, body content, labels, URLs, icon keys, action handlers, and callback results into HTML or inline attributes. Callers should treat these values as trusted or sanitize and validate them before passing them to the components. In particular:

- Do not pass untrusted HTML as `content` or `body` without sanitization.
- Validate `iconKey` so generated IDs and global registry lookups cannot collide or produce malformed markup.
- Validate uploaded file type and size in the callback and on the server; the `accept` attribute is only a browser hint.
- Validate or normalize preview URLs before assigning them to image sources or CSS background images.
- Avoid constructing `onclick` strings from untrusted values in `ModernCard` actions.
- Keep callback operations idempotent where possible, because users can trigger input and upload events repeatedly.

## Common Usage Patterns

### Status Card With A Later State Change

```javascript
const healthCard = createModernCard(container, {
    title: 'Connection',
    icon: 'fa-plug',
    status: 'default',
    content: '<p>Checking connection...</p>'
});

checkConnection().then(isHealthy => {
    healthCard.updateStatus(isHealthy ? 'success' : 'danger');
});
```

### Upload Component With Page-Owned Persistence

```javascript
createIconUploadComponent('logo', container, {
    label: 'Logo',
    currentValue: savedLogoPath,
    onUrlInput: (key, value) => {
        pendingValues[key] = value;
    },
    onUpload: async (key, file) => {
        const result = await uploadLogo(file);
        pendingValues[key] = result.path;
        return result;
    },
    onRemove: key => {
        pendingValues[key] = '';
    }
});
```

## Export Surface

When CommonJS is available, the module exports:

- `ModernModal`
- `ModernCard`
- `IconUploadComponent`
- `createModernModal`
- `createModernCard`
- `createIconUploadComponent`

`openModal` is defined as a utility function in the file but is not included in the CommonJS export object. Browser consumers can use it when the script is loaded into the page; CommonJS consumers should not assume it is exported through `require`.

## Migration Guidance

The file is designed to reduce repeated modal setup in page templates. A practical migration sequence is:

1. Replace a repeated `setModalContent` and `showModal` pair with `openModal` while preserving the existing modal identifiers and callbacks.
2. Move repeated card markup to `createModernCard` when the card follows the shared status pattern.
3. Move repeated icon URL, file input, preview, and remove markup to `createIconUploadComponent`.
4. Keep page-specific persistence in callbacks rather than adding API or storage behavior to this module.
5. Migrate to `ModernModal` when callers need an explicit modal instance and `hide()` lifecycle method.

This approach preserves the existing helper infrastructure while creating a single place to improve shared presentation behavior.
