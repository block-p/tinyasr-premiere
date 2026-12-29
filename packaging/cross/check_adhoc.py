"""Verify the ad-hoc code page hashes on both slices of a universal Mach-O.

This is an integrity check only. Publisher trust and notarization require
additional checks on macOS.
"""
import hashlib
from pathlib import Path
import struct
import sys


def check_slice(data):
    def read(offset, fmt="<I"):
        return struct.unpack_from(fmt, data, offset)

    assert read(0)[0] == 0xFEEDFACF
    command = 32
    for _ in range(read(16)[0]):
        kind, size = read(command, "<II")
        if kind == 0x1D:  # LC_CODE_SIGNATURE
            break
        command += size
    else:
        raise ValueError("Missing embedded signature")
    signature = read(command + 8)[0]
    assert read(signature, ">I")[0] == 0xFADE0CC0
    slots = read(signature + 8, ">I")[0]
    entries = dict(read(signature + 12 + i * 8, ">II") for i in range(slots))
    directory = signature + entries[0]
    magic, _, _, flags, hashes, _, _, count, limit = read(directory, ">9I")
    assert magic == 0xFADE0C02 and flags & 2 and limit == signature
    length, algorithm, _, power = read(directory + 36, ">4B")
    assert algorithm == 2 and length == 32
    page = 1 << power
    assert count == (limit + page - 1) // page
    for i in range(count):
        digest = hashlib.sha256(data[i * page:min((i + 1) * page, limit)]).digest()
        start = directory + hashes + i * length
        if data[start:start + length] != digest:
            raise ValueError(f"Code hash mismatch on page {i}")
    print(f"Verified {count} code pages")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without Python optimization")
    binary = Path(sys.argv[1]).read_bytes()
    assert struct.unpack_from(">II", binary) == (0xCAFEBABE, 2)
    for index in range(2):
        offset, size = struct.unpack_from(">II", binary, 16 + 20 * index)
        check_slice(binary[offset:offset + size])
