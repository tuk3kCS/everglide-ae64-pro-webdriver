"""Compare linked custom keyboard paths with identical modeled native inputs."""
import argparse
import json
from pathlib import Path

from bench_execution_rv32 import Machine, RECORD, TICK
from unicorn import UC_HOOK_MEM_WRITE
from unicorn.riscv_const import UC_RISCV_REG_A0, UC_RISCV_REG_A1, UC_RISCV_REG_A2

ACTIVE_LAYER = 0x82B9D
FN_FLAGS = 0x8D2D0
RGB_DEADLINE = 0x8D260
ADVANCED = 0x84F28


class KeyboardMachine(Machine):
    def __init__(self, manifest, image, xbox):
        self.native_calls = []
        self.fn_stores = 0
        super().__init__(manifest, image, (), (), 0, xbox=xbox)
        expected_identity = 13 if xbox else 14
        descriptor = self.invoke_action("board_device_descriptor")[1]
        if self.uc.mem_read(descriptor + 12, 1)[0] != expected_identity:
            raise ValueError("Fixture did not start in the requested USB persona")
        mocked = (
            "stock_key_press_action", "stock_key_release_action", "stock_socd_action",
            "stock_keyboard_press_original", "stock_keyboard_release_original",
            "stock_advanced_config_copy_original",
        )
        self.named_stubs = {self.symbols[name]: name for name in mocked}
        self.stubs |= self.named_stubs.keys()
        self.uc.hook_add(UC_HOOK_MEM_WRITE, self.watch_fn, begin=ACTIVE_LAYER, end=ACTIVE_LAYER+4)
        self.uc.hook_add(UC_HOOK_MEM_WRITE, self.watch_fn, begin=FN_FLAGS, end=FN_FLAGS+3)
        self.write(TICK, 13, 4)

    def count(self, uc, address, size, data):
        name = getattr(self, "named_stubs", {}).get(address)
        if name:
            args = [uc.reg_read(reg) for reg in (UC_RISCV_REG_A0, UC_RISCV_REG_A1, UC_RISCV_REG_A2)]
            arity = 3 if name in ("stock_advanced_config_copy_original", "stock_socd_action") else 2
            self.native_calls.append([name, *args[:arity]])
            if name == "stock_advanced_config_copy_original":
                dest, src, length = args
                uc.mem_write(dest, bytes(uc.mem_read(src, length)))
                super().count(uc, address, size, data)
                uc.reg_write(UC_RISCV_REG_A0, dest)
                return
        super().count(uc, address, size, data)

    def watch_fn(self, _uc, _kind, _address, _size, _value, _data):
        self.fn_stores += 1

    def invoke_action(self, name, *args):
        metrics = self.invoke(name, *args)
        return metrics, self.uc.reg_read(UC_RISCV_REG_A0)

    def key_record(self, key):
        return RECORD + self.keys[key] * 72

    def key(self, key, event, down):
        record = self.key_record(key)
        self.write(record + 8, int(down))
        self.write(record + 9, event)
        self.invoke("board_key_context", record)
        return record

    def settings(self, key, partner, action, partner_action, strategy):
        row, col = divmod(self.keys[key], 21)
        other_row, other_col = divmod(self.keys[partner], 21)
        address = ADVANCED + row * 0x3C6 + col * 0x2E
        self.write(address + 0x11, 6)
        self.write(address + 0x1E, other_row)
        self.write(address + 0x1F, other_col)
        self.write(address + 0x20, action, 2)
        self.write(address + 0x22, partner_action, 2)
        self.write(address + 0x26, strategy)
        return address

    def ordinary(self, key, action):
        record = self.key(key, 1, True)
        self.invoke("board_key_press_action", action, key + 1)
        return record

    def fn(self, key, action):
        record = self.key(key, 1, True)
        self.invoke("board_key_action", record, 0xF100 + action)
        self.invoke("board_key_process_hook")
        return record

    def take(self, name, *args, result=False):
        self.fn_stores = 0
        self.native_calls.clear()
        metrics, value = self.invoke_action(name, *args)
        return {
            **metrics, "fn_register_stores": self.fn_stores,
            "observed": {
                "native_calls": self.native_calls.copy(),
                "fn_bytes": bytes(self.uc.mem_read(ACTIVE_LAYER, 5)).hex(),
                "native_flags": bytes(self.uc.mem_read(FN_FLAGS, 4)).hex(),
                "rgb_deadline": bytes(self.uc.mem_read(RGB_DEADLINE, 4)).hex(),
                **({"return": value} if result else {}),
            },
        }


def measures(folder):
    manifest = json.loads((folder / "build-manifest.json").read_bytes())
    image = (folder / manifest["image"]).read_bytes()
    import hashlib
    if hashlib.sha256(image).hexdigest() != manifest["image_sha256"]:
        raise ValueError(f"Image manifest mismatch in {folder}")
    summary = {}
    for xbox in (True, False):
        m = KeyboardMachine(manifest, image, xbox)
        samples = {}
        row = summary["gamepad off, Xbox enabled" if xbox else "Xbox hidden"] = samples
        row["idle scan hook"] = m.take("board_scan_hook")
        row["idle key bookkeeping"] = m.take("board_key_process_hook")
        row["idle scheduler"] = m.take("board_schedule_hook")
        w, a, d, shift, fn1, fn2 = 15, 29, 31, 42, 59, 60
        w_record = m.key(w, 1, True)
        row["ordinary action"] = m.take("board_key_action", w_record, 0x1A, result=True)
        row["ordinary press hook"] = m.take("board_key_press_action", 0x1A, w + 1)
        row["ledger append hook"] = m.take("board_keyboard_press_hook", 0x1A, w + 1)
        m.ordinary(shift, 0xE1)
        a_record = m.key(a, 1, True)
        row["unrelated action with W and Shift held"] = m.take("board_key_action", a_record, 4, result=True)
        row["release without ordinary ownership"] = m.take("board_key_release_action", a_record, a + 1, result=True)
        w_record = m.key(w, 2, True)
        row["held W resolving through Fn"] = m.take("board_key_action", w_record, 0x3A, result=True)
        fn_record = m.fn(fn1, 1)
        row["one Fn source steady"] = m.take("board_key_process_hook")
        m.fn(fn2, 2)
        row["two Fn sources steady"] = m.take("board_key_process_hook")
        m.write(fn_record + 8, 0)
        row["logical Fn release while another Fn is held"] = m.take("board_key_process_hook")
        w_record = m.key(w, 11, False)
        row["owned ordinary release"] = m.take("board_key_release_action", w_record, w + 1, result=True)
        for strategy in range(4):
            m = KeyboardMachine(manifest, image, xbox)
            first = m.settings(a, d, 4, 7, strategy)
            second = m.settings(d, a, 7, 4, (3 - strategy) if strategy in (1, 2) else strategy)
            a_record, d_record = m.key(a, 1, True), m.key(d, 1, True)
            m.invoke("board_socd_hook", a_record, first, a + 1)
            row[f"SOCD strategy {strategy}, opposing down"] = m.take("board_socd_hook", d_record, second, d + 1)
            if strategy:
                source = 0x97000
                m.uc.mem_write(source, bytes(m.uc.mem_read(first + 0x1E, 16)))
                m.write(source + 2, 5, 2)
                row[f"SOCD strategy {strategy}, live edit"] = m.take(
                    "board_advanced_config_copy", first + 0x1E, source, 16, result=True,
                )
    return {"image_sha256": manifest["image_sha256"], "fixtures": summary}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folders", nargs="+", type=Path)
    values = [measures(folder) for folder in parser.parse_args().folders]
    for variant in values[1:]:
        for persona, paths in values[0]["fixtures"].items():
            for path, baseline in paths.items():
                if variant["fixtures"][persona][path]["observed"] != baseline["observed"]:
                    raise ValueError(f"Observable result changed: {persona} / {path}")
    print(json.dumps(values, indent=2))


if __name__ == "__main__":
    main()
