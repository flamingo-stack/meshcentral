# Crypto And Auth

The Crypto And Auth module provides the cryptographic primitives and authentication state machine used by the noVNC client embedded in MeshCentral. It covers two complementary paths:

- `DES` implements the legacy eight-byte block operation used by older VNC authentication flows.
- `RA2Cipher` and `RSAAESAuthenticationState` implement the RSA-assisted RA2 authentication exchange, including server-key verification, ephemeral key exchange, authenticated session encryption, credential collection, and protocol validation.

The module is located under `public/novnc/core` and communicates with the surrounding noVNC stack through a socket object, credential callback, and authentication events. The RFB and Websock components in the parent noVNC Core area provide the protocol/session context and byte queues consumed by the authentication state machine; this document focuses on the cryptographic boundary itself.

## Architecture Overview

The module has a legacy primitive and a modern negotiated-authentication path. The legacy primitive is self-contained. The RA2 path delegates low-level cryptographic operations to the imported `legacyCrypto` adapter and delegates byte transport to the socket supplied by the caller.

```mermaid
flowchart LR
    RFB["RFB Authentication Flow"] --> Auth["RSAAESAuthenticationState"]
    Auth --> Socket["Websock-Compatible Socket"]
    Auth --> Crypto["legacyCrypto Adapter"]
    Crypto --> RSA["RSA-PKCS1-v1_5"]
    Crypto --> AES["AES-EAX"]
    Auth --> Events["Authentication Events"]
    Events --> UI["Credential And Server-Key UI"]
    Legacy["Legacy VNC Authentication"] --> DES["DES"]
    DES --> LegacyResult["Encrypted Challenge"]
```

### Component Responsibilities

| Component | Source | Responsibility |
| --- | --- | --- |
| `DES` | `public/novnc/core/des.js` | Builds a DES key schedule from a password and encrypts 8-byte or 16-byte input. |
| `RA2Cipher` | `public/novnc/core/ra2.js` | Wraps AES-EAX with a monotonically increasing 128-bit counter and two-byte length-associated data. |
| `RSAAESAuthenticationState` | `public/novnc/core/ra2.js` | Drives the asynchronous RA2 negotiation, validates protocol values, exchanges keys and hashes, and submits credentials. |

## DES Legacy Primitive

`DES` is an older VNC-compatible encryption primitive. Its constructor accepts a password-like byte array and derives the sixteen-round DES subkeys immediately. The implementation contains the DES permutation, rotation, S-box, and key-cooking tables locally, so it does not depend on the RA2 adapter.

### Key Schedule

The constructor performs the following work:

1. Applies the DES PC-1 selection to the supplied password bytes.
2. Rotates the two 28-bit key halves according to the sixteen-round rotation schedule.
3. Applies PC-2 to produce the round material.
4. Repackages the round values into the format consumed by `enc8`.

The implementation intentionally omits DES odd-parity handling, matching the historical VNC implementation from which it was ported. Callers should therefore provide the password bytes in the format expected by the corresponding VNC authentication protocol.

### Encryption API

- `new DES(password)` creates a cipher and prepares its round keys.
- `enc8(text)` encrypts exactly eight bytes and returns a new byte array.
- `encrypt(t)` encrypts sixteen bytes as two independent eight-byte blocks by calling `enc8` twice.

The block operation performs the initial bit permutations, sixteen Feistel rounds using the precomputed S-box tables, the final inverse permutation, and conversion back to bytes. There is no padding, chaining mode, nonce, or authentication tag in this class. The caller is responsible for supplying the protocol-sized input and for interpreting the result.

```mermaid
flowchart TD
    Password["Password Bytes"] --> Schedule["DES Key Schedule"]
    Schedule --> RoundKeys["Sixteen Round Keys"]
    Input["Eight- or Sixteen-Byte Input"] --> Blocks["Eight-Byte Blocks"]
    RoundKeys --> Blocks
    Blocks --> Feistel["Initial Permutation And Feistel Rounds"]
    Feistel --> Output["Encrypted Bytes"]
```

## RA2Cipher

`RA2Cipher` is a small stateful framing and encryption helper used after RSA establishes the RA2 session keys. It is not responsible for RSA negotiation or credentials. Each instance owns:

- `_cipher`, populated by `setKey` through `legacyCrypto.importKey`.
- `_counter`, a sixteen-byte counter initialized to zero and incremented after every successful encryption or decryption operation.

### Framing

For a plaintext message of length `N`, `makeMessage` constructs two-byte big-endian associated data containing `N`, encrypts the message with AES-EAX, and returns:

```text
length-high length-low ciphertext-and-authentication-tag
```

The returned byte array is `N + 18` bytes long because AES-EAX contributes a sixteen-byte authentication tag in addition to the two-byte length field. The length bytes are transmitted as framing and are also authenticated as `additionalData`.

`receiveMessage(length, encrypted)` reconstructs the same associated data from the expected plaintext length, decrypts the ciphertext and tag, advances the counter, and returns the plaintext. A failed authentication is represented by the crypto adapter's failed-decryption result and is handled by the RA2 state machine.

### Counter Synchronization

The sender and receiver each maintain their own `RA2Cipher` instance. The counter starts at zero and is incremented as a little-endian byte counter: the first byte is incremented, and an overflow carries into the next byte. The two endpoints must process messages in the same order. A counter mismatch causes AES-EAX verification to fail rather than silently accepting altered or reordered data.

## RSAAESAuthenticationState

`RSAAESAuthenticationState` coordinates the complete RA2 negotiation. It extends the local `EventTargetMixin`, allowing the transport/session layer or user interface to observe two events:

- `serververification`: emitted with `{ type: "RSA", publickey }` after the server's public key has been parsed and before it is trusted.
- `credentialsrequired`: emitted with `detail.types` set to either `['username', 'password']` for subtype 1 or `['password']` for subtype 2.

The constructor receives `sock`, a socket with receive and send queue methods, and `getCredentials`, a callback returning the currently available credentials. It does not store credentials itself beyond reading them at the point required by the protocol.

### Negotiation Sequence

```mermaid
sequenceDiagram
    participant Server
    participant State as "RA2 Authentication State"
    participant Socket as "Socket Queues"
    participant UI as "Verification And Credential UI"
    participant Crypto as "Crypto Adapter"

    Server->>Socket: Send RSA key length, modulus, and exponent
    State->>Socket: Read and validate server key
    State->>UI: Emit serververification
    UI->>State: approveServer
    State->>Crypto: Generate 2048-bit client RSA key
    State->>Socket: Send client public key
    State->>Crypto: Encrypt client random with server key
    State->>Socket: Send encrypted client random
    Server->>Socket: Send encrypted server random
    State->>Crypto: Decrypt server random with client key
    State->>Crypto: Derive directional SHA-1 session keys
    State->>Socket: Send authenticated client hash
    Server->>Socket: Send authenticated server hash
    State->>Socket: Read authenticated subtype
    State->>UI: Emit credentialsrequired when needed
    UI->>State: Provide credentials through callback
    State->>Socket: Send authenticated credentials
```

### Step 1: Server Key Reception And Approval

The state machine waits for four bytes containing the server RSA modulus length in bits. It rejects keys shorter than 1024 bits or longer than 8192 bits. It then reads the modulus and exponent, imports them as an `RSA-PKCS1-v1_5` encryption key, and builds the serialized public-key representation used later in hash computation.

Before sending secrets, it emits `serververification`. The negotiation pauses until the caller invokes `approveServer()`. This explicit approval makes server-key acceptance a user- or policy-controlled boundary rather than an implicit trust decision.

### Step 2: Client Key Generation

After approval, the client creates a 2048-bit RSA key pair with public exponent 65537. Only the private key is retained by the crypto adapter for the duration of the exchange. The public modulus and exponent are serialized with a four-byte key-length prefix and sent through the socket.

### Step 3: Random Exchange

The client generates sixteen random bytes using `window.crypto.getRandomValues`. It encrypts those bytes with the server's RSA public key and sends a two-byte encrypted-length prefix followed by the ciphertext.

The server responds with a ciphertext encrypted to the client's public key. The state machine requires the advertised length to equal the client's RSA ciphertext size and requires the decrypted value to contain exactly sixteen bytes. Unexpected lengths or failed decryption terminate negotiation with an error.

### Step 4: Directional Session Keys

The two random values are combined in opposite orders:

- Client direction: `serverRandom` followed by `clientRandom`.
- Server direction: `clientRandom` followed by `serverRandom`.

Each 32-byte value is hashed with SHA-1 and truncated to sixteen bytes. The resulting values initialize separate `RA2Cipher` instances. This produces independent client-to-server and server-to-client AES-EAX keys.

```mermaid
flowchart TD
    ClientRandom["Client Random, 16 Bytes"] --> ClientConcat["Server Random + Client Random"]
    ServerRandom["Server Random, 16 Bytes"] --> ClientConcat
    ClientConcat --> ClientHash["SHA-1, Truncate To 16 Bytes"]
    ClientHash --> ClientCipher["Client RA2Cipher"]
    ClientRandom --> ServerConcat["Client Random + Server Random"]
    ServerRandom --> ServerConcat
    ServerConcat --> ServerHash["SHA-1, Truncate To 16 Bytes"]
    ServerHash --> ServerCipher["Server RA2Cipher"]
```

### Step 5: Mutual Key-Transcript Authentication

The client and server hash their public-key transcript with SHA-1. The client transcript places the client public key before the server public key; the server transcript uses the reverse order. The client sends its transcript hash through the client-direction cipher, then receives and verifies the server transcript hash through the server-direction cipher.

The implementation checks the message length, AEAD authentication result, and every hash byte. Any mismatch raises an error, preventing the protocol from proceeding with an unverified key exchange.

### Step 6: Authentication Subtype And Credentials

The server sends an authenticated one-byte subtype. Only two values are accepted:

- Subtype 1 requests both username and password.
- Subtype 2 requests only a password and uses an empty username.

If the required values are not available, the state machine emits `credentialsrequired` and waits for the supplied callback to begin returning them. Username and password strings are UTF-8 encoded and each is truncated to 255 bytes. The final credential payload stores a one-byte username length, username bytes, a one-byte password length, and password bytes. It is encrypted and authenticated with the client-direction `RA2Cipher` before transmission.

## Asynchronous Coordination And Lifecycle

The authentication state machine is intentionally event-driven because socket data and user decisions arrive at different times.

- `_waitSockAsync(len)` waits until at least `len` bytes are available in the receive queue. It uses the socket's `rQwait` mechanism and rechecks through `checkInternalEvents()`.
- `_waitCredentialsAsync(subtype)` resolves immediately when the required credential fields exist, otherwise waits for a later internal-event check.
- `_waitApproveKeyAsync()` pauses until `approveServer()` resolves its pending promise.
- `checkInternalEvents()` services pending socket and credential checks and should be called by the surrounding protocol loop when new data or credentials become available.
- `disconnect()` rejects pending waits with a normal-disconnect error and clears their rejection hooks.
- `hasStarted` exposes the negotiation-start flag. `negotiateRA2neAuthAsync()` sets it before beginning the exchange.

A caller should treat `negotiateRA2neAuthAsync()` as a single asynchronous operation and handle its rejected promise as authentication failure or disconnection. It should also wire the `serververification` and `credentialsrequired` events before starting negotiation so that neither approval nor credential requests are missed.

## Validation And Failure Conditions

The implementation validates protocol boundaries at each stage rather than relying only on cryptographic failure:

- RSA server keys must be between 1024 and 8192 bits.
- The server's encrypted random length must match the client's RSA key size.
- Both random values must decrypt to exactly sixteen bytes.
- Authenticated hash messages must advertise a twenty-byte plaintext length.
- The server hash must authenticate and match the expected transcript hash byte-for-byte.
- The subtype message must advertise a one-byte plaintext length and contain subtype 1 or 2.
- AES-EAX decryption failures stop the exchange.
- Pending waits are rejected when `disconnect()` is called.

These checks protect the state machine from malformed framing, truncated input, unsupported authentication modes, and cryptographically invalid messages. They do not replace transport security policy or user verification: the server key still requires an explicit `approveServer()` decision.

## Integration Boundaries

The module expects the following surrounding contracts:

| Boundary | Required behavior |
| --- | --- |
| Socket | Supplies `rQwait`, `rQpeekBytes`, `rQshift32`, `rQshift16`, `rQshiftBytes`, `sQpushBytes`, and `flush`. |
| Credential provider | Returns an object with optional `username` and `password` properties and reflects newly entered values when checked again. |
| Event consumer | Handles server-key approval and credential prompts, then calls `approveServer()` or updates the credential provider. |
| Crypto adapter | Supports raw RSA import/export, RSA key generation, RSA encryption/decryption, AES-EAX import, AES-EAX encryption/decryption, and the required SHA-1 digest operation. |

The module does not define the socket implementation, user-interface prompts, or broader RFB state transitions. Those responsibilities belong to the surrounding noVNC Core components and should remain outside the cryptographic classes.

## Security And Maintenance Notes

- `DES` is retained for protocol compatibility and should not be treated as a modern general-purpose encryption API.
- RA2 uses RSA-PKCS1-v1_5 and SHA-1 because those algorithms are part of the wire protocol implemented here. Replacing them requires coordinated protocol support on the server side.
- The server public key is exposed to the caller before use. Applications should present or compare it according to their trust policy instead of approving every key automatically.
- Credentials are encoded and transmitted only after the authenticated RA2 setup completes, but callers should still avoid logging the credential payload or decrypted session material.
- The AES-EAX counter is stateful. A cipher instance must not be reused for an unrelated session, and messages must be processed in order.
- The code uses browser cryptography through `window.crypto` and the local `legacyCrypto` compatibility layer. Runtime environments embedding this module must provide both interfaces expected by `ra2.js`.

## Source Files

- `public/novnc/core/des.js` contains `DES` and its DES tables and block implementation.
- `public/novnc/core/ra2.js` contains `RA2Cipher` and `RSAAESAuthenticationState`, including the negotiation protocol and event lifecycle.
