
# Security

MeshCentral is a browser-based remote management and administration service: it terminates
administrator sessions, manages device agents, brokers remote-desktop (noVNC/RDP) traffic, and
stores credentials, certificates, and configuration for every managed device. This document
describes the security-relevant patterns already present in the repository so new contributions
match them, and the active review rules that are enforced on this repository.

> This repository publishes the npm artifact `meshcentral` (version 1.1.57) and is delivered as a
> container image (`ghcr.io/flamingo-stack/meshcentral/meshcentral`) and a Helm chart
> (`oci://ghcr.io/flamingo-stack/meshcentral/helm-charts/meshcentral`), built by the
> `.github/workflows/release.yml` and `.github/workflows/test.yml` workflows. The ecosystem graph
> records no upstream dependencies and no downstream consumers for this repository; treat it as a
> self-contained service boundary when reasoning about trust.

For environment setup itself, see [Environment Setup](../setup/environment.md) and
[Local Development](../setup/local-development.md). For the broader module layout referenced
below, see [Architecture Overview](../architecture/README.md).

## Authentication And Authorization Patterns

### Server-Side Module Shape

Server-side modules in this repository (`webserver.js`, `meshuser.js`, `db.js`,
`letsencrypt.js`, `pass.js`, `webauthn.js`, and files under `amt/` and `plugins/`) follow a
consistent factory-function pattern: a `Create*` function builds a local `obj` (or `const obj =
{}`), attaches methods to it, and returns `obj`. This is an enforced convention
(`MESHCENT-001`), not a stylistic preference — session, database, and credential-handling code is
expected to be reviewable as a self-contained object graph rather than scattered class instances.
`letsencrypt.js`'s `CreateLetsEncrypt(parent)` is a representative example: it builds `obj`,
attaches `obj.getCertificate`, `obj.checkRenewCertificate`, `obj.requestCertificate`, and
`obj.getStats`, and returns `obj` to the caller.

### Session And Credential Primitives

- **`pass.js`** and **`webauthn.js`** are the credential and second-factor primitives referenced
  throughout the server stack (password hashing/verification and WebAuthn/FIDO2 flows
  respectively). `otplib` in `package.json` backs one-time-password (TOTP) second-factor support.
- **`cookie-session`** (declared in `package.json`) is used for session cookie management on the
  Express (`express`, `express-ws`) web server defined in `webserver.js`.
- **AMT (Intel Active Management Technology) authentication** is handled by the `amt/` module
  family (`amt-wsman.js`, `amt-wsman-comm.js`, `amt-xml.js`) for out-of-band device management
  sessions, separate from the MeshCentral user/session authentication path.
- **Agent authentication** (device-to-server) lives in `meshagent.js` and the various
  `agents/meshcore*.js` files, which authenticate managed devices back to the server over
  WebSocket.

### WebSocket Command Dispatch — The Authorization Chokepoint

Nearly every privileged action in MeshCentral — managing devices, issuing remote-desktop
sessions, changing user state — arrives as a JSON command over an already-authenticated
WebSocket connection (see `webserver.js`, `meshuser.js`, `meshrelay.js`, `mqttbroker.js`). The
repository enforces a strict, uniform shape for these handlers:

1. Parse the incoming buffer/string with `JSON.parse` inside a `try/catch` that returns on
   failure (`MESHCENT-002-2`).
2. Validate `command.action` with `common.validateString(command.action, minLen, maxLen)` **before**
   the dispatch `switch`, not inside individual `case` blocks (`MESHCENT-010`).
3. Dispatch exclusively via `switch (command.action)` — never an if/else chain or a dispatch
   table (`MESHCENT-002-2`).
4. Always include a `default:` case that logs the unrecognized action together with the
   user/source context, so unexpected or malicious commands are visible in server logs rather
   than silently dropped (`MESHCENT-008`).

This pattern is what keeps authorization decisions auditable: every action name that reaches a
privileged branch has first passed an explicit length/type check, and every branch that is *not*
matched is logged rather than ignored.

```mermaid
flowchart TD
    Incoming["Incoming WebSocket Message"] --> Parse{"JSON.parse Succeeds?"}
    Parse -->|No| Drop["Return, Drop Message"]
    Parse -->|Yes| Validate{"common.validateString On action?"}
    Validate -->|Invalid| Drop
    Validate -->|Valid| Switch["switch (command.action)"]
    Switch --> Known["Matched Case: Perform Authorized Action"]
    Switch --> Default["default: Log Unknown Action And Source"]
```

### WebSocket Sends Must Be Guarded

Because a client or agent connection can close at any point between a liveness check and a send,
every `ws.send(...)` call in this codebase must be individually wrapped in
`try { ... } catch (ex) { }` (`MESHCENT-002`, duplicated as `MESHCENT-003-2`). An unguarded send
is treated as a defect: it can crash a handler mid-authorization-flow and leave server state
inconsistent for the affected session.

### Multi-Tenant Domain Isolation

`db.js` and `plugins/openframe.js` share a `deriveTenantDomain(config.domains)` helper that
establishes which tenant domain the current pod is serving. Two rules govern this boundary
(`MESHCENT-005-2`, `MESHCENT-007`):

- Any code path in `db.js` or a `plugins/*.js` module that resolves a node/device by ID in a
  multi-tenant deployment **must** call `deriveTenantDomain()` and compare the domain segment of
  the incoming ID against the tenant's own domain before performing the lookup.
- A mismatch **must** return HTTP 404, not 403. Returning 403 would let a caller distinguish
  "this device exists in a different tenant" from "this device does not exist", which is an
  information-disclosure oracle across tenant boundaries.
- The domain-derivation logic must go through the shared `deriveTenantDomain()` helper — it must
  not be reimplemented inline in a new module.

> Any endpoint you add that accepts a node or device ID from a request must follow this pattern
> before it touches the database.

## Data Encryption And Secure Storage

### Server-Side Certificate And Credential Handling

- **`certoperations.js`** and **`authenticode.js`** use `node-forge` (declared in
  `package.json`) for X.509 certificate generation, parsing, and Authenticode signature
  verification of binaries served to agents.
- **`letsencrypt.js`** drives `acme-client` to obtain and renew TLS certificates automatically.
  It persists certificate and key material under `obj.certPath`
  (`path.join(obj.parent.datapath, 'letsencrypt-certs')`), separating staging and production
  artifacts (`staging.crt`/`staging.key` vs. `production.crt`/`production.key`). It validates
  configuration before requesting a certificate — missing `cert` common name, missing Let's
  Encrypt email, a redirection web server not listening on port 80, or an invalid
  `rsakeysize` (must be 2048, 3072, or 4096) all abort the request with a logged warning via
  `parent.addServerWarning`.
- **`pkcs7-modified.js`** supports PKCS#7/CMS structures used by the Authenticode signing path.
- **`cbor`** (CBOR encoding, in `package.json`) backs WebAuthn attestation/assertion data
  structures consumed by `webauthn.js`.

### Browser-Side Cryptography (Embedded noVNC Client)

The embedded noVNC remote-desktop client under `public/novnc/core/crypto/` is a browser-side
protocol-compatibility layer, not a general-purpose crypto library — see
[Novnc Crypto](../../reference/architecture/novnc-crypto/novnc-crypto.md),
[AES and Legacy Dispatch](../../reference/architecture/novnc-crypto/novnc-crypto/aes-and-legacy/aes-and-legacy.md),
[DES](../../reference/architecture/novnc-crypto/novnc-crypto/des/des.md), and
[Key Exchange and RSA](../../reference/architecture/novnc-crypto/novnc-crypto/key-exchange/key-exchange.md)
for full detail. Key points for anyone touching this code:

- `LegacyCrypto` (`public/novnc/core/crypto/crypto.js`) is a single Web-Crypto-like dispatcher
  that routes `encrypt`/`decrypt`/`importKey`/`generateKey`/`exportKey`/`deriveBits` calls to one
  of: `AESECBCipher`, `AESEAXCipher`, `DESECBCipher`, `DESCBCCipher`, `RSACipher`, `DHCipher`, or
  an `MD5` digest function (`public/novnc/core/crypto/aes.js`, `des.js`, `rsa.js`, `dh.js`,
  `md5.js`). It throws if the requested algorithm name does not match the key's own
  `algorithm.name`, if the key format isn't `"raw"`, or if the key does not implement the
  requested operation — callers must not bypass this check.
- `AESEAXCipher` provides the only authenticated encryption in the set (AES-CTR confidentiality
  plus CMAC-based EAX authentication). It returns `null` on tag mismatch instead of throwing;
  callers must treat a `null` result as a rejected, unauthenticated message and must not
  substitute a default or continue processing.
- `DES`, `DESECBCipher`, `DESCBCCipher`, and `AESECBCipher` exist purely for compatibility with
  legacy VNC authentication peers. They carry no integrity protection (no authentication tag, no
  nonce in the ECB case) and must never be used as the basis for a new security boundary — see
  the "Security and Maintenance Notes" in [DES](../../reference/architecture/novnc-crypto/novnc-crypto/des/des.md).
- `RSAAESAuthenticationState` (`public/novnc/core/ra2.js`, documented in
  [Crypto And Auth](../../reference/architecture/novnc-core/crypto-and-auth/crypto-and-auth.md))
  implements the RA2 handshake: it bounds accepted server RSA keys to 1024–8192 bits, requires an
  explicit `approveServer()` call before any secret is sent (server-key trust is never implicit),
  derives independent client-to-server and server-to-client AES-EAX keys from SHA-1-truncated
  random values, and authenticates the full key transcript byte-for-byte before credentials are
  ever sent. Treat `approveServer()` as a user- or policy-controlled trust boundary when
  integrating or modifying this flow, not a formality to call eagerly.

```mermaid
sequenceDiagram
    participant Server
    participant State as "RA2 Authentication State"
    participant UI as "Verification / Credential UI"
    Server->>State: Send RSA server key
    State->>UI: Emit serververification event
    UI->>State: approveServer()
    State->>Server: Encrypted client random (RSA)
    Server->>State: Encrypted server random (RSA)
    State->>State: Derive directional AES-EAX session keys
    State->>Server: Authenticated key-transcript hash
    Server->>State: Authenticated key-transcript hash
    State->>UI: Emit credentialsrequired (if needed)
    UI->>State: Supply username / password
    State->>Server: AES-EAX-encrypted credentials
```

### Markdown Rendering Is Not A Sanitization Boundary

`public/scripts/marked.js` (Marked v14.1.3, documented in
[Marked Scripts](../../reference/architecture/marked-scripts/marked-scripts.md)) is bundled for
client-side Markdown rendering. Its default renderer deliberately preserves raw HTML tokens and
emits HTML from Markdown constructs; it only HTML-escapes plain text/code content and
URI-encodes link/image destinations through `cleanUrl` (omitting the destination entirely when
encoding fails). **This is not a complete HTML sanitization boundary.** Any surface in this
application that renders untrusted or user-supplied Markdown must apply an explicit HTML
sanitization step after `marked` produces HTML, or override the relevant renderer methods —
`public/scripts/purify.js` (DOMPurify, listed among the bundled browser scripts) is the
appropriate sanitizer to pair with Markdown output in this codebase.

## Input Validation And Sanitization

### Path Traversal

Any filesystem path that is derived from user input — query parameters, WebSocket command
arguments, uploaded filenames — must be explicitly checked for `'..'` (via `indexOf('..')`)
**before** it is passed to `path.join()` or any `fs` call, and the request must be rejected if the
check fails (`MESHCENT-003`, duplicated as `MESHCENT-004-2`). This check is defense-in-depth on
top of `path.join()`'s own normalization — it is required even where `path.join` is also used.
This rule applies repository-wide to `*.js`, `amt/*.js`, and `plugins/*.js`, so it covers file
upload/download handling in `webserver.js`, agent file-transfer commands in `meshdevicefile.js`,
and plugin-driven file access in `pluginHandler.js` and `plugins/*.js`.

### Action-Field Validation

As described above, every WebSocket command handler validates `command.action` with
`common.validateString(command.action, minLen, maxLen)` before it reaches a `switch`
(`MESHCENT-010`). `common.js` is the shared validation helper module referenced by this rule —
new input fields accepted from a WebSocket command (not just `action`) should be validated the
same way before use, following the existing calls in `meshuser.js` and `webserver.js` as the
pattern to copy.

### Archive And Upload Handling

`archiver`, `multiparty`, and `yauzl` (in `package.json`) handle outbound archive creation,
multipart form uploads, and inbound ZIP extraction respectively. Any code that extracts
attacker-controlled archive entries (via `yauzl`) onto disk must apply the same `'..'` path check
described above to each entry's path before writing it — zip-slip is a path-traversal variant and
falls under the same rule.

## Common Security Vulnerabilities And Mitigations

| Risk | Where It Applies | Mitigation In This Codebase |
|---|---|---|
| Cross-tenant information disclosure (403 vs. 404 oracle) | `db.js`, `plugins/*.js` node/device lookups | `deriveTenantDomain()` check before lookup; mismatch returns 404, never 403 (`MESHCENT-005-2`, `MESHCENT-007`) |
| Path traversal / zip-slip | Any file path built from user input, across `*.js`, `amt/*.js`, `plugins/*.js` | Explicit `'..'` check before `path.join()`/`fs` calls (`MESHCENT-003`, `MESHCENT-004-2`) |
| Unhandled exception on a closed socket | Every `ws.send()` call | Mandatory `try/catch` around each send (`MESHCENT-002`, `MESHCENT-003-2`) |
| Malformed or malicious WebSocket command | All `message` handlers | `JSON.parse` in `try/catch`, `common.validateString` on `action`, `switch`-only dispatch with logged `default` (`MESHCENT-002-2`, `MESHCENT-008`, `MESHCENT-010`) |
| Unauthenticated/tampered ciphertext in the noVNC client | `public/novnc/core/crypto/*.js` | `AESEAXCipher` returns `null` on tag mismatch; RA2 verifies the full key transcript before credentials are sent |
| Legacy weak ciphers misused in new code | `DES`, `AES-ECB` wrappers | Explicitly documented as compatibility-only; must not back new security boundaries |
| XSS via rendered Markdown | Any consumer of `public/scripts/marked.js` output | Must sanitize rendered HTML (for example with the bundled `public/scripts/purify.js`) before insertion into the DOM |
| Malformed PE/Authenticode input | `authenticode.js` | Header parsing validates file size, PE/DOS signature, and `sizeOfHeaders` bounds before proceeding |

When adding a new feature, check this table first: most classes of bug that matter in this
repository are already covered by an active, enforced rule rather than left to reviewer judgment.

## Security Testing And Code Review Guidelines

MeshCentral's automated review enforces the rules referenced throughout this document
(`MESHCENT-001` through `MESHCENT-010`) against `*.js`, `amt/*.js`, and `plugins/*.js` files. Before
opening a change that touches authentication, session handling, device/tenant lookups, or
WebSocket command handling, re-read the specific rule bodies above — they describe required
structure (factory-function modules, `switch`-based dispatch, guarded `ws.send`), not just
general advice.

Practical checklist for a change to a privileged code path:

- Does every new or modified WebSocket handler parse JSON defensively, validate `action` with
  `common.validateString`, dispatch via `switch`, and log unknown actions in its `default` case?
- Does every `ws.send()` you add sit inside its own `try/catch`?
- Does every new file path built from request data get checked for `'..'` before any filesystem
  call?
- Does every new node/device lookup in `db.js` or a `plugins/*.js` module call
  `deriveTenantDomain()` and return 404 (never 403) on a tenant mismatch?
- Is the new server-side module structured as a `Create*` factory function returning `obj`,
  consistent with `letsencrypt.js`, `webserver.js`, `meshuser.js`, `db.js`, `pass.js`, and
  `webauthn.js`?
- Does the file begin with the expected `/*jshint node: true */`-style directives and
  `"use strict";`, with `esversion` set to 6 or higher?

For the general test layout and how to run the test suite, see
[Testing](../testing/README.md). For contribution workflow and review expectations beyond
security, see [Contributing Guidelines](../contributing/guidelines.md).

## Environment Variables And Secrets Management

MeshCentral is configured primarily through its own JSON configuration (referenced throughout
`letsencrypt.js` as `obj.parent.config`, e.g. `config.settings`, `config.domains`,
`config.letsencrypt`) rather than through a documented set of environment variables in the
material available to this document. Treat configuration values the same way the code already
does:

- **TLS/ACME secrets**: `config.letsencrypt.email`, `config.letsencrypt.rsakeysize`, and — when
  using ZeroSSL or a custom ACME server — `zerossl.kid`/`zerossl.hmackey` or
  `custom.kid`/`custom.hmackey`/`custom.server` are credential-adjacent values read from
  configuration and must not be logged. `letsencrypt.js` itself never logs these values; keep
  that property if you touch this file.
- **Generated key material**: Let's Encrypt certificates and private keys are written to
  `obj.certPath` (under the server's `datapath`) as PEM files (`production.key`/`production.crt`
  or `staging.key`/`staging.crt`). Do not introduce a code path that copies this material
  elsewhere or exposes it through an API response.
- **Do not invent credentials or defaults.** No default administrator username, password, or API
  key is present in the material reviewed for this document. If you need a credential to exercise
  a code path locally, configure it through your own environment configuration — do not hardcode
  a sample value into source, a test, or documentation.
- **Dependency-surfaced secret handling**: `otplib` (TOTP secrets) and `webauthn.js` /
  `cbor` (WebAuthn credential/attestation data) are the two second-factor credential types the
  server persists; both should be treated as sensitive at rest and in logs, consistent with how
  password material is already handled by `pass.js`.

For first-time server configuration, see
[Install and Configure a MeshCentral Server](../../getting-started/how-to/install-and-configure-a-meshcentral-server.md),
[Deploy MeshCentral Using Docker](../../getting-started/how-to/deploy-meshcentral-using-docker.md),
and [Deploy MeshCentral Using the Helm Chart](../../getting-started/how-to/deploy-meshcentral-using-the-helm-chart.md),
which cover where server configuration and secrets are supplied at deployment time.
