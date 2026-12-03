# DES

The DES sub-module contains a local DES implementation and two protocol-shaped wrappers: `DESECBCipher` and `DESCBCCipher`.

## DES Engine

`DES` constructs a 16-round key schedule from the supplied password bytes. It uses fixed permutation, rotation, and S-box tables, then encrypts one eight-byte block at a time with `enc8`.

The implementation is synchronous and local. It does not use `window.crypto.subtle`, which allows it to support a legacy algorithm that is not exposed by the browser API.

## ECB Wrapper

`DESECBCipher` reports `DES-ECB`, initializes a `DES` engine from the raw key, and encrypts each eight-byte block independently. It returns `null` for non-aligned plaintext or an uninitialized cipher.

## CBC Wrapper

`DESCBCCipher` reports `DES-CBC`. It copies the supplied initialization vector, XORs it with each plaintext block, encrypts the result, and uses the encrypted block as the next chaining value. The input must be aligned to eight-byte DES blocks.

The wrapper only implements encryption in the provided component. There is no corresponding `decrypt` method on `DESCBCCipher` or `DESECBCipher`.

## Block Flow

```mermaid
flowchart LR
    Plain["Plaintext blocks"] --> XOR["CBC XOR with chaining value"]
    XOR --> DES["DES enc8"]
    DES --> Output["Ciphertext block"]
    Output --> Next["Next chaining value"]
    Next --> XOR
```

For ECB, the XOR and feedback path is omitted and each block goes directly to `DES enc8`.

## Compatibility and Maintenance

The source includes attribution and licensing notices for the historical VNC-compatible DES implementation. DES and ECB mode are cryptographically obsolete; their presence is justified by interoperability with legacy VNC authentication or protocol peers. New protocol features should prefer modern authenticated encryption and should not build new security boundaries around these wrappers.
