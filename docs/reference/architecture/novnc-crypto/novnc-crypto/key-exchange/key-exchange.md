# Key Exchange and RSA

The Key Exchange and RSA sub-module contains Diffie–Hellman key agreement and the custom RSA implementation used by the legacy cryptographic interface.

## Diffie–Hellman

`DHCipher.generateKey` accepts `algorithm.g` and `algorithm.p` as byte arrays. It converts them to big integers, creates a random private value with `window.crypto.getRandomValues`, and computes the public value as:

`g` raised to the private value modulo `p`.

The method returns a private `DHCipher` and a `DHPublicKey` wrapper. The public wrapper reports algorithm `DH` and exports its stored public-key bytes. The private object retains the modulus, generator, and private value needed for `deriveBits`.

`deriveBits` accepts the peer public value through `algorithm.public`, computes the modular exponentiation, converts the shared value back to bytes, and returns the requested output length rounded up to whole bytes. The implementation uses local big-integer helpers rather than Web Crypto DH primitives.

## RSA

`RSACipher` reports `RSA-PKCS1-v1_5` and stores modulus, public exponent, and optionally private exponent as byte arrays plus big-integer forms.

### Key Generation

Key generation asks Web Crypto for an RSA-OAEP key pair using the requested modulus length and SHA-256. It then exports the private JWK, decodes the base64url parameters, and stores `n`, `e`, and `d` in the internal representation. The generated object is returned as a private key object.

### Public-Key Import

Import accepts only an encryption key usage and expects an object containing equal-length `n` and `e` arrays. It pads and converts those values for modular exponentiation. This is a public-key-only import path; it cannot import a private RSA key through the shown interface.

### Encryption and Decryption

Encryption applies the RSA PKCS#1 v1.5 encryption block layout, including non-zero random padding bytes, then raises the encoded message to the public exponent modulo the modulus. Messages larger than modulus length minus 11 bytes return `null`.

Decryption requires ciphertext exactly as long as the modulus. It applies the private exponent, checks the `00 02` block prefix, scans for the separator byte, and returns the bytes after the separator. Invalid length or padding returns `null`.

### Export

`exportKey` returns the stored `n`, `e`, and `d` values only when the key was marked extractable. Public-key imports have no private exponent in the shown path, so callers should treat exportability and key completeness separately.

## Key Agreement Flow

```mermaid
sequenceDiagram
    participant Client
    participant DH as "DHCipher"
    participant Peer
    Client->>DH: generateKey with g and p
    DH-->>Client: private key and public key
    Client->>Peer: send public key
    Peer-->>Client: return peer public key
    Client->>DH: deriveBits with peer public key
    DH-->>Client: shared secret bytes
```

## Security Notes

The component code exposes compatibility behavior, not a complete protocol policy. Callers must validate peer public keys, choose appropriate DH parameters, manage nonces and key lifetimes, and decide how derived bytes are converted into session keys. RSA PKCS#1 v1.5 encryption is retained for protocol compatibility and should not be introduced for new designs without a deliberate interoperability and threat-model review.
