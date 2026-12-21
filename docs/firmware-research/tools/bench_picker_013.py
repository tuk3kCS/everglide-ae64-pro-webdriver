"""Replay the same calibrated 0.1.3.0 scanner entry for the picker. No hardware access."""
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[3]
FW = ROOT / "firmware"
sys.path.insert(0, str(FW / "custom/v0194/input"))
from verify_input import Board, CLOCK, LATCH, calibrate, sample, uc

IMAGES = {
    "0.1.3.0": ("XS117_C048P010_AE64Pro_App_v0.1.3.0_20261209a.bin", "f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81"),
    "0.18": ("AE64-Pro-v0.18.bin", "13c9716519ddfbd7d7a614c4a00e6ddd3f42bce888256015738ca3db911a6f11"),
    "0.19.1": ("custom/v0191/AE64-Pro-v0.19.1.candidate", "9161ed8bb70e162a0f3c3fad7bb84f3bf26c03a80e7772eb7d865411b30fb41d"),
    "0.19.2": ("custom/v0192/AE64-Pro-v0.19.2.candidate", "12f3b1451b128aa7a4503d63a03ff9c036c0948b7cd97175c874c9d06d1b3151"),
    "0.19.3": ("custom/v0193/AE64-Pro-v0.19.3.candidate", "b0a7cc9424bc32decc6b9ddd2a7feef42e012289f3b76f51ffefe82b9f81472d"),
    "0.19.4": ("custom/v0194/AE64-Pro-v0.19.4.candidate", "ef8cfb5e150ab73ba8679d163cdcc0277b37cdca3c0ee7f877fbbc3572c9c99b"),
    "0.19.4-non-SOCDv2": ("custom/v0194-non-socdv2/AE64-Pro-v0.19.4-non-SOCDv2.candidate", "25d19f99abab5f79773ded97967f2859d22fc02fb1cce99cd28dc4aabf830f4e"),
}


def replay(image):
    board = Board(image, {})
    calibrate(board, 1)
    cost = 0

    def count(*args):
        nonlocal cost
        cost += 1

    board.u.hook_add(uc.UC_HOOK_CODE, count)
    outcomes, costs = [], {}
    for i in range(32):
        sample(board, 44, 26000 if i < 16 else 23000)
        board.set(CLOCK, 30007 + 7 * i, 4)
        cost = 0
        board.call(0x7d62)
        outcomes.append(board.read(LATCH, 126 * 72))
        if i == 15:
            costs["idleScan"] = cost
        if i == 16:
            costs["movingScan"] = cost
    return outcomes, costs


def main():
    if not __debug__:
        raise RuntimeError("Run with assertions enabled")
    results = {}
    reference = None
    for version, (filename, digest) in IMAGES.items():
        image = (FW / filename).read_bytes()
        assert hashlib.sha256(image).hexdigest() == digest
        outcomes, costs = replay(image)
        if reference is None:
            reference = outcomes
        assert reference == outcomes, version
        results[version] = dict(sha256=digest, imageBytes=len(image), **costs)
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
