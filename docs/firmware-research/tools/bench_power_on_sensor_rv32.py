#!/usr/bin/env python3
"""Replay the exact linked pre-USB sensor reader against modeled peripheral registers."""

import argparse
import hashlib
import importlib.util
import json
import struct
from pathlib import Path

from unicorn import UC_ARCH_RISCV, UC_HOOK_MEM_READ, UC_HOOK_MEM_WRITE, UC_MODE_RISCV32, Uc
from unicorn.riscv_const import (
    UC_RISCV_REG_A0, UC_RISCV_REG_A1, UC_RISCV_REG_MSTATUS, UC_RISCV_REG_PC,
    UC_RISCV_REG_RA, UC_RISCV_REG_S0, UC_RISCV_REG_SP,
)

BASE = 0x80021000
OUTPUT = 0x8BB00
STACK = 0x98C00
ADC = 0xF3080000
TIMER = 0xE6000000
SELECTOR_OFFSET = 0x1A638
RING = 0x86BB8
PERFORMANCE = 0x865CC
CALIBRATION = 0x800A1000
RETURN = 0x80022000
CHANNELS = (12, 8, 0, 13, 9, 10, 11, 1)
FIXED_VALID = 1 | 2 | 4 | 32
ASSIGNED_VALID = 64


def word_index(selector):
    return (selector >> 12) * 32 + ((selector >> 8) & 7) * 4 + (selector & 3)


def replay(payload, entry, selector, *, stuck_bank=None, stuck_clock=False, bad_fixed=False,
           bad_assigned=False, fault_at=0, clock_base=0, bad_calibration=False):
    vm = Uc(UC_ARCH_RISCV, UC_MODE_RISCV32)
    for address, length in ((BASE, 0x40000), (0x80000, 0x20000), (ADC, 0x6000), (TIMER, 0x1000),
                            (CALIBRATION, 0x1000)):
        vm.mem_map(address, length)
    vm.mem_write(BASE, payload)
    vm.mem_write(OUTPUT, b'\xA5' * 26)
    if not bad_calibration:
        vm.mem_write(CALIBRATION, struct.pack('<II', 0x20250508, 0x20260929))
    for slot in range(126):
        vm.mem_write(PERFORMANCE + slot * 10 + 6, struct.pack('<HB', 29000 + slot, 1))
    selectors = struct.unpack_from('<126H', payload, SELECTOR_OFFSET)
    affected = word_index(selectors[selector]) if selector < 126 and selectors[selector] != 0xFFFF else None
    polls = 0
    lowest_stack_byte = STACK
    writes = 0

    def read(uc, access, address, size, value, data):
        nonlocal polls
        if address == TIMER:
            result = (clock_base + (0 if stuck_clock else polls * 500)) & 0xFFFFFFFF
            polls += 1
        elif ADC <= address < ADC + 0x6000:
            bank, offset = divmod(address - ADC, 0x4000)
            phase = 0 if stuck_bank == bank else polls // 3
            result = {
                0x800: 0x309 | (phase & 1) << 31,
                0x804: RING + bank * 128,
                0x808: 1,  # ADC word zero is already committed in the current cycle.
                0x80c: 31,
                0x850: 0,
                0x1110: 0x200000 if fault_at and polls >= fault_at else 0,
            }[offset]
        elif RING <= address < RING + 256:
            index = (address - RING) // 4
            bank, position = divmod(index, 32)
            sequence = position % 4
            phase = 0 if stuck_bank == bank else polls // 3
            cycle = phase if position == 0 else phase - 1
            result = (cycle & 1) << 31 | CHANNELS[bank * 4 + sequence] << 20 | sequence << 16
            if not (bad_fixed and index == 29 or bad_assigned and index == affected):
                result |= 30000 + index * 40 + cycle % 11
        else:
            return
        assert size == 4, (hex(address), size)
        uc.mem_write(address, struct.pack('<I', result))

    def write(uc, access, address, size, value, data):
        nonlocal lowest_stack_byte, writes
        writes += 1
        if STACK - 1024 <= address < STACK:
            lowest_stack_byte = min(lowest_stack_byte, address)
            assert address + size <= STACK
        else:
            assert OUTPUT <= address < OUTPUT + 26 and address + size <= OUTPUT + 26, hex(address)

    for address, length in ((ADC, 0x6000), (TIMER, 0x1000), (RING, 256)):
        vm.hook_add(UC_HOOK_MEM_READ, read, begin=address, end=address + length - 1)
    vm.hook_add(UC_HOOK_MEM_WRITE, write)
    vm.reg_write(UC_RISCV_REG_A0, selector)
    vm.reg_write(UC_RISCV_REG_A1, OUTPUT)
    vm.reg_write(UC_RISCV_REG_RA, RETURN)
    vm.reg_write(UC_RISCV_REG_S0, 0x11223344)
    vm.reg_write(UC_RISCV_REG_SP, STACK)
    vm.reg_write(UC_RISCV_REG_MSTATUS, 8)
    vm.emu_start(entry, RETURN, count=16_000_000)
    assert vm.reg_read(UC_RISCV_REG_PC) == RETURN, (hex(vm.reg_read(UC_RISCV_REG_PC)), polls, stuck_bank, stuck_clock)
    assert vm.reg_read(UC_RISCV_REG_SP) == STACK and vm.reg_read(UC_RISCV_REG_S0) == 0x11223344
    assert vm.reg_read(UC_RISCV_REG_MSTATUS) & 8
    raw = bytes(vm.mem_read(OUTPUT, 26))
    return {
        'flags': raw[0], 'cycles': raw[1], 'polls': polls,
        'ranges': [struct.unpack_from('<HHHBB', raw, at) for at in (2, 10, 18)],
        'lowest_stack_store_bytes': STACK - lowest_stack_byte, 'write_count': writes,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--candidate', required=True, type=Path)
    parser.add_argument('--elf', required=True, type=Path)
    parser.add_argument('--json', type=Path)
    args = parser.parse_args()
    spec = importlib.util.spec_from_file_location('ae64_build',
        args.repo / 'firmware/custom/ae64-xinput/source/build.py')
    build = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(build)
    elf, sections, symbols = build.elf_read(args.elf)
    candidate = args.candidate.read_bytes()
    payload = candidate[4096:]
    for section in sections:
        if section['name'] not in ('.text', '.rodata'):
            continue
        start, size = section['address'] - BASE, section['bytes']
        assert payload[start:start + size] == elf[section['offset']:section['offset'] + size]
    entry = symbols['power_on_sensor_probe']['address']
    selectors = struct.unpack_from('<126H', payload, SELECTOR_OFFSET)
    cases = {}
    valid = [slot for slot, value in enumerate(selectors) if value != 0xFFFF]
    assert len(valid) == 64
    for slot in valid:
        recorded = replay(payload, entry, slot)
        assert recorded['flags'] == FIXED_VALID | ASSIGNED_VALID and recorded['cycles'] >= 8
        for key, sample in zip((21, 111, slot), recorded['ranges'], strict=True):
            raw_base = 30000 + 40 * word_index(selectors[key])
            assert sample == (raw_base, raw_base + 10, 29000 + key, 1, key), (slot, sample, raw_base)
        cases[f'physical_slot_{slot}'] = recorded
    for label, kwargs, expected in (
        ('adc1_stale', {'stuck_bank': 1}, 1 | 8),
        ('timer_and_adc0_stopped', {'stuck_bank': 0, 'stuck_clock': True}, 1 | 8),
        ('adc_fault', {'fault_at': 25}, 1 | 2 | 16),
        ('timer_wrap', {'clock_base': 0xFFFFF000}, FIXED_VALID | ASSIGNED_VALID),
        ('assigned_sensor_saturated', {'bad_assigned': True}, FIXED_VALID),
        ('space_sensor_saturated', {'bad_fixed': True}, 1 | 2 | 4 | ASSIGNED_VALID),
        ('missing_calibration_references', {'bad_calibration': True}, FIXED_VALID | ASSIGNED_VALID),
    ):
        result = replay(payload, entry, 119, **kwargs)
        assert result['flags'] == expected, (label, result)
        cases[label] = result
    assert cases['timer_and_adc0_stopped']['polls'] == 32769
    assert cases['missing_calibration_references']['ranges'][0][2:4] == (0, 0)
    evidence = {
        'image_sha256': hashlib.sha256(candidate).hexdigest(), 'elf_sha256': hashlib.sha256(elf).hexdigest(),
        'entry': hex(entry), 'physical_slots_replayed': len(valid), 'other_cases': len(cases) - len(valid),
        'largest_stack_store_bytes': max(case['lowest_stack_store_bytes'] for case in cases.values()),
        'only_stack_and_capture_writes': True, 'stack_callee_register_interrupt_state_restored': True,
        'scope': 'RV32 instruction replay with modeled ADC and machine timer. No physical sampling or timing claim.',
        'cases': cases,
    }
    if args.json:
        args.json.write_text(json.dumps(evidence, indent=2) + '\n', encoding='utf-8')
    del evidence['cases']
    print(json.dumps(evidence, indent=2))


if __name__ == '__main__':
    main()
