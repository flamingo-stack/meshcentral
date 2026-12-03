# AES and Legacy Dispatch

The AES and Legacy Dispatch sub-module contains the browser-backed AES adapters and the `LegacyCrypto` singleton that presents them through a Web Crypto-like interface.

## AES-ECB

`AESECBCipher` exposes the algorithm name `AES-ECB`. It imports a raw key as an AES-CBC key because browsers generally do not expose AES-ECB through `SubtleCrypto`. For each 16-byte block, it encrypts with a zero initialization vector and keeps the first 16 bytes of the result. Inputs that are not aligned to 16 bytes, or operations attempted before key import, return `null`.

This construction is a compatibility technique. ECB has no nonce and provides no integrity protection, so callers should use it only where a peer protocol explicitly requires it.

## AES-EAX

`AESEAXCipher` implements authenticated encryption using AES-CTR for confidentiality and AES-CBC-based CMAC calculations for authentication:

1. The raw key is imported separately for AES-CTR and AES-CBC operations.
2. CMAC subkeys are derived from encryption of an all-zero block.
3. The nonce, additional data, and ciphertext receive distinct EAX prefix blocks.
4. The nonce CMAC becomes the CTR counter.
5. The final tag combines the nonce, additional-data, and ciphertext CMAC values.
6. Encryption returns ciphertext followed by a 16-byte tag.
7. Decryption verifies the tag before decrypting and returns `null` on mismatch.

The algorithm object must provide `iv` and `additionalData`. The implementation uses a 128-bit AES-CTR counter length and does not perform caller-level nonce management.

## LegacyCrypto Dispatch

`LegacyCrypto` registers algorithm names to implementations:

| Name | Implementation |
| --- | --- |
| `AES-ECB` | `AESECBCipher` |
| `AES-EAX` | `AESEAXCipher` |
| `DES-ECB` | `DESECBCipher` |
| `DES-CBC` | `DESCBCCipher` |
| `RSA-PKCS1-v1_5` | `RSACipher` |
| `DH` | `DHCipher` |
| `MD5` | Imported MD5 function |

The dispatcher accepts raw key format only. `encrypt`, `decrypt`, and `deriveBits` first compare the requested algorithm name with the key object's `algorithm.name`. It also checks that the key implements the requested operation. `generateKey` and `exportKey` delegate to the selected key class when those operations exist.

## Operation Sequence

```mermaid
sequenceDiagram
    participant Caller
    participant Legacy as "LegacyCrypto"
    participant Cipher as "AES cipher"
    participant Browser as "Web Crypto API"
    Caller->>Legacy: importKey with raw bytes
    Legacy->>Cipher: select implementation by name
    Cipher->>Browser: import AES primitive keys
    Browser-->>Cipher: initialized key objects
    Cipher-->>Caller: cipher object
    Caller->>Legacy: encrypt or decrypt
    Legacy->>Cipher: validate algorithm and operation
    Cipher->>Browser: process blocks or CTR data
    Browser-->>Cipher: cryptographic result
    Cipher-->>Caller: result or authentication failure
```

## Failure Behavior

Unsupported names, non-raw formats, algorithm mismatches, and missing operations throw errors. AES-ECB block misalignment returns `null`. AES-EAX authentication failure returns `null`, allowing callers to reject unauthenticated plaintext without treating it as valid data.
