"""Interpret linked RV32 input trampolines offline; never opens a device.

This deliberately small, fail-closed RV32I/C interpreter executes the actual
linked instruction bytes. Calls into C helpers are replaced by an ABI
model that records arguments and destroys every caller-saved register. It checks
the assembly boundary, not the helpers' behavior or execution on the keyboard.
"""
import argparse
import hashlib
import json
import struct
from pathlib import Path


MASK = 0xFFFFFFFF
VOLATILE = (1, 5, 6, 7, *range(10, 18), 28, 29, 30, 31)
SAVE_ORDER = (1, 5, 6, 7, 28, 29, 30, 31, *range(10, 18))
ACTION_SAVE_ORDER = (1, 7, 28, 29, 30, 31, 11, 13, 14, 16, 17)
ACTION_DEAD = frozenset((5, 6, 10, 12, 15))
ACTION_SITE = 0x800267F4
ORDINARY_ACTIVE = "board_key_context_active_trampoline"
TIMED_ACTIVE = "board_timed_context_active_trampoline"
# Entry, call site, skipped continuation, exact native instructions leading to the call.
ACTIVE_SITES = {
    ORDINARY_ACTIVE: (0x800266BC, 0x800266C4, 0x80026888, "93f727086384071c"),
    TIMED_ACTIVE: (0x8002673A, 0x80026744, 0x80026794, "03c51c018d47631af504"),
}
STOCK_NAME = "XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin"
STOCK_SHA256 = "3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d"
TRAMPOLINES = {
    "board_key_context_trampoline": "board_key_context",
    "board_timed_context_trampoline": "board_key_context",
    "board_key_action_trampoline": "board_key_action",
    "board_key_dispatch_trampoline": "board_key_has_lock",
    "board_key_release_trampoline": "board_key_release_action",
    "board_fn_release_trampoline": "board_fn_release_cleanup",
}
FAST_PATH_STEPS = {
    "board_key_context_trampoline": 3,
    "board_timed_context_trampoline": 5,
    ORDINARY_ACTIVE: 2,
    TIMED_ACTIVE: 3,
    "board_key_dispatch_trampoline": 2,
}
VARIANTS = 32


def require(condition, message):
    if not condition:
        raise ValueError(message)


def signed(value, bits):
    return value - (1 << bits) if value & (1 << (bits - 1)) else value


def jal_delta(word):
    bits = ((word >> 31) << 20 | ((word >> 21) & 1023) << 1 |
            ((word >> 20) & 1) << 11 | ((word >> 12) & 255) << 12)
    return signed(bits, 21)


def branch_delta(word):
    bits = ((word >> 31) << 12 | ((word >> 7) & 1) << 11 |
            ((word >> 25) & 63) << 5 | ((word >> 8) & 15) << 1)
    return signed(bits, 13)


def compressed_branch_delta(word):
    bits = (((word >> 12) & 1) << 8 | ((word >> 10) & 3) << 3 |
            ((word >> 5) & 3) << 6 | ((word >> 3) & 3) << 1 |
            ((word >> 2) & 1) << 5)
    return signed(bits, 9)


class Elf32:
    def __init__(self, path):
        self.data = Path(path).read_bytes()
        require(self.data[:6] == bytes.fromhex("7f454c460101"), "Expected little-endian ELF32")
        require(struct.unpack_from("<H", self.data, 18)[0] == 243, "Expected RISC-V ELF")
        header = struct.unpack_from("<16sHHIIIIIHHHHHH", self.data)
        offset, size, count = header[6], header[11], header[12]
        require(size >= 40 and count > 0, "Missing ELF section table")
        self.sections = [struct.unpack_from("<10I", self.data, offset + i * size) for i in range(count)]
        self.symbols = {}
        for section in self.sections:
            if section[1] != 2:
                continue
            table = self.sections[section[6]]
            names = self.data[table[4]:table[4] + table[5]]
            require(section[9] == 16, "Unexpected ELF symbol size")
            for position in range(section[4], section[4] + section[5], 16):
                name, address, length, info, other, index = struct.unpack_from("<IIIBBH", self.data, position)
                if name and index:
                    label = names[name:names.index(0, name)].decode("ascii")
                    self.symbols[label] = (address, length)

    def symbol(self, name):
        require(name in self.symbols, "Missing ELF symbol: " + name)
        return self.symbols[name]

    def read(self, address, length):
        for section in self.sections:
            if section[1] != 8 and section[2] & 2 and section[3] <= address and address + length <= section[3] + section[5]:
                start = section[4] + address - section[3]
                return self.data[start:start + length]
        raise ValueError("Instruction address outside backed ELF section: " + hex(address))


class Program:
    """Read selected native bytes from the container and helpers from its ELF."""

    def __init__(self, elf, image):
        self.elf, self.image = elf, image

    def symbol(self, name):
        return self.elf.symbol(name)

    def read(self, address, length):
        if 0x80021000 <= address < 0x8003D000:
            offset = address - 0x80020000
            require(offset + length <= len(self.image), "Native instruction outside the image")
            return self.image[offset:offset + length]
        return self.elf.read(address, length)


class Machine:
    def __init__(self, elf, registers, memory, helper, helper_arguments, helper_result, frame_size):
        self.elf = elf
        self.reg = registers[:]
        self.memory = memory.copy()
        self.initial_sp = self.reg[2]
        self.helper = elf.symbol(helper)[0]
        self.helper_arguments = helper_arguments
        self.helper_result = helper_result
        self.frame_size = frame_size
        self.calls = []
        self.writes = []
        self.stack_loads = []
        self.steps = 0
        self.encodings = set()

    def get(self, address, length):
        require(all(address + i in self.memory for i in range(length)), "Uninitialized memory read: " + hex(address))
        return sum(self.memory[address + i] << (8 * i) for i in range(length))

    def put(self, address, value):
        require(address % 4 == 0, "Unaligned stack word")
        require(self.initial_sp - self.frame_size <= address <= self.initial_sp - 4, "Store outside caller save frame")
        self.writes.append(address)
        for i in range(4):
            self.memory[address + i] = (value >> (8 * i)) & 255

    def set(self, register, value):
        if register:
            self.reg[register] = value & MASK

    @staticmethod
    def clobber(register):
        return (0xC10B0000 ^ register * 0x01010101) & MASK

    def call_helper(self):
        require(self.reg[2] == self.initial_sp - self.frame_size and self.reg[2] % 16 == 0, "C call stack alignment/save size")
        arguments = tuple(self.reg[10:10 + len(self.helper_arguments)])
        require(arguments == self.helper_arguments, "Wrong C helper arguments: " + repr(arguments))
        self.calls.append(arguments)
        continuation = self.reg[1]
        # Model even RA as destroyed: only the return destination is retained.
        for register in VOLATILE:
            self.reg[register] = self.clobber(register)
        self.reg[10] = self.helper_result
        self.pc = continuation

    @staticmethod
    def compressed_jump(word):
        value = (((word >> 12) & 1) << 11 | ((word >> 11) & 1) << 4 |
                 ((word >> 9) & 3) << 8 | ((word >> 8) & 1) << 10 |
                 ((word >> 7) & 1) << 6 | ((word >> 6) & 1) << 7 |
                 ((word >> 3) & 7) << 1 | ((word >> 2) & 1) << 5)
        return signed(value, 12)

    def compressed(self, word, pc):
        quadrant, funct = word & 3, word >> 13
        rd, rs2 = (word >> 7) & 31, (word >> 2) & 31
        if quadrant == 0 and funct == 2:  # C.LW
            source, dest = 8 + ((word >> 7) & 7), 8 + ((word >> 2) & 7)
            offset = ((word >> 10) & 7) << 3 | ((word >> 6) & 1) << 2 | ((word >> 5) & 1) << 6
            self.set(dest, self.get((self.reg[source] + offset) & MASK, 4))
        elif quadrant == 1 and funct == 0:  # C.ADDI / C.NOP
            immediate = signed(((word >> 12) & 1) << 5 | ((word >> 2) & 31), 6)
            self.set(rd, self.reg[rd] + immediate)
        elif quadrant == 1 and funct == 2:  # C.LI
            self.set(rd, signed(((word >> 12) & 1) << 5 | ((word >> 2) & 31), 6))
        elif quadrant == 1 and funct == 3 and rd == 2:  # C.ADDI16SP
            immediate = (((word >> 12) & 1) << 9 | ((word >> 6) & 1) << 4 |
                         ((word >> 5) & 1) << 6 | ((word >> 3) & 3) << 7 |
                         ((word >> 2) & 1) << 5)
            self.set(2, self.reg[2] + signed(immediate, 10))
        elif quadrant == 1 and funct in (1, 5):  # C.JAL / C.J
            if funct == 1:
                self.set(1, pc + 2)
            self.pc = (pc + self.compressed_jump(word)) & MASK
        elif quadrant == 1 and funct in (6, 7):  # C.BEQZ / C.BNEZ
            register = 8 + ((word >> 7) & 7)
            if (self.reg[register] == 0) == (funct == 6):
                self.pc = (pc + compressed_branch_delta(word)) & MASK
        elif quadrant == 1 and funct == 4 and ((word >> 10) & 3) == 2:  # C.ANDI
            register = 8 + ((word >> 7) & 7)
            immediate = signed(((word >> 12) & 1) << 5 | ((word >> 2) & 31), 6)
            self.set(register, self.reg[register] & immediate)
        elif quadrant == 2 and funct == 6:  # C.SWSP
            offset = ((word >> 9) & 15) << 2 | ((word >> 7) & 3) << 6
            self.put((self.reg[2] + offset) & MASK, self.reg[rs2])
        elif quadrant == 2 and funct == 2:  # C.LWSP
            require(rd != 0, "Reserved C.LWSP")
            offset = ((word >> 12) & 1) << 5 | ((word >> 4) & 7) << 2 | ((word >> 2) & 3) << 6
            address = (self.reg[2] + offset) & MASK
            self.stack_loads.append(address)
            self.set(rd, self.get(address, 4))
        elif quadrant == 2 and funct == 4 and rd:
            if not ((word >> 12) & 1):
                if rs2:  # C.MV
                    self.set(rd, self.reg[rs2])
                else:  # C.JR / RET
                    self.pc = self.reg[rd] & ~1
            elif rs2:  # C.ADD
                self.set(rd, self.reg[rd] + self.reg[rs2])
            else:  # C.JALR
                target = self.reg[rd] & ~1
                self.set(1, pc + 2)
                self.pc = target
        else:
            raise ValueError(f"Unsupported compressed instruction {word:04x} at {pc:08x}")

    def ordinary(self, word, pc):
        opcode, rd, funct, rs1, rs2 = word & 127, (word >> 7) & 31, (word >> 12) & 7, (word >> 15) & 31, (word >> 20) & 31
        immediate = signed(word >> 20, 12)
        if opcode == 0x13 and funct == 0:  # ADDI / MV
            self.set(rd, self.reg[rs1] + immediate)
        elif opcode == 0x13 and funct == 7:  # ANDI
            self.set(rd, self.reg[rs1] & immediate)
        elif opcode == 0x17:  # AUIPC
            self.set(rd, pc + (word & 0xFFFFF000))
        elif opcode == 0x67 and funct == 0:  # JALR / RET
            target = (self.reg[rs1] + immediate) & MASK & ~1
            self.set(rd, pc + 4)
            self.pc = target
        elif opcode == 0x6F:  # JAL
            self.set(rd, pc + 4)
            self.pc = (pc + jal_delta(word)) & MASK
        elif opcode == 0x63 and funct in (0, 1, 4, 5, 6, 7):  # Conditional branches
            a, b = self.reg[rs1], self.reg[rs2]
            taken = {0: a == b, 1: a != b, 4: signed(a, 32) < signed(b, 32),
                     5: signed(a, 32) >= signed(b, 32), 6: a < b, 7: a >= b}[funct]
            if taken:
                self.pc = (pc + branch_delta(word)) & MASK
        elif opcode == 0x03 and funct in (2, 4, 5):  # LW / LBU / LHU
            address = (self.reg[rs1] + immediate) & MASK
            if rs1 == 2:
                self.stack_loads.append(address)
            self.set(rd, self.get(address, {2: 4, 4: 1, 5: 2}[funct]))
        elif opcode == 0x23 and funct == 2:  # SW
            delta = signed(((word >> 25) << 5) | ((word >> 7) & 31), 12)
            self.put((self.reg[rs1] + delta) & MASK, self.reg[rs2])
        elif opcode == 0x33 and funct == 0 and word >> 25 == 0:  # ADD
            self.set(rd, self.reg[rs1] + self.reg[rs2])
        elif opcode == 0x33 and funct == 0 and word >> 25 == 1:  # MUL
            self.set(rd, self.reg[rs1] * self.reg[rs2])
        else:
            raise ValueError(f"Unsupported instruction {word:08x} at {pc:08x}")

    def run(self, start, stop, size, *, linked=None):
        self.pc = start
        while self.pc != stop:
            require(self.steps < 256, "Trampoline did not return")
            if self.pc == self.helper:
                self.call_helper()
                continue
            require(start <= self.pc < start + size or
                    (linked and linked[0] <= self.pc < linked[0] + linked[1]),
                    "Control escaped trampoline: " + hex(self.pc))
            pc = self.pc
            half = int.from_bytes(self.elf.read(pc, 2), "little")
            length = 4 if half & 3 == 3 else 2
            word = int.from_bytes(self.elf.read(pc, length), "little")
            self.encodings.add((length, word))
            self.pc = (pc + length) & MASK
            (self.ordinary if length == 4 else self.compressed)(word, pc)
            self.reg[0] = 0
            self.steps += 1


class NativeActionAudit:
    """Trace omitted register values until dead across pinned native branches."""

    IMAGE_BASE = 0x80020000
    FN_RELEASE_SITE = 0x80026AA2
    SAVE_HELPERS = {0x80024BDE: (6,), 0x80024BE6: (6,), 0x80024BF4: (6,), 0x80024C0E: ()}
    # (first target word, number of targets, stride in bytes).
    INDIRECT = {
        0x800266FC: (0x80038C3C, 8, 4),
        0x80024E8C: (0x80038958, 6, 4),
        0x800253CE: (0x80038974, 84, 8),
        0x80025C82: (0x80038C10, 11, 4),
    }

    def __init__(self, stock):
        self.stock = stock
        self.calls = set()
        self.indirect = set()
        require(hashlib.sha256(stock).hexdigest() == STOCK_SHA256, "Native liveness requires the exact pinned factory image")
        require(self.read(ACTION_SITE, 4) == 0x0007D983, "Changed displaced action instruction")
        require(self.read(0x800265B2, 4) == 0xE2CFE2EF and self.read(0x800268D4, 4) == 0xB46FE06F,
                "Changed factory key processor entry/return")

    def read(self, address, size):
        offset = address - self.IMAGE_BASE
        require(offset >= 4096 and offset + size <= len(self.stock), "Native decode outside factory payload")
        return int.from_bytes(self.stock[offset:offset + size], "little")

    def targets(self, pc):
        require(pc in self.INDIRECT, f"Unresolved native branch with live incoming register at {pc:#x}")
        self.indirect.add(pc)
        begin, count, stride = self.INDIRECT[pc]
        return tuple(self.read(begin + i * stride, 4) for i in range(count))

    def direct(self, pc, target, fall, link):
        if link == 0:
            return (), (), (target,)
        self.calls.add((pc, target))
        if link == 5:
            require(target in self.SAVE_HELPERS, "Unexpected native alternate-link callee")
            return (), (5, *self.SAVE_HELPERS[target]), (fall,)
        require(link == 1, "Unexpected native link register")
        # Explore both the callee and the continuation. Keeping unresolved
        # values through the continuation is conservative even if the callee
        # overwrites them. C linkage only defines the value put into RA.
        return (), (1,), (target, fall)

    def insn(self, pc):
        half = self.read(pc, 2)
        if half & 3 == 3:
            word = self.read(pc, 4)
            opcode = word & 127
            rd, rs1, rs2 = (word >> 7) & 31, (word >> 15) & 31, (word >> 20) & 31
            fall = pc + 4
            if pc == self.FN_RELEASE_SITE:
                # This already-patched ABI call takes no arguments. It joins
                # stock at the exact continuation checked by the linked model.
                return (), (1,), (0x80026AB0,)
            if opcode == 0x6F:  # JAL
                return self.direct(pc, pc + jal_delta(word), fall, rd)
            if opcode == 0x63:  # B*
                return (rs1, rs2), (), (pc + branch_delta(word), fall)
            if opcode == 0x23:  # S*
                return (rs1, rs2), (), (fall,)
            if opcode in (0x03, 0x13):  # L* and immediate ALU
                return (rs1,), (rd,), (fall,)
            if opcode == 0x33:  # Register ALU and M extension
                return (rs1, rs2), (rd,), (fall,)
            if opcode in (0x17, 0x37):  # AUIPC/LUI
                return (), (rd,), (fall,)
        else:
            quadrant, funct = half & 3, half >> 13
            rd, rs2 = (half >> 7) & 31, (half >> 2) & 31
            compact_rd, compact_rs2 = 8 + ((half >> 7) & 7), 8 + ((half >> 2) & 7)
            fall = pc + 2
            if quadrant == 0 and funct in (0, 2, 6):
                if funct == 0:  # C.ADDI4SPN
                    return (2,), (compact_rs2,), (fall,)
                if funct == 2:  # C.LW
                    return (compact_rd,), (compact_rs2,), (fall,)
                return (compact_rd, compact_rs2), (), (fall,)  # C.SW
            if quadrant == 1:
                if funct in (0, 3):  # C.ADDI, C.ADDI16SP or C.LUI
                    return (rd,) if funct == 0 or rd == 2 else (), (rd,), (fall,)
                if funct in (1, 5):  # C.JAL or C.J
                    return self.direct(pc, pc + Machine.compressed_jump(half), fall, int(funct == 1))
                if funct == 2:  # C.LI
                    return (), (rd,), (fall,)
                if funct == 4:  # Compact immediate/register ALU
                    inputs = (compact_rd, compact_rs2) if (half >> 10) & 3 == 3 else (compact_rd,)
                    return inputs, (compact_rd,), (fall,)
                if funct in (6, 7):  # C.BEQZ or C.BNEZ
                    return (compact_rd,), (), (pc + compressed_branch_delta(half), fall)
            if quadrant == 2:
                if funct == 0:  # C.SLLI
                    return (rd,), (rd,), (fall,)
                if funct == 2:  # C.LWSP
                    return (2,), (rd,), (fall,)
                if funct == 6:  # C.SWSP
                    return (2, rs2), (), (fall,)
                if funct == 4 and rd:
                    add_or_link = bool(half & (1 << 12))
                    if rs2:  # C.MV or C.ADD
                        return (rd, rs2) if add_or_link else (rs2,), (rd,), (fall,)
                    if add_or_link:  # C.JALR
                        return (rd,), (1,), (fall, *self.targets(pc))
                    # C.JR ra terminates the called scope. Every call's
                    # fallthrough is separately explored with taint intact.
                    return (rd,), (), () if rd == 1 else self.targets(pc)
        raise ValueError(f"Unsupported native instruction with live incoming register at {pc:#x}")

    def prove(self):
        entry = ACTION_SITE + 4
        pending, observed = [(entry, ACTION_DEAD)], set()
        while pending:
            pc, live = pending.pop()
            if not live or (pc, live) in observed:
                continue
            observed.add((pc, live))
            reads, writes, edges = self.insn(pc)
            require(not live.intersection(reads), f"Omitted native register is live at {pc:#x}: {live.intersection(reads)}")
            remaining = live.difference(writes)
            pending.extend((edge, remaining) for edge in edges)
        return {
            "stock_sha256": STOCK_SHA256,
            "action_continuation": hex(entry),
            "omitted_register_numbers": sorted(ACTION_DEAD),
            "states_checked": len(observed),
            "direct_call_edges": [[hex(site), hex(target)] for site, target in sorted(self.calls)],
            "resolved_indirect_sites": [hex(site) for site in sorted(self.indirect)],
            "scope": "Native RV32 control flow, pinned tables and modeled assembly-hook ABI boundaries"
        }


def check_record_pointer_paths(elf, stock, image):
    """Check both relocated loads for every native row/column and both flag outcomes."""
    factory, patched = Program(elf, stock), Program(elf, image)
    measurements = {"pending_flag_scan": set(), "ordinary_record_scan": set()}
    for row in range(6):
        for column in range(21):
            address = 0x82BB8 + row * 0x5E8 + column * 0x48
            for active in (False, True):
                registers = [0] + [(0xF73BC231 * i) & MASK for i in range(1, 32)]
                registers[2] = 0x94000
                registers[8] = registers[13] = address  # s0 and a3, distinct native loops
                registers[9] = 0x82BB8  # s1, native base
                registers[10] = registers[25] = column  # a0 and s9
                registers[28] = row * 0x5E8  # t3, first pass offset
                registers[30] = 0x48  # t5, first pass stride
                record = struct.pack("<I", 0xA5E36104 | (0x82 if active else 0))
                memory = {address + i: byte for i, byte in enumerate(record)}
                memory.update({registers[2] + 0x20 + i: byte for i, byte in
                               enumerate(struct.pack("<I", row * 0x5E8))})
                for name, start, stop in (
                    ("pending_flag_scan", 0x8002660C, 0x8002661E if active else 0x80026644),
                    ("ordinary_record_scan", 0x800266A8, 0x800266BC),
                ):
                    old, new = (Machine(program, registers, memory, "board_key_context", (), 0, 64)
                                for program in (factory, patched))
                    for machine in (old, new):
                        machine.run(start, stop, 0x20)
                        require(not machine.writes and not machine.calls, f"Unexpected record traversal side effect: {name}")
                    require(old.reg == new.reg, f"{name} differs at row {row} column {column}")
                    require(old.memory == new.memory, f"{name} altered input memory")
                    measurements[name].add((old.steps, new.steps))
    return {
        "variants": 6 * 21 * 2 * 2,
        "instruction_pairs": {name: sorted(pairs) for name, pairs in measurements.items()},
        "scope": "Pinned factory and candidate instruction blocks at matching native joins, all registers and memory"
    }


def check_trampolines(elf_path, stock=None, image=None):
    elf = Elf32(elf_path)
    if stock is None:
        stock = (Path(__file__).resolve().parents[3] / STOCK_NAME).read_bytes()
    liveness = NativeActionAudit(stock).prove()
    relocated = ORDINARY_ACTIVE in elf.symbols
    require(relocated == (TIMED_ACTIVE in elf.symbols), "Partial keyboard context relocation")
    trampolines = dict(TRAMPOLINES)
    if relocated:
        require(image is not None, "The relocated hooks require the actual candidate container")
        program = Program(elf, image)
        for previous, current in (("board_key_context_trampoline", ORDINARY_ACTIVE),
                                  ("board_timed_context_trampoline", TIMED_ACTIVE)):
            trampolines[current] = trampolines.pop(previous)
            start, site, _, signature = ACTIVE_SITES[current]
            require(program.read(start, site - start) == bytes.fromhex(signature), "Moved context condition changed")
            call = int.from_bytes(program.read(site, 4), "little")
            require(call & 0xFFF == 0x0EF and site + jal_delta(call) == elf.symbol(current)[0],
                    "Moved context call does not link RA to the verified trampoline")
    else:
        program = elf
    results = []
    for name, helper in trampolines.items():
        address, size = elf.symbol(name)
        require(size > 0, "Missing trampoline extent: " + name)
        action = name == "board_key_action_trampoline"
        frame_size, save_order = (48, ACTION_SAVE_ORDER) if action else (64, SAVE_ORDER)
        variant_count = VARIANTS * 2 if action or name in ACTIVE_SITES else VARIANTS
        step_counts, encodings, continuations, stack_counts = [], set(), set(), set()
        calls, skipped, skipped_steps = 0, 0, []
        for variant in range(variant_count):
            registers = [0] + [((0x13579BDF * i) ^ (variant * 0x1020304)) & MASK for i in range(1, 32)]
            registers[1] = {
                "board_key_action_trampoline": ACTION_SITE + 4,
                "board_key_dispatch_trampoline": 0x800266E6,
                "board_key_release_trampoline": 0x800269BE,
                "board_fn_release_trampoline": 0x80026AA6,
            }.get(name, 0xABCDEE00)
            registers[2] = 0x94000 + variant * 0x100
            registers[8] = 0x82BB8 + 2 * 0x5E8 + 3 * 0x48  # s0: exact physical record
            registers[27] = 0x82BB8 + 4 * 0x5E8 + 7 * 0x48  # s11: timed sweep record
            registers[25] = 0x97000 + variant * 0x20  # s9: timed settings record
            if name == "board_key_dispatch_trampoline":
                registers[14] = (0, 1, 2, 3, 0, 0x80, 0x100, MASK)[variant % 8]
            # Include the full 128-byte native parent frame and both guards.
            memory = {registers[2] + i: ((i + 96) * 37 + variant) & 255 for i in range(-96, 136)}
            timed_byte = (0, 1, 2, 3, 4, 0x7F, 0x80, 0xFF)[variant % 8]
            memory[registers[25] + 0x11] = timed_byte
            halfword = (0, 1, 0x7FFF, 0x8000, 0xF101, 0xFFFF)[variant % 6]
            expected = registers[:]
            saved = registers[:]
            helper_needed = True
            continuation = registers[1]
            start, length, linked = address, size, None
            if name == "board_key_context_trampoline":
                registers[15] = (0, 0x80, 0x82, 2, 4, 0xFFFFFF7D, MASK, 0x80000000)[variant % 8]
                arguments = (registers[8],)
                expected[15] = registers[15] & 0x82
                saved[15] = expected[15]
                helper_needed = expected[15] != 0
                returned = 0xDEAD7654
            elif name == "board_timed_context_trampoline":
                arguments = (registers[27],)
                expected[10] = timed_byte
                saved[10] = timed_byte
                helper_needed = timed_byte == 3
                returned = 0xDEAD7654
            elif name in ACTIVE_SITES:
                start, site, inactive, _ = ACTIVE_SITES[name]
                length, linked = site + 4 - start, (address, size)
                if name == ORDINARY_ACTIVE:
                    flags = (0, 0x80, 0x82, 2, 4, 0xFFFFFF7D, MASK, 0x80000000)
                    registers[15] = flags[variant % len(flags)]
                    masked = registers[15] & 0x82
                    helper_needed = masked != 0
                    arguments = (registers[8],)
                    saved[15] = masked
                    expected[15] = (registers[18] * registers[14]) & MASK if helper_needed else 0
                else:
                    lifecycle = (variant * 41) & 255
                    memory[registers[27] + 0x3C] = lifecycle
                    helper_needed = timed_byte == 3
                    arguments = (registers[27],)
                    saved[10] = timed_byte
                    expected[10] = lifecycle if helper_needed else timed_byte
                    saved[15] = expected[15] = 3
                if helper_needed:
                    continuation = saved[1] = expected[1] = site + 4
                else:
                    continuation = inactive
                returned = 0xDEAD7654
            elif name == "board_key_action_trampoline":
                registers[15] = 0x98000 + variant * 4
                expected[15] = registers[15]
                saved[15] = registers[15]
                memory[registers[15]] = halfword & 255
                memory[registers[15] + 1] = halfword >> 8
                arguments = (registers[8], halfword)
                index = variant if variant < VARIANTS else variant // 2
                returned = halfword if variant % 2 else (0, 0xF101, 0xF103, 0xFFFF)[index % 4]
                expected[19] = returned  # s3 replaces the displaced LHU result
                for register in ACTION_DEAD:
                    expected[register] = returned if register == 10 else Machine.clobber(register)
            elif name == "board_key_dispatch_trampoline":
                arguments = ()
                layer = registers[14]
                helper_needed = layer == 0
                returned = (variant >> 3) & 1
                if layer or returned:
                    continuation = 0x800267D8  # Generic dispatch on Fn or cached ordinary action.
            elif name == "board_key_release_trampoline":
                # The native owner word is above the trampoline's save frame.
                owner = sum(memory[registers[2] + 0x10 + i] << (8 * i) for i in range(4))
                arguments = (registers[8], owner)
                returned = variant & 1
                if returned:
                    continuation = 0x800269E4  # Stock post-release record cleanup.
                else:
                    expected[21] = 0x48  # Reproduce displaced ADDI s5, x0, 0x48.
            else:  # board_fn_release_trampoline
                arguments = ()
                returned = 0xDEAD7654
                continuation = 0x80026AB0  # Bypass all three stock reset calls.
            machine = Machine(program, registers, memory, helper, arguments, returned, frame_size)
            machine.run(start, continuation, length, linked=linked)
            continuations.add(continuation)
            require(machine.calls == ([arguments] if helper_needed else []), name + ": wrong helper/fast-path decision")
            require(machine.reg == expected, name + ": register preservation/result mismatch: " +
                    repr([(i, hex(a), hex(b)) for i, (a, b) in enumerate(zip(machine.reg, expected)) if a != b]))
            slots = list(range(registers[2] - frame_size, registers[2] - frame_size + len(save_order) * 4, 4)) if helper_needed else []
            require(sorted(machine.writes) == slots, name + ": save frame stores")
            restores = [loc for loc in machine.stack_loads if loc < registers[2]]
            require(sorted(restores) == slots, name + ": save frame loads")
            stack_counts.add((len(machine.writes), len(restores)))
            if helper_needed:
                calls += 1
                for slot, register in zip(slots, save_order):
                    require(machine.get(slot, 4) == saved[register], name + ": saved register slot")
            else:
                skipped += 1
                skipped_steps.append(machine.steps)
                # This guards the reason for the optimization: idle records
                # must not pay for caller spills, C dispatch, or stack traffic.
                require(machine.steps <= FAST_PATH_STEPS[name], name + ": fast path too expensive")
            require(all(machine.memory[position] == value for position, value in memory.items()
                        if (position & ~3) not in slots), name + ": stack/input guard changed")
            step_counts.append(machine.steps)
            encodings.update(machine.encodings)
        results.append({"trampoline": name, "helper": helper, "variants": variant_count,
                        "continuations": [hex(pc) for pc in sorted(continuations)],
                        "helper_calls": calls, "skipped_helper_calls": skipped,
                        "fast_path_steps": sorted(set(skipped_steps)),
                        "steps": [min(step_counts), max(step_counts)],
                        "save_frame_bytes": frame_size, "stack_stores_and_restores": sorted(stack_counts),
                        "distinct_encodings": len(encodings)})
    evidence = {"offline_only": True, "elf_sha256": hashlib.sha256(elf.data).hexdigest(),
            "executed_linked_trampoline_variants": sum(result["variants"] for result in results),
            "helper_calls": sum(result["helper_calls"] for result in results),
            "skipped_helper_calls": sum(result["skipped_helper_calls"] for result in results),
            "results": results, "native_action_liveness": liveness,
            "scope": "RV32I/C assembly boundary with ABI-clobbering C helper model and pinned native continuation liveness; no hardware or C helper execution"}
    if relocated:
        evidence["native_record_pointer_paths"] = check_record_pointer_paths(elf, stock, image)
    return evidence


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--elf", required=True, type=Path)
    parser.add_argument("--stock", type=Path, help="Pinned factory container (defaults to the repository copy)")
    parser.add_argument("--image", type=Path, help="Actual candidate container for relocated native calls")
    parser.add_argument("--json", type=Path, help="Optional output evidence path")
    args = parser.parse_args()
    result = check_trampolines(args.elf, stock=args.stock.read_bytes() if args.stock else None,
                               image=args.image.read_bytes() if args.image else None)
    if args.json:
        args.json.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(f"PASS: {result['executed_linked_trampoline_variants']} linked RV32 input-trampoline variants; {result['helper_calls']} ABI-clobbering helper calls, {result['skipped_helper_calls']} verified zero-stack fast paths; exact displaced results, arguments, stack guards, SP/RA preservation. Offline only.")


if __name__ == "__main__":
    main()
