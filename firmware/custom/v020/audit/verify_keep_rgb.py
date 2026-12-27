"""Check Main RGB continuity through Fn1–3 on both exact v0.20 applications.
SPDX-License-Identifier: MIT

Linked RV32 with a synthetic clock and RAM. Observe the two SPI submissions
before the modeled peripheral. No USB, DMA or physical light is measured.
"""
from pathlib import Path
import json
import sys

D = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(D), str(D/'input'), str(D/'led')]
import verify_input as v
import verify_ordinary as keys
import verify_led as led
import variant20 as pair

FN, LAYER, FLAGS = 0x20, 0x836b5, 0x8de1c
PIXELS, CONFIG, REFRESH = 0x8db9c, 0x81b38, 0x8dd88
KEYSLOT = 0x800b3700
LAYERS = (0, 1, 2, 3, 0)
SPLIT_MODES = (0, 3, 4, 5, 6, 7, 11, 12, 15, 16, 20)


def fixture(custom=True):
    t = led.Board()
    if custom:
        t.m.mem_write(KEYSLOT, led.fn_image(0))
    for k in v.KEYS:
        for layer in (1, 2, 3):
            # Give the native Fn map visible actions in every layer.
            t.put(v.cfg(k) + 2*layer, 5, 2)
    t.call(led.sym['board_fn_render_hook'])
    assert t.get(led.sym['board_lighting_options'], 1) == 0
    # Refuse even a transient clear and restore of the shared input flags.
    def forbid(m, access, addr, n, value, data):
        raise AssertionError(('lighting edited input state', hex(addr), n, value))
    for lo, hi in ((FLAGS, FLAGS+3), (LAYER, LAYER+4)):
        t.m.hook_add(led.base.uc.UC_HOOK_MEM_WRITE, forbid, begin=lo, end=hi)
    return t


def activate(t, layer, options):
    t.put(LAYER, layer, 1)
    t.put(FLAGS, FN if layer else 0)
    t.put(led.sym['board_lighting_options'], options, 1)


def main(t):
    return [frame for frame in t.tx if frame[1] == 0]


def native_tests():
    # The control renders exactly the same sequence without Fn. The test
    # board has both an OEM layer and three solid custom overlays.
    compared = 0
    for effect in range(20):
        ref, held = fixture(), fixture()
        for t in (ref, held):
            t.put(CONFIG+6, effect, 1)
        for i, layer in enumerate(LAYERS):
            activate(ref, 0, 0)
            activate(held, layer, 1)
            for t in (ref, held):
                # Both see the same reactive input and status indications.
                t.put(v.key(keys.I)+9, 1 if i == 2 else 0, 1)
                t.put(0x8de50, 2 if i == 1 else 0, 1)
                t.task(2400000*i)
            assert held.tx == ref.tx and len(main(ref)) == i+1, (effect, layer)
            assert held.m.mem_read(0x8dd88, 12) == ref.m.mem_read(0x8dd88, 12)
            compared += 1
        assert held.m.mem_read(KEYSLOT, len(led.fn_image(0))) == led.fn_image(0)
    return compared


def split_tests():
    # Hold and switch Fn while each bank is off, settling or transmitting.
    # A single transition to the stock compositor would interrupt this trace.
    compared = 0
    for effect in SPLIT_MODES:
        ref, held = fixture(), fixture()
        for t in (ref, held):
            t.save(led.base.colors(), tune=(effect, 100, 60, 0))
        for i in range(12):
            for j, offset in enumerate((0, 2400, 16800, 96000)):
                layer = LAYERS[(4*i + j) % len(LAYERS)]
                activate(ref, 0, 0)
                activate(held, layer, 1)
                for t in (ref, held):
                    t.task(i*200000 + offset)
            assert held.tx == ref.tx and held.events == ref.events, (effect, i)
            assert len(main(ref)) == i+1 and main(ref)[-1][2]&0xc00 == (0x400 if i&1 else 0x800)
            compared += 1
    return compared


def priorities():
    # A changed preference must take effect while the same layer is held.
    # Standalone permission alone has no effect on an online keyboard.
    checks = 0
    for custom in (False, True):
        t = fixture(custom)
        for i, layer in enumerate((1, 2, 3)):
            outputs = []
            for j, (active, options) in enumerate(((0, 0), (layer, 0), (layer, 1),
                                                     (layer, 2), (layer, 3), (0, 0))):
                activate(t, active, options)
                t.task((6*i+j)*2400000)
                outputs.append(main(t)[-1][3])
                if custom and j == 1:
                    color = (0xffff0000, 0xff00ff00, 0xff0000ff)[i]
                    assert t.m.mem_read(PIXELS, 360) == led.base.PACK(color)*90
            assert outputs[0] == outputs[2] == outputs[4] == outputs[5]
            assert outputs[1] == outputs[3] != outputs[0]
            checks += 1
    t = fixture()
    activate(t, 1, 1)
    # Preserve stock Caps and Win-lock indications over the Main color.
    results = []
    for i in range(4):
        t.put(0x8de50, 2 if i&1 else 0, 1)
        t.put(0x854a0, 17 if i&2 else 1)
        t.task(i*2400000)
        results.append(main(t)[-1][3])
    assert len(set(results)) == 4
    # Amber takes precedence even when the active palette is split.
    t = fixture()
    t.save(led.base.colors())
    activate(t, 2, 1)
    end = led.sym['boot'] + led.sz['boot']
    t.put(end-4, 1)
    t.put(end-12, 100)
    t.task(0)
    assert t.m.mem_read(PIXELS, 360) == led.base.PACK(0xffff8c00)*90
    for dt in (0, 2400, 16800):
        t.task(24000000+dt)
    assert main(t)[-1][3] == led.base.wire(led.base.colors()[:204])
    # A stale held layer on host loss must not take over the lamp. Seed
    # the active state directly. The separate boot test proves lamp entry.
    for split in (False, True):
        streams = []
        for layer in (0, 3):
            t = fixture()
            if split:
                t.save(led.base.colors())
            t.put(0x8de10, 0)
            t.put(led.sym['board_standalone_active'], 1, 1)
            activate(t, layer, 2)
            for dt in (0, 2400, 16800, 96000):
                t.task(dt)
            assert len(main(t)) == 1 and not t.get(0x8de10)
            streams.append(t.tx)
        assert streams[0] == streams[1]
    return checks


def actions(image, syms, fields):
    b = v.Board(image, syms, fields)
    slots = [keys.I, 115]
    checks = 0
    for options in range(4):
        for layer in (1, 2, 3):
            keys.init(b, 0)
            b.set(syms['board_lighting_options'], options)
            b.set(v.cfg(slots[1]), 0xf100+layer, 2)
            b.set(v.cfg(slots[0])+2*layer, 90, 2)
            for i, mask in enumerate((2, 2, 3, 3, 1, 0)):
                b.set(REFRESH, 0x12345678, 4)
                expected = [v.ledger(slots[0], 90)] if mask&1 else []
                assert b.tick(slots, mask) == expected
                assert b.get(v.FN) == (layer if mask&2 else 0)
                redraw = not (options&1) and i in (0, 4)
                assert b.get(REFRESH, 4) == (0 if redraw else 0x12345678)
                checks += 1
    return checks


def run():
    assert led.bind(led.DEFAULT) == pair.PARENT_SHA
    syms, fields = v.elf_layout(led.DEFAULT)
    assert pair.OUTPUT.read_bytes() == pair.build()[0]
    result = {}
    for path, digest in ((pair.BASE, pair.PARENT_SHA), (pair.OUTPUT, pair.VARIANT_SHA)):
        image = path.read_bytes()
        assert pair.sha(image) == digest
        led.base.BIN = image
        result[digest] = dict(native_frames=native_tests(), split_frames=split_tests(),
                              toggle_sequences=priorities(), input_frames=actions(image, syms, fields))
        assert path.read_bytes() == image
    assert result[pair.PARENT_SHA] == result[pair.VARIANT_SHA]
    return dict(sha256=pair.PARENT_SHA, paired_sha256=pair.VARIANT_SHA, hardware=False,
                per_image=result[pair.PARENT_SHA], result='PASS')


if __name__ == '__main__':
    if not __debug__:
        raise SystemExit('Enable assertions to run these checks')
    print(json.dumps(run(), sort_keys=True))
