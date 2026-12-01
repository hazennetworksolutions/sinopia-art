#!/usr/bin/env python3
"""Golden vectors for uploaded collections (docs/uploaded-collections.md §7, §12.1).

Independent Python transcription of media/v1 (CID grammar, PermKey, Permute,
slot -> artwork) and of the image header rules. Writes
  docs/test-vectors/upload-v1.json            (read by the frontend: chain/cid.ts, chain/perm.ts)
  realms/p/media/v1/zz_vectors_test.gno       (the same table as Gno literals)
so Gno, TS and this script must agree. Usage: python3 docs/test-vectors/gen-upload-v1.py
"""
import base64
import hashlib
import json
import os
import struct

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
B32 = "abcdefghijklmnopqrstuvwxyz234567"
PERM_DOMAIN = "art|upload|perm|v1|"


def sha(s):
    if isinstance(s, str):
        s = s.encode()
    return hashlib.sha256(s).hexdigest()


def b32enc(bz):
    out, buf, bits = "", 0, 0
    for b in bz:
        buf = (buf << 8) | b
        bits += 8
        while bits >= 5:
            out += B32[(buf >> (bits - 5)) & 31]
            bits -= 5
        buf &= (1 << bits) - 1
    if bits:
        out += B32[(buf << (5 - bits)) & 31]
    return out


def cid_from(codec, digest_hex):
    return "b" + b32enc(bytes([1, codec, 0x12, 0x20]) + bytes.fromhex(digest_hex))


def perm_key(cid, salt):
    return sha(PERM_DOMAIN + cid + "|" + salt)


def permute(key, n, x):
    assert 0 <= x < n
    if n == 1:
        return 0
    b = max(2, (n - 1).bit_length())
    if b % 2:
        b += 1
    h = b // 2
    mask = (1 << h) - 1
    v = x
    for _ in range(1 << b):
        l, r = v >> h, v & mask
        for rnd in range(4):
            f = int(sha(f"{key}|{rnd}|{r}")[:16], 16) & mask
            l, r = r, l ^ f
        v = (l << h) | r
        if v < n:
            return v
    raise RuntimeError("walk")


def slot_artwork(slot_ends, slot):
    lo, hi = 0, len(slot_ends) - 1
    while lo < hi:
        mid = (lo + hi) // 2
        if slot_ends[mid] > slot:
            hi = mid
        else:
            lo = mid + 1
    start = 0 if lo == 0 else slot_ends[lo - 1]
    return lo, slot - start + 1


def slot_of(key, artworks, slots, tid):
    return tid - 1 if artworks == 1 else permute(key, slots, tid - 1)


# --- CIDs -------------------------------------------------------------------
digests = [sha(""), sha("hello"), sha("sinopia"), "00" * 32, "ff" * 32]
cid_valid = []
for d in digests:
    for codec in (0x55, 0x70):
        cid_valid.append({"cid": cid_from(codec, d), "codec": codec, "digest": d})

good = cid_from(0x55, sha("hello"))
last = good[-1]
# flip the two unused low bits of the last base32 character (non-canonical spelling)
bad_pad = good[:-1] + B32[B32.index(last) | 1]
cid_invalid = [
    {"cid": "", "why": "empty"},
    {"cid": "QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG", "why": "CIDv0"},
    {"cid": "B" + good[1:].upper(), "why": "upper-case multibase"},
    {"cid": "b" + good[1:].upper(), "why": "upper-case base32"},
    {"cid": "z" + good[1:], "why": "other multibase"},
    {"cid": good[:-1], "why": "too short"},
    {"cid": good + "a", "why": "too long"},
    {"cid": bad_pad, "why": "non-canonical padding bits"},
    {"cid": good[:10] + "1" + good[11:], "why": "non-alphabet character"},
    {"cid": "b" + b32enc(bytes([1, 0x71, 0x12, 0x20]) + bytes.fromhex(digests[1])), "why": "codec dag-cbor"},
    {"cid": "b" + b32enc(bytes([1, 0x55, 0x13, 0x20]) + bytes.fromhex(digests[1])), "why": "multihash sha2-512 code"},
    {"cid": "b" + b32enc(bytes([1, 0x55, 0x12, 0x1f]) + bytes.fromhex(digests[1])[:31] + b"\x00"), "why": "digest length 31"},
    {"cid": "b" + b32enc(bytes([0, 0x55, 0x12, 0x20]) + bytes.fromhex(digests[1])), "why": "version 0"},
]
assert len(bad_pad) == len(good) and bad_pad != good

# --- permutation --------------------------------------------------------------
salt = sha("salt-vector")
keys = [
    {"cid": "1", "salt": salt, "key": perm_key("1", salt)},
    {"cid": "42", "salt": sha("other"), "key": perm_key("42", sha("other"))},
    {"cid": "7", "salt": "", "key": perm_key("7", "")},
]
K = keys[0]["key"]
perm_full = []
for n in (1, 2, 3, 4, 5, 7, 8, 10, 16, 17, 33):
    p = [permute(K, n, x) for x in range(n)]
    assert sorted(p) == list(range(n))
    perm_full.append({"key": K, "n": n, "perm": p})
perm_points = []
for n in (100, 127, 128, 129, 1000, 4097, 10000):
    xs = sorted(set([0, 1, 2, n // 2, n - 2, n - 1] + [(i * 7919) % n for i in range(1, 9)]))
    perm_points.append({"key": K, "n": n, "x": xs, "y": [permute(K, n, x) for x in xs]})
K2 = keys[1]["key"]
perm_points.append({"key": K2, "n": 10000, "x": [0, 9999, 1234], "y": [permute(K2, 10000, x) for x in (0, 9999, 1234)]})

# --- assignments ----------------------------------------------------------------
assign = []
for cid, s, editions in (
    ("3", sha("assign-a"), [1, 1, 1, 1, 1]),
    ("4", sha("assign-b"), [1, 4, 2, 3]),
    ("5", sha("assign-c"), [50]),  # single artwork: slot = tid-1, edition = tid
    ("6", sha("assign-d"), [1]),   # 1/1
):
    ends, acc = [], 0
    for e in editions:
        acc += e
        ends.append(acc)
    key = perm_key(cid, s)
    toks = []
    for tid in range(1, acc + 1):
        sl = slot_of(key, len(editions), acc, tid)
        art, ed = slot_artwork(ends, sl)
        toks.append({"tid": tid, "slot": sl, "artwork": art, "edition": ed})
    if len(toks) > 12:
        toks = toks[:6] + toks[-3:]
    assign.append({"cid": cid, "salt": s, "key": key, "editions": editions, "slotEnds": ends,
                   "mode": "edition" if len(editions) == 1 else "shuffled", "tokens": toks})

# --- image headers (hex of a minimal complete file / header) --------------------
def png(w, h):
    ihdr = struct.pack(">II", w, h) + b"\x08\x06\x00\x00\x00"
    chunk = struct.pack(">I", 13) + b"IHDR" + ihdr
    return b"\x89PNG\r\n\x1a\n" + chunk + b"\x00\x00\x00\x00" + struct.pack(">I", 0) + b"IEND" + b"\xaeB`\x82"


def riff(body):
    return b"RIFF" + struct.pack("<I", 4 + len(body)) + b"WEBP" + body


def webp_vp8(w, h):
    payload = b"\x00\x00\x00" + b"\x9d\x01\x2a" + struct.pack("<HH", w, h) + b"\x00" * 4
    return riff(b"VP8 " + struct.pack("<I", len(payload)) + payload)


def webp_vp8l(w, h):
    bits = (w - 1) | ((h - 1) << 14)
    payload = b"\x2f" + struct.pack("<I", bits) + b"\x00" * 5
    return riff(b"VP8L" + struct.pack("<I", len(payload)) + payload)


def webp_vp8x(w, h):
    payload = b"\x00\x00\x00\x00" + struct.pack("<I", w - 1)[:3] + struct.pack("<I", h - 1)[:3]
    return riff(b"VP8X" + struct.pack("<I", len(payload)) + payload)


def jpeg(w, h):
    app0 = b"\xff\xe0" + struct.pack(">H", 16) + b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
    sof = b"\xff\xc0" + struct.pack(">HBHHB", 11, 8, h, w, 1) + b"\x01\x11\x00"
    return b"\xff\xd8" + app0 + sof + b"\xff\xda\x00\x02" + b"\xff\xd9"


images_ok = [
    {"mime": "png", "hex": png(640, 480).hex(), "w": 640, "h": 480},
    {"mime": "png", "hex": png(4096, 1).hex(), "w": 4096, "h": 1},
    {"mime": "webp", "hex": webp_vp8(300, 200).hex(), "w": 300, "h": 200},
    {"mime": "webp", "hex": webp_vp8l(17, 4096).hex(), "w": 17, "h": 4096},
    {"mime": "webp", "hex": webp_vp8x(1024, 768).hex(), "w": 1024, "h": 768},
    {"mime": "jpeg", "hex": jpeg(800, 600).hex(), "w": 800, "h": 600},
]
images_bad = [
    {"mime": "png", "hex": png(4097, 10).hex(), "why": "width > 4096"},
    {"mime": "png", "hex": png(0, 10).hex(), "why": "zero width"},
    {"mime": "png", "hex": png(10, 10)[:30].hex(), "why": "truncated"},
    {"mime": "png", "hex": jpeg(10, 10).hex(), "why": "jpeg bytes declared png"},
    {"mime": "webp", "hex": (webp_vp8(10, 10) + b"xx").hex(), "why": "RIFF size mismatch"},
    {"mime": "webp", "hex": webp_vp8x(5000, 10).hex(), "why": "width > 4096"},
    {"mime": "jpeg", "hex": (b"\xff\xd8\xff\xda\x00\x02\xff\xd9").hex(), "why": "scan before frame header"},
    {"mime": "jpeg", "hex": jpeg(10, 10)[:24].hex(), "why": "truncated"},
]

doc = {
    "version": "upload-v1",
    "spec": "docs/uploaded-collections.md §7 (Permute, PermKey, slots), §12.1 (CIDv1); realms/p/media/v1",
    "permDomain": PERM_DOMAIN,
    "notes": [
        "PermKey = sha256hex(permDomain + cid + '|' + salt); cid is the core collection id.",
        "Permute(K, n, x): b = bitlen(n-1) rounded up to even, >= 2; h = b/2; 4 Feistel rounds, "
        "F = BE uint64(sha256(K + '|' + r + '|' + R)[0:8]) & (2^h-1), r and R decimal; cycle-walk until < n.",
        "slot(tid) = tid-1 when the store has one artwork (mode 'edition'), else Permute(K, slots, tid-1).",
        "SlotArtwork: artwork i covers [slotEnd(i-1), slotEnd(i)); edition = slot - start + 1.",
        "assignment.tokens lists all tokens for small sets, else the first 6 and the last 3.",
        "images: hex of minimal files; CheckImage(mime, bytes) must give w x h (ok) or an error (bad).",
    ],
    "cid": {"valid": cid_valid, "invalid": cid_invalid},
    "permKey": keys,
    "permute": {"full": perm_full, "points": perm_points},
    "assignment": assign,
    "images": {"ok": images_ok, "bad": images_bad},
}
with open(os.path.join(HERE, "upload-v1.json"), "w") as f:
    json.dump(doc, f, indent=1)
    f.write("\n")

# --- Gno twin ------------------------------------------------------------------
def q(s):
    return json.dumps(s)


def ints(xs):
    return "{" + ", ".join(str(x) for x in xs) + "}"


g = []
g.append("// Code generated by docs/test-vectors/gen-upload-v1.py; DO NOT EDIT.\n")
g.append("// Same table as docs/test-vectors/upload-v1.json (frontend chain/cid.ts, chain/perm.ts).\n\n")
g.append("package media\n\n")
g.append("type cidVec struct {\n\tcid    string\n\tcodec  int\n\tdigest string\n}\n\n")
g.append("var vecCIDValid = []cidVec{\n")
for v in cid_valid:
    g.append(f"\t{{{q(v['cid'])}, {v['codec']}, {q(v['digest'])}}},\n")
g.append("}\n\n")
g.append("var vecCIDInvalid = []string{\n")
for v in cid_invalid:
    g.append(f"\t{q(v['cid'])}, // {v['why']}\n")
g.append("}\n\n")
g.append("type keyVec struct{ cid, salt, key string }\n\n")
g.append("var vecPermKey = []keyVec{\n")
for v in keys:
    g.append(f"\t{{{q(v['cid'])}, {q(v['salt'])}, {q(v['key'])}}},\n")
g.append("}\n\n")
g.append("type permVec struct {\n\tkey  string\n\tn    int64\n\tx, y []int64\n}\n\n")
g.append("var vecPermute = []permVec{\n")
for v in perm_full:
    g.append(f"\t{{{q(v['key'])}, {v['n']}, nil, []int64{ints(v['perm'])}}},\n")
for v in perm_points:
    g.append(f"\t{{{q(v['key'])}, {v['n']}, []int64{ints(v['x'])}, []int64{ints(v['y'])}}},\n")
g.append("}\n\n")
g.append("type assignVec struct {\n\tcid, salt string\n\tslotEnds  []int64\n\ttokens    [][4]int64 // tid, slot, artwork, edition\n}\n\n")
g.append("var vecAssign = []assignVec{\n")
for v in assign:
    toks = ", ".join("{%d, %d, %d, %d}" % (t["tid"], t["slot"], t["artwork"], t["edition"]) for t in v["tokens"])
    g.append(f"\t{{{q(v['cid'])}, {q(v['salt'])}, []int64{ints(v['slotEnds'])}, [][4]int64{{{toks}}}}},\n")
g.append("}\n\n")
g.append("type imageVec struct {\n\tmime string\n\thex  string\n\tw, h int\n}\n\n")
g.append("var vecImagesOK = []imageVec{\n")
for v in images_ok:
    g.append(f"\t{{{q(v['mime'])}, {q(v['hex'])}, {v['w']}, {v['h']}}},\n")
g.append("}\n\n")
g.append("var vecImagesBad = []imageVec{\n")
for v in images_bad:
    g.append(f"\t{{{q(v['mime'])}, {q(v['hex'])}, 0, 0}}, // {v['why']}\n")
g.append("}\n")
with open(os.path.join(ROOT, "realms/p/media/v1/zz_vectors_test.gno"), "w") as f:
    f.write("".join(g))
print("ok", len(cid_valid), "cids,", len(perm_full) + len(perm_points), "perm vectors,", len(assign), "assignments")
