# Novnc Localization

The Novnc Localization module provides language selection, translation dictionary loading, string lookup, and browser DOM translation for the embedded noVNC client. It is implemented by `Localizer` in `public/novnc/app/localization.js` and exposes a shared `l10n` instance together with a bound default lookup function.

## Responsibilities

The module has four primary responsibilities:

- Select the best supported language from the browser's preferred language list.
- Load a language dictionary from a configurable base URL when the selected language is not English.
- Translate individual identifiers or source strings through `get()`.
- Traverse the document body and translate eligible text nodes and HTML attributes through `translateDOM()`.

English is the built-in fallback. No English dictionary request is made, and missing dictionary entries return their original identifier.

## Architecture Overview

```mermaid
flowchart TD
    Browser["Browser language preferences"] --> Localizer["Localizer"]
    Supported["Supported language list"] --> Localizer
    Localizer --> Selection["Language selection"]
    Selection --> Dictionary["Language dictionary fetch"]
    BaseURL["Dictionary base URL"] --> Dictionary
    Dictionary --> Lookup["Translation lookup"]
    Lookup --> Direct["get(id)"]
    Lookup --> DOM["translateDOM()"]
    DOM --> Document["Document body"]
    Direct --> Consumer["noVNC UI consumer"]
    Document --> Consumer
```

The implementation is self-contained. It uses browser globals—`window.navigator`, `navigator`, `fetch`, and `document`—rather than importing another project module. The exported singleton is suitable for application-wide use after setup has completed.

## Component Structure

### Localizer

`Localizer` owns the active language and the currently loaded translation dictionary.

| Member | Purpose |
| --- | --- |
| `language` | Selected language code. Initialized to `en`. |
| `_dictionary` | Loaded translation object, or `undefined` for English or before loading. |
| `setup(supportedLanguages, baseURL)` | Resets state, chooses a language, and loads its dictionary if needed. |
| `_setupLanguage(supportedLanguages)` | Matches browser language preferences against supported languages. |
| `_setupDictionary(baseURL)` | Builds the dictionary URL and fetches the selected language JSON. |
| `get(id)` | Returns a translated value when present, otherwise the input identifier. |
| `translateDOM()` | Recursively translates eligible text nodes and attributes in `document.body`. |

### Module Exports

The module exports three usable entry points:

- `Localizer`, the class for independently managed localization state.
- `l10n`, a shared `Localizer` instance.
- The default export, which is `l10n.get` bound to the shared instance. This permits concise translation lookups without losing the instance context.

## Language Selection

`setup()` always begins by restoring English and clearing the previous dictionary. It then calls `_setupLanguage()` with the application's supported language codes.

The browser preference source is selected as follows:

1. Use `window.navigator.languages` when it is an object.
2. Otherwise use `navigator.language` or `navigator.userLanguage` as a single-item preference list.
3. Normalize each preference by lowercasing it, replacing an underscore with a hyphen, and splitting it into language and region components.

Each preferred language is evaluated in three passes:

1. **Perfect language and region match** — both components must match a supported language.
2. **English fallback** — an English preference leaves the selected language as `en` when no perfect match was found.
3. **Base-language match** — the first supported language with the same base language and no region is selected.

If no preference matches, the initial `en` selection remains active. The comparison is case-insensitive, but the original supported-language string is retained as `this.language`, so dictionary filenames preserve the configured spelling and format.

```mermaid
flowchart TD
    Start["Start setup"] --> Reset["Set language to en and clear dictionary"]
    Reset --> Preferences["Read browser preferences"]
    Preferences --> Exact{{"Exact language and region match?"}}
    Exact -->|"Yes"| Select["Select supported language"]
    Exact -->|"No"| English{{"Preference base language is en?"}}
    English -->|"Yes"| KeepEnglish["Keep en"]
    English -->|"No"| Base{{"Unregionalized supported language matches?"}}
    Base -->|"Yes"| Select
    Base -->|"No"| Next["Try next preference"]
    Next --> Exact
    KeepEnglish --> Dictionary["Configure dictionary"]
    Select --> Dictionary
```

## Dictionary Loading

`_setupDictionary(baseURL)` normalizes the base URL before loading a dictionary:

- A truthy base URL receives a trailing slash when one is not already present.
- A falsy base URL becomes an empty string.
- English skips the network request entirely.
- Other languages are loaded from `baseURL + language + ".json"`.

The response must be successful. A non-OK response causes the method to throw an error containing the HTTP status and status text. A successful response is parsed as JSON and stored in `_dictionary`.

The expected runtime layout is therefore a directory containing files named after the configured language values, for example `fr.json` or `de-DE.json`. The module does not validate the dictionary schema; values are read by identifier at lookup time.

```mermaid
sequenceDiagram
    participant App as "Application"
    participant L10n as "Localizer"
    participant Server as "Dictionary server"
    App->>L10n: setup(supportedLanguages, baseURL)
    L10n->>L10n: Reset language and dictionary
    L10n->>L10n: Select preferred supported language
    alt Selected language is en
        L10n-->>App: Setup resolves without fetch
    else Selected language is non-English
        L10n->>Server: Fetch baseURL/language.json
        Server-->>L10n: JSON dictionary or HTTP error
        L10n-->>App: Setup resolves or rejects
    end
```

## Translation Lookup

`get(id)` performs a simple dictionary lookup:

- If a dictionary exists and its value for `id` is truthy, that value is returned.
- Otherwise, `id` itself is returned.

This fallback makes source text or identifiers usable without a translation file. It also means falsy dictionary values, such as an empty string, do not replace the identifier.

The method does not interpolate variables, format plurals, or transform values. Translation keys are matched exactly after the DOM-specific whitespace normalization described below.

## DOM Translation

`translateDOM()` starts at `document.body` with translation enabled and recursively visits descendant nodes. It follows the HTML `translate` attribute semantics implemented in the module:

- An absent attribute preserves the inherited state.
- An empty `translate` value or `translate="yes"` enables translation for the element and descendants.
- `translate="no"` disables translation for the element and descendants.

When translation is enabled, the module translates text nodes and the following attributes under their applicable element conditions:

| Attribute | Applicable elements |
| --- | --- |
| `abbr` | `TH` |
| `alt` | `AREA`, `IMG`, `INPUT` |
| `download` | `A`, `AREA` |
| `label` | `MENUITEM`, `MENU`, `OPTGROUP`, `OPTION`, `TRACK` |
| `placeholder` | `INPUT`, `TEXTAREA` |
| `title` | Any element with the attribute |
| `value` | `INPUT` elements whose type is `reset`, `button`, or `submit` |

The implementation currently does not update the `lang` attribute.

### Text Normalization

Before a text node or attribute value is looked up, `translateDOM()`:

1. Splits the value on line breaks.
2. Trims each line.
3. Joins lines with a single space.
4. Trims the final result.
5. Passes the normalized string to `get()`.

This allows source formatting whitespace to differ from the dictionary key while preserving the fallback behavior for untranslated content.

```mermaid
flowchart TD
    Body["document.body"] --> Visit["Visit element"]
    Visit --> Flag{{"translate attribute changes state?"}}
    Flag -->|"Yes"| State["Update inherited translation state"]
    Flag -->|"No"| Enabled{{"Translation enabled?"}}
    State --> Enabled
    Enabled -->|"No"| Children["Visit child elements"]
    Enabled -->|"Yes"| Attributes["Translate eligible attributes"]
    Attributes --> Text["Normalize text node"]
    Text --> Lookup["Call get()"]
    Lookup --> Replace["Replace source value"]
    Replace --> Children
    Children --> Visit
```

## Runtime Interaction

A typical integration sequence is:

1. Construct or reuse the shared `l10n` instance.
2. Call `await l10n.setup(supportedLanguages, baseURL)` during UI initialization.
3. Use the default export or `l10n.get(id)` for strings created programmatically.
4. Call `l10n.translateDOM()` after the localizable DOM has been rendered.
5. Re-run `translateDOM()` after adding or replacing localizable content.

Because setup is asynchronous, callers should wait for it before translating the initial interface. A failed non-English dictionary request rejects setup and leaves the caller responsible for deciding whether to retry, switch to English, or report the failure.

## Operational Considerations

- **English has no required asset:** The default English path works without a dictionary file.
- **Dictionary URL construction is direct:** The selected language becomes part of the requested filename, so supported language values should be compatible with the deployed asset names.
- **DOM availability is required:** `translateDOM()` assumes that `document.body` exists.
- **Repeated translation is possible:** Calling `translateDOM()` on already translated content performs another lookup using the translated value. Dictionary design and invocation timing should account for that behavior.
- **State is mutable:** Calling `setup()` replaces the active language and dictionary on the shared `l10n` instance.
- **No caching is implemented:** Each non-English `setup()` call fetches the selected dictionary again.

## Source Location

The implementation is located at `public/novnc/app/localization.js`. It is part of the noVNC client area and is independent of the Novnc Crypto, Novnc Decoders, and Novnc Core modules at the component level shown here. Those modules may participate in the broader client runtime, but no direct import relationship is present in the provided localization source.
