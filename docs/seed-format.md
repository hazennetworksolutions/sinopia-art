# Seed format

How core turns two secrets and the mints into every token's seed, byte for byte, so anyone can write an independent
verifier. The definitions live in [`realms/p/safe/v2/hash.gno`](../realms/p/safe/v2/hash.gno); the site's
**Recompute from chain** runs the same steps in the browser.

## Encoding

- Every value is the lowercase hex of a SHA-256 digest: `H(s) = hex(sha256(utf8(s)))`, 64 characters.
- Inputs are joined with `|` as plain text. Numbers are base-10 without padding; addresses are bech32 (`g1…`).
- Every formula starts with the domain `art`, then its purpose and version, so a value from one formula is useless in
  any other.
- Secrets are 32–256 bytes of plain text (`MinSecretLen`, `MaxSecretLen`); the platform's own secrets are 64 hex
  characters.

## Formulas

| Step | Formula | When |
|---|---|---|
| Commitment | `H("art|commit|v2|" + chainID + "|" + cid + "|" + role + "|" + secret)`, role `creator` or `beacon` | creator at Launch, beacon before any token exists |
| Initial entropy | `acc0 = H("art|acc|v2|" + chainID + "|" + cid)` | at Launch |
| Mint entropy | `acc = H(acc + "|" + to + "|" + height + "|" + first + "-" + last)` | once per mint or reserve call, in order |
| Salt | `H("art|salt|v2|" + cid + "|" + creatorSecret + "|" + beaconSecret + "|" + acc)` (a secret that was never revealed is `""`) | at Final |
| Token seed | `H("art|seed|v1|" + cid + "|" + tid + "|" + salt)` | any time after Final |
| Open collection salt | `H("art|open|v1|" + chainID + "|" + cid)` | open (no-reveal) collections, from Launch |
| Allowlist leaf | `H("art|al|v1|" + cid + "|" + address)` | Merkle allowlists (sorted-pair SHA-256 proof) |

The engine then renders the token from its seed: `core.TokenURI(cid, tid)` returns that render, and every input is
public, so the image can be recomputed too.

## Worked example: Ebru · Study #1 (`onyx-1`, collection 11, token 1)

All values are read from the chain: `core.Provenance("11")` and `core.TokenState("11", "1"…"10")`.

| | Value |
|---|---|
| creator secret | `4c45fa5710959a5fea426eb052a16ca5a94227a00ae55a69ab8b3dc46d9a8b73` |
| creator commitment = `H("art|commit|v2|onyx-1|11|creator|" + secret)` | `76101fe868364be7ab1c3fe59a2b5b15f97b501055355ab256f8c060d89b84a9` |
| beacon secret | `1c1c341f4ecf2256d5d5248b2fce15901bd972c52eb4e04cbf6f3b2c8af74ad7` |
| beacon commitment = `H("art|commit|v2|onyx-1|11|beacon|" + secret)` | `5e21fd4945f923a5f72c857e978c73f599bd6360fb1905a239b1451e2630108e` |
| `acc0 = H("art|acc|v2|onyx-1|11")` | `14636d7148f6db9893a6f8b61fe06c5da6cfd3c1f908fd99b8733743a031e6d3` |
| one mint call: tokens 1–10 to `g19dzk54hhsdc3gllpksuj6gu4a3e6fl8cr6rn4w` at height 1451550 → `acc` | `b2caf69a04896981800b98fd8dac674b33d4c404742724e68793757440ba424c` (= Provenance `entropy`) |
| salt | `4e24fdeae947b4f23b109204098670b32403953f0bd4930ef70b2031d16c1472` (= Provenance `salt`) |
| seed of token 1 = `H("art|seed|v1|11|1|" + salt)` | `3748b0ffcd2b5e0e1928e6475a5681b2dcf729def056f133feb559c6c0c63c27` |

Checked with a short script against the chain on 10 Dec 2026: both commitments, the entropy, the salt and the seed
match.

```python
import hashlib
H = lambda s: hashlib.sha256(s.encode()).hexdigest()
cs = "4c45fa5710959a5fea426eb052a16ca5a94227a00ae55a69ab8b3dc46d9a8b73"
sb = "1c1c341f4ecf2256d5d5248b2fce15901bd972c52eb4e04cbf6f3b2c8af74ad7"
acc = H("art|acc|v2|onyx-1|11")
acc = H(acc + "|g19dzk54hhsdc3gllpksuj6gu4a3e6fl8cr6rn4w|1451550|1-10")
salt = H("art|salt|v2|11|" + cs + "|" + sb + "|" + acc)
print(H("art|seed|v1|11|1|" + salt))  # 3748b0ff…c0c63c27
```
