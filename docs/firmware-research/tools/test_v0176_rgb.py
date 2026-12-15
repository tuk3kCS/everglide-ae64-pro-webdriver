"""Host bounds checks for v0.17.6-beta. For linked HSV use bench_v0176_rgb.py."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

SOURCE = Path(__file__).resolve().parents[3] / "firmware/custom/ae64-xinput/source"
PREAMBLE = """
#include <assert.h>
#include <stdint.h>
#include <string.h>
static volatile uint8_t keys[126*72];
static volatile uint32_t frame[90];
"""
HARNESS = """
void stock_rgb_to_hsv(uint32_t color, struct hsv *h) {
    h->hue = color & 255;
    h->saturation = 255;
    h->value = 0;
}
uint32_t stock_rgb_from_hsv(const struct hsv *h) {
    assert(h->hue <= 256);
    assert(h->saturation == 255);
    return (h->hue << 8) | h->value;
}
int main(void) {
    struct native_effect state = {0};
    uint8_t config[44] = {0};
    uint32_t seed = 127;
    for (unsigned mode = 18; mode <= 19; ++mode) {
        config[6] = mode;
        memset(&state, 0, sizeof state);
        for (unsigned i = 0; i < 4096; ++i) {
            config[8] = i;
            config[10] = i >> 4;
            config[16 + i % 28] = seed;
            for (unsigned slot = 0; slot < 126; ++slot) {
                seed = 1664525u * seed + 1013904223u;
                keys[72*slot+9] = i < 100 ? 11 : (seed >> 28);
            }
            if (i % 97 == 96) {
                state.count = 65535;
                for (unsigned j = 0; j < CAPACITY; ++j)
                    state.waves[j] = (struct wave){seed + j, seed >> 24};
            }
            for (unsigned j = 0; j < 90; ++j) frame[j] = 0xffffffff;
            endgame_rgb_ripple(config, &state);
            assert(state.count <= CAPACITY);
            assert(state.rate == 100);
            for (unsigned j = 0; j < 90; ++j) assert(frame[j] != 0xffffffff);
        }
    }
    return 0;
}
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zig", type=Path)
    parser.add_argument("report", type=Path)
    parser.add_argument("--asan-msvc-root", type=Path)
    args = parser.parse_args()
    source = (SOURCE / "board/rgb_overlap.c").read_text()
    sha = hashlib.sha256(source.encode()).hexdigest()
    for address, array in (("0x82bb8","keys"), ("0x8d084","frame")):
        if source.count(address) != 1:
            raise ValueError(f"unexpected {address} use")
        source = source.replace(address, array)
    runtime = []
    if root := args.asan_msvc_root:
        for name in ("dynamic","dynamic_runtime_thunk"):
            runtime.append(str(root / "lib/x64" / f"clang_rt.asan_{name}-x86_64.lib"))
        os.environ["PATH"] = str(root / "bin/Hostx64/x64") + os.pathsep + os.environ["PATH"]
    with TemporaryDirectory() as tmp:
        c = Path(tmp) / "rgb.c"
        c.write_text(PREAMBLE + source + HARNESS)
        for sanitizer, flags, suffix in [
            ("address", runtime, ".exe"),
            ("undefined", ["-target", "wasm32-wasi", "-fsanitize-trap=undefined"], ".wasm")
        ]:
            image = c.with_suffix(suffix)
            subprocess.run([args.zig, "cc", "-UNDEBUG", "-O1", "-fsanitize="+sanitizer,
                            *flags, c, "-o", image], check=True)
            subprocess.run((["node", SOURCE/"run-wasi.cjs"] if suffix == ".wasm" else []) +
                           [image], check=True)
    result = dict(source_sha256_lf=sha, frames_per_sanitizer=8192, address="pass", undefined="pass",
                  model="C handler with native RAM pointers redirected and HSV stubs")
    args.report.write_text(json.dumps(result, indent=2)+"\n")


if __name__ == "__main__":
    main()
