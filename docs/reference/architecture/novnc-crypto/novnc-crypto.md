# Novnc Crypto

Novnc Crypto provides the cryptographic compatibility layer used by the embedded noVNC client in MeshCentral. It adapts algorithms that are unavailable or unsuitable through the browser Web Crypto API, while preserving the asynchronous key and operation shape expected by the noVNC protocol stack.

The module contains symmetric encryption, authenticated encryption, legacy DES support, Diffie–Hellman key agreement, RSA PKCS#1 v1.5 encryption, and a single dispatch interface named `LegacyCrypto`.

## Purpose and Scope

Novnc Crypto is a browser-side protocol interoperability layer rather than a general-purpose cryptographic library. Its implementations are shaped by the algorithms and byte-level behavior required by the noVNC connection and authentication flows.

The module is responsible for:

- Providing AES-ECB and AES-EAX implementations on top of browser primitives.
- Providing DES-ECB and DES-CBC implementations through a bundled DES implementation.
- Generating Diffie–Hellman key pairs and deriving shared bytes.
- Importing, generating, encrypting with, decrypting with, and exporting selected RSA key material.
- Routing Web Crypto-like operations by algorithm name through `LegacyCrypto`.
- Returning `null` for several invalid block-size, message-size, or authentication cases instead of throwing.

It does not define the surrounding RFB transport, display, decoder, or user-interface behavior. Those consumers select algorithms and pass byte arrays into this module.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["noVNC protocol consumer"] --> Legacy["LegacyCrypto dispatcher"]
    Legacy --> AES["AES implementations"]
    Legacy --> DES["DES implementations"]
    Legacy --> DH["Diffie-Hellman implementation"]
    Legacy --> RSA["RSA implementation"]
    AES --> WebCrypto["Browser Web Crypto API"]
    DH --> BigInt["Big-integer helpers"]
    RSA --> BigInt
    DES --> Tables["DES key schedule and S-box tables"]
```

`LegacyCrypto` is the public coordination point. It maps algorithm names to implementation classes and validates that a key's reported algorithm matches the requested operation. AES delegates primitive operations to `window.crypto.subtle`; DES performs block operations locally; DH and RSA use modular exponentiation helpers and browser randomness.

## Sub-Module Documentation

The implementation is divided into three documented areas:

- [AES and Legacy Dispatch](novnc-crypto/aes-and-legacy/aes-and-legacy.md) explains AES-ECB, AES-EAX, and the `LegacyCrypto` routing contract.
- [DES](novnc-crypto/des/des.md) explains the bundled DES engine and its ECB and CBC wrappers.
- [Key Exchange and RSA](novnc-crypto/key-exchange/key-exchange.md) explains Diffie–Hellman and RSA key lifecycle operations.

Use the AES and Legacy Dispatch document when tracing algorithm selection, the DES document when investigating VNC-compatible block processing, and the Key Exchange and RSA document when following session setup or public-key operations.

## Algorithm Selection Flow

```mermaid
flowchart LR
    Request["Operation request"] --> Name["Algorithm name"]
    Name -->|"AES-ECB or AES-EAX"| AES["AES cipher"]
    Name -->|"DES-ECB or DES-CBC"| DES["DES cipher"]
    Name -->|"DH"| DH["DH key object"]
    Name -->|"RSA-PKCS1-v1_5"| RSA["RSA key object"]
    Name -->|"MD5"| MD5["MD5 implementation"]
    AES --> Result["Promise or byte result"]
    DES --> Result
    DH --> Result
    RSA --> Result
    MD5 --> Result
```

The `MD5` entry is registered by `LegacyCrypto`, but its implementation is outside the provided Novnc Crypto component set. The dispatcher therefore documents the integration point without duplicating that implementation.

## Data and Error Contracts

All implementations operate on `ArrayBuffer`-compatible data or typed-array views, depending on the operation. The wrappers commonly normalize input with `Uint8Array` before processing.

Important behaviors include:

- `LegacyCrypto` throws when an algorithm name is unsupported, a key algorithm does not match the requested algorithm, a key format is unsupported, or a required key operation is absent.
- AES-ECB and DES-ECB return `null` when input is not an exact multiple of their block size or when the key has not been initialized.
- RSA encryption returns `null` when the message exceeds the PKCS#1 v1.5 maximum for the modulus; RSA decryption returns `null` for malformed ciphertext or padding.
- AES-EAX returns `null` when authentication fails.
- DH derives a byte sequence based on the requested bit length and the configured modulus.

Callers should distinguish dispatcher errors from cryptographic-operation failure values. A `null` result is not equivalent to an empty plaintext.

## Security and Compatibility Notes

DES and ECB mode are retained for compatibility with legacy protocols and should not be selected for new application designs. AES-EAX supplies authenticated encryption, but its nonce and additional-data inputs must be managed by the caller according to the protocol contract.

The RSA implementation performs PKCS#1 v1.5-style encryption padding manually, while key generation obtains RSA material through Web Crypto using RSA-OAEP before converting the generated JWK parameters into the internal representation. This is an interoperability detail of the implementation and should not be interpreted as a general recommendation for new RSA designs.

Private key export is controlled by the extractability flag for RSA. Diffie–Hellman public keys expose their byte representation through `exportKey`, while the private key remains in the `DHCipher` instance.

## Component Inventory

| Component | Responsibility |
| --- | --- |
| `AESEAXCipher` | AES-CTR encryption or decryption with CMAC-based EAX authentication. |
| `AESECBCipher` | AES block processing implemented with repeated zero-IV AES-CBC calls. |
| `LegacyCrypto` | Web Crypto-like dispatcher for legacy and unsupported algorithms. |
| `DES` | DES key schedule and eight-byte block encryption. |
| `DESECBCipher` | DES-ECB block wrapper. |
| `DESCBCCipher` | DES-CBC wrapper using the supplied initialization vector. |
| `DHCipher` | Diffie–Hellman private/public key generation and shared-secret derivation. |
| `DHPublicKey` | Exportable DH public-key wrapper. |
| `RSACipher` | RSA key generation/import, PKCS#1 v1.5 encryption/decryption, and optional export. |

## Runtime Dependencies

The implementation relies on browser facilities and local noVNC helpers:

- `window.crypto.subtle` for AES primitives and RSA key generation/export.
- `window.crypto.getRandomValues` for DH private values, RSA padding, and RSA generation support.
- Big-integer conversion and modular-exponentiation helpers for DH and RSA.
- Base64 decoding for RSA JWK parameter conversion.

No upstream artifact dependency was recorded for the MeshCentral repository. The published service artifact is npm package `meshcentral` version `1.1.57`.
