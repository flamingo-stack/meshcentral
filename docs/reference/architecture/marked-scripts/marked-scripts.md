# Marked Scripts

The Marked Scripts module is the browser-distributed Markdown compiler bundled in `public/scripts/marked.js`. It is based on Marked v14.1.3 and converts Markdown source into HTML through a configurable pipeline of preprocessing hooks, block and inline tokenization, token traversal, and rendering. The bundle exposes both a convenient `marked` function and the lower-level lexer, parser, renderer, tokenizer, hook, and extension APIs.

The file is generated from the upstream Marked source and should not be edited directly. The generated bundle identifies the upstream project as [Marked](https://github.com/markedjs/marked).

## Responsibilities

Marked Scripts provides the following capabilities:

- Parse complete Markdown documents into HTML.
- Parse inline Markdown without wrapping the result in a paragraph element.
- Recognize CommonMark-style block and inline syntax.
- Enable GitHub Flavored Markdown behavior by default.
- Support headings, paragraphs, lists, block quotes, code blocks, links, images, tables, task lists, deletion, autolinks, and line breaks.
- Allow applications to replace or extend tokenizers, renderers, hooks, and token traversal callbacks.
- Offer synchronous and asynchronous compilation modes.
- Provide a text-only renderer for extracting textual content from tokens.
- Expose token streams for inspection, transformation, indexing, or validation before HTML generation.

## Architecture Overview

Marked Scripts is organized as a pipeline. `Marked` owns configuration and public APIs, `_Lexer` converts source into tokens, `_Tokenizer` recognizes individual constructs, `_Parser` consumes tokens, and `_Renderer` produces HTML. `_Hooks` and extension configuration can intercept the stages.

```mermaid
flowchart LR
    Source["Markdown source"] --> Facade["Marked facade"]
    Facade --> Hooks["Preprocess hooks"]
    Hooks --> Lexer["_Lexer"]
    Lexer --> Tokenizer["_Tokenizer"]
    Tokenizer --> Tokens["Block and inline tokens"]
    Tokens --> Walk["walkTokens callbacks"]
    Walk --> Parser["_Parser"]
    Parser --> Renderer["_Renderer"]
    Renderer --> HTML["HTML output"]
    HTML --> Post["Postprocess hooks"]
```

The default instance is created near the end of the bundle and is exposed through the `marked` function. The same instance also exposes constructors and convenience methods for callers that need more control.

## Public Surface

The bundle exports these primary values:

| Export | Purpose |
| --- | --- |
| `marked` | Default Markdown-to-HTML function and configured parser facade. |
| `parse` | Alias for the default `marked` function. |
| `parseInline` | Compile inline tokens without a surrounding block paragraph. |
| `lexer` | Convert a Markdown document into block and inline tokens. |
| `parser` | Convert an existing token list into HTML. |
| `Marked` | Configurable class for isolated parser instances. |
| `Lexer` | Lexer class with static block and inline lexing methods. |
| `Tokenizer` | Token recognition class that can be extended or replaced. |
| `Parser` | Token-to-output class that dispatches to renderers. |
| `Renderer` | Default HTML renderer. |
| `TextRenderer` | Renderer that returns textual content rather than HTML. |
| `Hooks` | Preprocessing, token-processing, and postprocessing extension point. |
| `use` | Register extensions on the default instance. |
| `walkTokens` | Visit tokens recursively. |
| `defaults` and `getDefaults` | Inspect or configure parser defaults. |

## Default Configuration

`_getDefaults` initializes the parser with these behaviors:

- `async` is disabled.
- `breaks` is disabled, so ordinary newlines do not automatically become line breaks.
- `extensions` is unset until extensions are registered.
- `gfm` is enabled.
- `hooks`, `renderer`, and `tokenizer` are unset until custom objects are supplied.
- `pedantic` is disabled.
- `silent` is disabled, so parsing errors are thrown rather than converted into an error fragment.
- `walkTokens` is unset.

The `Marked.setOptions` method merges new values into the instance defaults. The top-level `marked.setOptions` and `marked.options` functions update the shared default instance and then synchronize the exported `defaults` object.

## End-to-End Processing Flow

A normal synchronous parse follows the sequence below.

```mermaid
sequenceDiagram
    participant Caller
    participant Marked
    participant Hooks
    participant Lexer
    participant Walker
    participant Parser
    participant Renderer

    Caller->>Marked: parse(markdown, options)
    Marked->>Marked: Merge instance and call options
    Marked->>Hooks: preprocess(source)
    Hooks-->>Marked: Prepared source
    Marked->>Lexer: Lex block and inline syntax
    Lexer-->>Marked: Token tree
    Marked->>Hooks: processAllTokens(tokens)
    Hooks-->>Marked: Processed tokens
    Marked->>Walker: Visit tokens when configured
    Walker-->>Marked: Callback results
    Marked->>Parser: Parse tokens
    Parser->>Renderer: Render each token
    Renderer-->>Parser: HTML fragments
    Parser-->>Marked: HTML
    Marked->>Hooks: postprocess(html)
    Hooks-->>Marked: Final HTML
    Marked-->>Caller: HTML result
```

When `async` is enabled, the same conceptual stages are chained with promises. Hook results may be asynchronous, token walking waits for all callback promises, and errors are routed through the asynchronous error handler.

## Marked Facade

The `Marked` class is the module's orchestration layer. Its constructor accepts extension packs and delegates to `use`. The class exposes `parse`, `parseInline`, `lexer`, `parser`, `walkTokens`, and `setOptions` methods, while also exposing the component constructors used by callers that need direct control.

`parseMarkdown` creates the actual block or inline parse function. It performs the following validation and setup:

1. Merge per-call options over instance defaults.
2. Select synchronous or asynchronous error handling.
3. Reject null, undefined, and non-string input.
4. Configure hooks with the current options and whether the operation is block-level.
5. Select the lexer and parser supplied by hooks, or the standard `_Lexer` and `_Parser` implementations.
6. Execute preprocessing, lexing, token processing, token walking, parsing, and postprocessing.
7. Return HTML, a promise for HTML, or a formatted error fragment when silent mode is enabled.

Errors include a reference to the upstream Marked project before being thrown or returned in silent mode.

## Lexing and Tokenization

### `_Lexer`

`_Lexer` coordinates block and inline tokenization. It normalizes carriage returns, selects the grammar family, stores link definitions, tracks parsing state, and queues inline work discovered during block parsing.

The lexer selects grammars as follows:

```mermaid
flowchart TD
    Options["Parser options"] --> Pedantic{"Pedantic enabled?"}
    Pedantic -->|"yes"| PedanticRules["Pedantic block and inline grammar"]
    Pedantic -->|"no"| Gfm{"GFM enabled?"}
    Gfm -->|"yes"| Breaks{"Breaks enabled?"}
    Gfm -->|"no"| NormalRules["Normal block and inline grammar"]
    Breaks -->|"yes"| BreakRules["GFM grammar with line breaks"]
    Breaks -->|"no"| GfmRules["Standard GFM grammar"]
```

Block tokenization checks extension tokenizers first, then recognizes whitespace, indented code, fenced code, headings, horizontal rules, block quotes, lists, HTML, link definitions, tables, setext headings, paragraphs, and text. Inline tokenization similarly checks extensions before processing escapes, tags, links, reference links, emphasis, code spans, breaks, deletion, autolinks, URLs, and plain text.

The lexer maintains these state flags:

- `inLink` prevents nested automatic URL handling inside links.
- `inRawBlock` prevents escaping text inside raw blocks such as code and script content.
- `top` distinguishes top-level block parsing from nested parsing.

### `_Tokenizer`

`_Tokenizer` contains the construct-specific recognition methods. Each method receives the remaining source and returns either a token or no result. The tokenizer does not render output; it records source text and semantic fields such as heading depth, link destinations, list state, code language, and child tokens.

Important tokenization behavior includes:

- Escaping HTML-sensitive characters in ordinary text and code spans.
- Preserving raw HTML as HTML tokens for the renderer.
- Normalizing link destinations through later URL cleaning.
- Building nested tokens for emphasis, strong text, deletion, links, lists, tables, and block quotes.
- Recording reference definitions in the lexer's `tokens.links` map.
- Detecting GFM tables, task list items, strikethrough, and bare URLs.
- Masking links, code spans, HTML, escaped punctuation, and reference links while resolving emphasis delimiters.

## Parsing and Rendering

### `_Parser`

`_Parser` traverses block tokens and dispatches each token to a renderer method. It separately handles inline token lists so nested content can be rendered recursively.

The parser supports renderer extensions before its built-in dispatch. If an extension returns a value other than `false`, that value is used. Returning `false` falls back to the existing renderer for compatible built-in token types. Unknown token types produce an error unless silent mode is active.

For top-level text tokens, `_Parser` creates a paragraph-shaped rendering context. Nested text is emitted without adding a paragraph wrapper. This distinction allows list items, table cells, and other nested structures to render correctly.

### `_Renderer`

`_Renderer` converts tokens to HTML. Its block-level output includes:

- Paragraph elements for paragraphs.
- Heading elements with the token depth.
- Ordered and unordered lists, including a non-default ordered-list start value.
- Disabled checkbox inputs for GFM task items.
- Block quotes, horizontal rules, code blocks, and tables.
- Raw HTML passthrough for HTML tokens.

Its inline output includes strong, emphasis, code span, line break, deletion, link, image, and text handling. Link and image destinations pass through `cleanUrl`, which applies URI encoding and returns no output destination when encoding fails. Invalid destinations fall back to the visible text rather than producing a link or image element.

The default renderer emits HTML strings directly. Applications that need stricter output policy should provide renderer overrides or sanitize the resulting HTML in an outer integration layer.

### `_TextRenderer`

`_TextRenderer` extracts readable text from inline tokens. Formatting markers are discarded, links and images contribute their text, HTML contributes its text content, and line breaks contribute an empty string. It is used by the parser as a reusable text-only renderer and can also support applications that need labels, previews, search text, or accessibility content.

## Hooks and Extensions

### `_Hooks`

`_Hooks` defines the lifecycle extension points:

| Hook | Stage | Default behavior |
| --- | --- | --- |
| `preprocess` | Before lexing | Returns the source unchanged. |
| `processAllTokens` | After lexing and before token walking | Returns the token list unchanged. |
| `postprocess` | After rendering | Returns the HTML unchanged. |
| `provideLexer` | Lexer selection | Selects block or inline lexing based on the current operation. |
| `provideParser` | Parser selection | Selects block or inline parsing based on the current operation. |

`_Hooks.passThroughHooks` identifies lifecycle hooks that are composed in order. In asynchronous mode, those hooks are wrapped so each result can be awaited before the previous hook in the chain runs.

### Extension registration through `Marked.use`

Extension packs can contribute several kinds of behavior:

- **Renderer extensions** add handlers for named token types. Existing handlers are wrapped so returning `false` falls back to the previous implementation.
- **Tokenizer extensions** add block or inline tokenizers. They must declare a valid level and are placed ahead of existing extension tokenizers. Optional `start` functions allow the lexer to stop a paragraph or text token before a custom construct.
- **Child-token metadata** tells `walkTokens` which nested token properties must be traversed for custom token types.
- **Hook extensions** wrap supported hook methods while preserving the existing chain.
- **Walk callbacks** run for every token and compose with previously configured callbacks.

The registration code validates extension names, tokenizer levels, renderer names, tokenizer names, and hook names. Attempts to replace an unknown renderer, tokenizer, or hook fail immediately.

```mermaid
flowchart TD
    Pack["Extension pack"] --> RendererExt["Renderer handlers"]
    Pack --> TokenizerExt["Block or inline tokenizers"]
    Pack --> HookExt["Lifecycle hooks"]
    Pack --> ChildMeta["Child-token metadata"]
    Pack --> WalkExt["Token callbacks"]
    RendererExt --> Defaults["Merged parser defaults"]
    TokenizerExt --> Defaults
    HookExt --> Defaults
    ChildMeta --> Defaults
    WalkExt --> Defaults
    Defaults --> Pipeline["Configured parse pipeline"]
```

## Token Traversal

`Marked.walkTokens` recursively visits the token tree and returns the concatenated callback results. It explicitly traverses table headers and cells, list items, and extension-defined child-token properties. For ordinary tokens, it follows the token's `tokens` property when present.

Token walking is useful for:

- Collecting headings and building navigation.
- Rewriting or annotating tokens before rendering.
- Measuring links, images, code blocks, and other content.
- Applying custom validation rules.
- Resolving extension-defined nested structures.

In asynchronous parsing, callback results are collected with `Promise.all` before rendering begins.

## Error Handling

The parser reports errors for invalid input types, unknown token types, invalid extension declarations, unsupported extension targets, and lexer loops. The `onError` handler appends an upstream reporting hint and then follows the configured mode:

- Normal synchronous mode throws the error.
- Normal asynchronous mode rejects a promise.
- Silent synchronous mode returns an escaped HTML error fragment.
- Silent asynchronous mode resolves a promise containing the escaped error fragment.

Silent mode is therefore a presentation choice, not a recovery strategy. Callers that need reliable diagnostics should keep silent mode disabled and handle exceptions at the integration boundary.

## Security and Output Considerations

Marked Scripts is a Markdown parser and HTML renderer, not a complete HTML security boundary. The default renderer deliberately preserves HTML tokens and emits HTML from Markdown constructs. Applications that display untrusted Markdown should apply an appropriate HTML sanitization policy after rendering, or override rendering behavior for the relevant token types.

The renderer does perform limited safety-related processing:

- Text and code content is HTML-escaped.
- Link and image destinations are URI-encoded through `cleanUrl`.
- Invalid URI encoding causes the destination to be omitted in favor of visible text.
- Titles and language class values are escaped before insertion.

These protections do not replace application-level sanitization, URL policy enforcement, content security policy, or authorization checks.

## Operational Boundaries

Marked Scripts is a client-side utility bundle. It does not provide persistence, network transport, authentication, document storage, or Markdown file discovery. Consumers supply the Markdown string and decide where the returned HTML is inserted and how it is sanitized.

The file is a generated UMD bundle. It can be consumed through CommonJS, AMD, or a global `marked` object, depending on the host environment. Changes should be made in the upstream source or the project build process rather than by editing `public/scripts/marked.js` directly.

## Maintenance Notes

- Keep the generated bundle aligned with the declared Marked v14.1.3 implementation.
- Treat parser defaults as shared mutable configuration on the default `marked` instance; use `new Marked()` when isolation is required.
- Confirm that custom renderer and tokenizer names exist before registering extensions.
- Register child-token metadata when introducing custom nested token structures so traversal remains complete.
- Test both block parsing and inline parsing when changing hooks or grammar behavior.
- Test synchronous and asynchronous paths when an extension enables asynchronous operation.
- Sanitize rendered HTML when Markdown is supplied by an untrusted author.
