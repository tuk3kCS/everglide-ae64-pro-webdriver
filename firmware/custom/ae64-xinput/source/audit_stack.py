"""Conservative stack sum for statically linked calls between custom RV32 functions."""
import struct


def signed(value, bits):
    return value - (1 << bits) if value >> (bits - 1) else value


def transfers(code, address):
    """Decode JAL, compressed jumps and the assembler's AUIPC/JALR pair."""
    offset = 0
    upper = None
    while offset + 2 <= len(code):
        pc = address + offset
        half, = struct.unpack_from('<H', code, offset)
        if half & 3 != 3:
            if half & 0xe003 in (0x2001, 0xa001):
                imm = ((half >> 12 & 1) << 11 | (half >> 11 & 1) << 4 | (half >> 9 & 3) << 8 |
                       (half >> 8 & 1) << 10 | (half >> 7 & 1) << 6 | (half >> 6 & 1) << 7 |
                       (half >> 3 & 7) << 1 | (half >> 2 & 1) << 5)
                yield pc + signed(imm, 12)
            elif half & 0xe07f == 0x8002 and (half >> 7 & 31) not in (0, 1, 5):
                yield None
            width = 2
        else:
            if offset + 4 > len(code):
                break
            word, = struct.unpack_from('<I', code, offset)
            opcode, rd, rs1 = word & 127, word >> 7 & 31, word >> 15 & 31
            if opcode == 0x6f:
                imm = ((word >> 31) << 20 | (word >> 12 & 255) << 12 |
                       (word >> 20 & 1) << 11 | (word >> 21 & 1023) << 1)
                yield pc + signed(imm, 21)
            elif opcode == 0x67:
                if upper and upper[0] == pc - 4 and upper[1] == rs1:
                    yield (upper[2] + signed(word >> 20, 12)) & ~1
                elif rs1 not in (1, 5) or rd:
                    yield None
            if opcode == 0x17:
                upper = pc, rd, pc + signed(word & 0xfffff000, 32)
            width = 4
        offset += width


def linked_stack(elf, sections, symbols, frames):
    text = next(section for section in sections if section['name'] == '.text')
    origin = text['address']
    functions = {name: s for name, s in symbols.items()
                 if s['bytes'] and origin <= s['address'] < origin + text['bytes']}
    names = {s['address']: name for name, s in functions.items()}
    children, indirect, external = {}, [], {}
    for name, s in functions.items():
        address = s['address']
        offset = text['offset'] + address - origin
        children[name] = set()
        for target in transfers(elf[offset:offset + s['bytes']], address):
            if target is None:
                if name not in indirect:
                    indirect.append(name)
            elif target in names and target != address:
                children[name].add(names[target])
            elif target < origin or target >= origin + text['bytes']:
                external.setdefault(name, set()).add(f'{target:#010x}')

    paths = {}
    def longest(name, ancestors):
        if name in paths:
            return paths[name]
        if name in ancestors:
            raise ValueError(f'Unexpected recursive linked call near {name}')
        cost, path = max((longest(child, ancestors | {name}) for child in sorted(children[name])), default=(0, []))
        paths[name] = frames.get(name, 0) + cost, [name, *path]
        return paths[name]

    largest, path = max(longest(name, set()) for name in sorted(functions))
    roots = ('board_scan_hook', 'board_schedule_hook', 'board_dispatch_hook', 'board_fn_save_hook',
             'board_fn_load_hook', 'board_usb_initialize', 'in_complete', 'out_complete', 'event')
    return {
        'largest_bytes': largest,
        'largest_path': path,
        'entry_paths': {name: {'bytes': paths[name][0], 'path': paths[name][1]} for name in roots if name in paths},
        'indirect_transfer_functions': sorted(indirect),
        'external_targets_by_function': {name: sorted(targets) for name, targets in sorted(external.items())},
        'method': 'Sum of largest immediate linked frames along statically decoded custom edges, including tail edges conservatively.',
        'excludes': ['native callers and callees', 'indirect callback edges', 'asynchronous or nested interrupt frames'],
    }
