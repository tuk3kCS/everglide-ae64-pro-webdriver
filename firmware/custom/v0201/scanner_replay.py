"""Regenerate the 25-frame scanner comparison from both exact wake candidates."""
import hashlib
import json
from pathlib import Path
import sys

D = Path(__file__).resolve().parent
sys.path.insert(0, str(D.parent / "v020"))
import verify_perf


def main():
    images = {}
    for manifest in ("build-manifest.json", "non-socdv2-manifest.json"):
        info = json.loads((D / manifest).read_bytes())
        data = (D / info["name"]).read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        if digest != info["sha256"] or len(data) != info["bytes"]:
            raise ValueError(info["name"])
        result = verify_perf.run(verify_perf.Board(data, {}), False, 0, 0)
        images[info["version"]] = dict(sha256=digest, bytes=len(data), frameFixture=result)
    report = dict(hardware=False, images=images)
    (D / "scanner-replay.json").write_bytes((json.dumps(report, indent=2) + "\n").encode())


if __name__ == "__main__":
    main()
