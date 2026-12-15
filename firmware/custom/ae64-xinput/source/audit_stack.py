"""Report linked RV32 stack paths and separately identify stock observations."""
import hashlib
import struct
from typing import NamedTuple


STOCK_SHA256 = '3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d'
STOCK_PAYLOAD_BASE = 0x80021000


class Transfer(NamedTuple):
    address: int
    target: int | None
    register: int | None
    link: bool


def signed(value, bits):
    return value - (1 << bits) if value >> (bits - 1) else value


def transfers(code, address):
    """Decode fixed transfers and distinguish indirect calls from returns."""
    offset = 0
    upper = None
    while offset + 2 <= len(code):
        pc = address + offset
        half, = struct.unpack_from('<H', code, offset)
        if half & 3 != 3:
            jump = half & 0xe003
            if jump in (0x2001, 0xa001):
                imm = ((half >> 12 & 1) << 11 | (half >> 11 & 1) << 4 | (half >> 9 & 3) << 8 |
                       (half >> 8 & 1) << 10 | (half >> 7 & 1) << 6 | (half >> 6 & 1) << 7 |
                       (half >> 3 & 7) << 1 | (half >> 2 & 1) << 5)
                yield Transfer(pc, pc + signed(imm, 12), None, jump == 0x2001)
            elif half & 0xe07f == 0x8002:
                register, link = half >> 7 & 31, bool(half & 0x1000)
                if register and (link or register not in (1, 5)):
                    yield Transfer(pc, None, register, link)
            width = 2
        else:
            if offset + 4 > len(code):
                break
            word, = struct.unpack_from('<I', code, offset)
            opcode, rd, rs1 = word & 127, word >> 7 & 31, word >> 15 & 31
            if opcode == 0x6f:
                imm = ((word >> 31) << 20 | (word >> 12 & 255) << 12 |
                       (word >> 20 & 1) << 11 | (word >> 21 & 1023) << 1)
                yield Transfer(pc, pc + signed(imm, 21), None, bool(rd))
            elif opcode == 0x67 and (word >> 12 & 7) == 0:
                displacement = signed(word >> 20, 12)
                if upper and upper[0] == pc - 4 and upper[1] == rs1 and rs1:
                    yield Transfer(pc, (upper[2] + displacement) & ~1, rs1, bool(rd))
                elif rd or rs1 not in (1, 5) or displacement:
                    yield Transfer(pc, None, rs1, bool(rd))
            if opcode == 0x17:
                upper = pc, rd, pc + signed(word & 0xfffff000, 32)
            width = 4
        offset += width


# Production bindings from board_port.c. Offsets and registers are from the
# linked RV32 image, and must be checked again when the compiler or callback
# callers change. Unknown calls and jumps never inherit a binding by name alone.
CALLBACK_BINDINGS = {
    # gp_load_current publishes install as the board's sole AGP installer.
    'gp_vendor_handle': {0x648: (14, 'install')},
    # board_usb_initialize passes these three callbacks to fn_rgb_init.
    'process': {
        0xa6: (15, 'fn_read_metadata'),
        0x18a: (15, 'fn_read_metadata'),
        0x348: (15, 'fn_read_metadata'),
        0x3b0: (14, 'rgb_storage_read_range'),
        0x4b4: (14, 'fn_read_metadata'),
        0x502: (9, 'fn_install'),
        0x520: (14, 'fn_read_metadata'),
    },
    'payload_crc': {0x48: (14, 'rgb_storage_read_range')},
    # save_active_trailers passes the board flash wrapper to each storage API.
    'fn_storage_append': {0xe6: (18, 'program_active_trailer'), 0x116: (18, 'program_active_trailer')},
    'main_rgb_append': {0xf2: (18, 'program_active_trailer'), 0x134: (18, 'program_active_trailer')},
    'program_record': {0x94: (18, 'program_active_trailer'), 0xc6: (18, 'program_active_trailer')},
    'gp_usb_storage_append': {0x7a: (19, 'program_active_trailer')},
    # The board's XUSB I/O table binds the IN submitter. No rumble or LED
    # function is supplied by that constructor.
    'ae64_xusb_submit': {0x5e: (14, 'usb_start')},
}

REGISTER_NAMES = (
    'zero', 'ra', 'sp', 'gp', 'tp', 't0', 't1', 't2', 's0', 's1', 'a0', 'a1', 'a2', 'a3', 'a4', 'a5',
    'a6', 'a7', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10', 's11', 't3', 't4', 't5', 't6',
)

ENTRY_POINTS = (
    'board_scan_hook', 'board_schedule_hook', 'board_dispatch_hook', 'board_fn_save_hook',
    'board_fn_load_hook', 'board_usb_initialize', 'in_complete', 'out_complete', 'event',
    'board_advanced_key_hook', 'board_adc_lookup', 'board_adc_report_consumer',
    'board_profile_deferred', 'board_profile_scan_release',
    'board_endgame_publish_now', 'board_endgame_link_reports', 'board_keyboard_press_hook',
    'board_keyboard_release_hook', 'board_keyboard_reset_hook', 'board_native_usb_consume',
    'board_native_usb_push', 'board_native_usb_push_nkro', 'board_native_usb_publish_aux',
    'board_native_usb_completion_capture',
    'endgame_rgb_ripple', 'board_power_on_startup', 'board_qol_native_mouse', 'board_dual_usb_publish_mouse',
)


def summarize_paths(children, frames):
    paths = {}

    def longest(name, ancestors):
        if name in paths:
            return paths[name]
        if name in ancestors:
            raise ValueError(f'Unexpected recursive linked call near {name}')
        cost, path = max((longest(child, ancestors | {name}) for child in sorted(children[name])), default=(0, []))
        paths[name] = frames.get(name, 0) + cost, [name, *path]
        return paths[name]

    largest, path = max(longest(name, set()) for name in sorted(children))
    return {
        'largest_bytes': largest,
        'largest_path': path,
        'entry_paths': {
            name: {'bytes': paths[name][0], 'path': paths[name][1]} for name in ENTRY_POINTS if name in paths
        },
    }


def stock_stack_observations(stock, custom_entry_paths=None):
    """Record proven stack adjustments for the exact factory container."""
    if hashlib.sha256(stock).hexdigest() != STOCK_SHA256:
        raise ValueError('Native stack observations require the pinned stock firmware')
    # This table is pinned by the container digest. The first word of each
    # observed prologue routes to a native register-save stub via t0. Some stock
    # prologues use a further runtime sub sp,sp,t1; count only fixed allocations.
    observations = (
        ('native task running scan and vendor dispatch', 0xd890, 16, (0xd890, 0x3c0e, 0xd8ac, 0xd8b0)),
        ('native task body around scan, key processing and scheduler hooks', 0x6dec, 16,
         (0x6dec, 0x3c0e, 0x6e08, 0x6e20, 0x6e60)),
        ('native task vendor service', 0xbabe, 16, (0xbabe, 0x3c0e, 0xbaca)),
        ('native polled vendor handler', 0xd804, 16, (0xd804, 0x3c0e, 0xd81a)),
        ('native USB hardware enable', 0xea90, 16, (0xea90, 0x3c0e, 0xeae4)),
        ('native USB application registration', 0xe9c0, 16, (0xe9c0, 0x3c0e, 0xea70)),
        ('native USB interrupt before keyboard completion capture', 0xf39c, 48,
         (0xf39c, 0x3be6, 0x3c08, 0xf48e)),
        ('native report composer', 0x4994, 48, (0x4994, 0x3be6, 0x3c08)),
        ('native link-report history service', 0xb68c, 16, (0xb68c, 0x3c0e, 0xb932)),
        ('stock_scan', 0x5ece, 128, (0x5ece, 0x3bde, 0x3c08, 0x5ed2)),
        ('stock_key_process', 0x55b2, 128, (0x55b2, 0x3bde, 0x3c08, 0x55c2)),
        ('stock_schedule on its non-leaf branch', 0x53f4, 32, (0x5404, 0x3bf4, 0x3c08)),
        ('stock_usb_initialize', 0x105de, 16, (0x105de, 0x3c0e)),
        ('stock_usb_event', 0xe888, 16, (0xe888, 0x3c0e)),
        ('stock_usb_ep0 factory continuation, including the original caller save', 0xf752, 96,
         (0xf752, 0x3bde, 0x3c08, 0xf75e)),
        ('stock_usb_write on its non-leaf branch', 0xf2e4, 16, (0xf324, 0x3c0e)),
        ('stock_usb_read on its non-leaf branch', 0xf33e, 16, (0xf37e, 0x3c0e)),
        ('stock_flash_program_absolute', 0x12a42, 32, (0x12a42, 0x3c0e, 0x12a46, 0x12a4e)),
    )
    return {
        'stock_sha256': STOCK_SHA256,
        'method': 'Fixed decrements of sp in pinned stock prologues and their register-save stubs.',
        'mixed_entry_paths': [
            {'custom_entry': name, 'custom_chain_bytes': path['bytes'],
             'fixed_native_caller_bytes': len(call_sites) * 16,
             'sum_bytes': path['bytes'] + len(call_sites) * 16, 'custom_path': path['path'],
             'native_call_sites': [f'{STOCK_PAYLOAD_BASE + site:#010x}' for site in call_sites]}
            for name, call_sites in (
                ('board_scan_hook', (0xd8ac, 0x6e08)),
                ('board_schedule_hook', (0xd8ac, 0x6e60)),
                ('board_dispatch_hook', (0xd8b0, 0xbaca, 0xd81a)),
                ('board_usb_initialize', (0xeae4, 0xea70)),
                ('board_power_on_startup', (0xd962,)),
            )
            if (path := (custom_entry_paths or {}).get(name))
        ],
        'endgame_mixed_entry_paths': [
            {'custom_entry': name, 'custom_chain_bytes': path['bytes'],
             'fixed_native_caller_bytes': fixed, 'sum_bytes': path['bytes']+fixed,
             'native_call_site': f'{STOCK_PAYLOAD_BASE+site:#010x}'}
            for name,fixed,site in (
                ('board_endgame_publish_now',128,0x57c0),
                ('board_endgame_link_reports',16,0xb932),
                ('board_native_usb_consume',16,0xbac6),
                ('board_native_usb_push',32,0x54e0),
                ('board_native_usb_publish_aux',32,0x556a),
                ('board_qol_native_mouse',32,0x55a4),
                ('board_dual_usb_publish_mouse',32,0x55a4),
                ('board_native_usb_completion_capture',48,0xf48e),
            )
            if (path := (custom_entry_paths or {}).get(name))
        ],
        'observations': [
            {'function': name, 'entry': f'{STOCK_PAYLOAD_BASE + entry:#010x}', 'fixed_bytes': count,
             'evidence_addresses': [f'{STOCK_PAYLOAD_BASE + offset:#010x}' for offset in evidence]}
            for name, entry, count, evidence in observations
        ],
        'excludes': [
            'runtime t1 stack subtraction in shared large-save stub',
            'other native caller and callee frames, ROM, and asynchronous or nested interrupt frames',
        ],
    }


def adc_interrupt_observations(stock, paths, frames):
    """Account for the verified frames active under the nested IRQ34 wrapper."""
    image=stock[4096:]
    signatures={
        0x2c6:'1d71',                # IRQ wrapper -96
        0x16e:'17530280e702a3ab',    # helper saves 64 via stock save12
        0x190:'4111',                # helper locals -16
        0x5d7a:'efd2dfe6',          # exceptional handler save11, effective -48
        0x3be6:'39714153',          # allocate 64 and offset it by 16
        0x5b28:'efe26f8e',         # advanced wrapper fixed -16
        0x5b7e:'efe07fe1',         # advanced-context composer call
        0x4994:'eff22fa5',         # composer fixed -48
        0x5404:'efe20fff',         # scheduler fixed -32
        0xb740:'ef82efcc',          # report consumer save3, -16
        0xd982:'8566',              # native input thread creation a3 = 4,096
    }
    if any(image[off:off+len(bytes.fromhex(raw))]!=bytes.fromhex(raw) for off,raw in signatures.items()):
        raise ValueError('Pinned IRQ34 stack signatures changed')
    common=96+64+16
    exceptional=common+48
    advanced=paths.get('board_advanced_key_hook',{}).get('bytes',0)
    guard=frames.get('board_adc_report_consumer',0)
    producer=paths.get('board_endgame_publish_now')
    managed=paths.get('board_native_usb_consume')
    return {
        'input_thread_requested_stack_bytes':4096,
        'wrapper_and_filter_fixed_bytes':common,
        'exceptional_lookup_fixed_native_bytes':exceptional,
        'exceptional_advanced_known_bytes':exceptional+advanced+16,
        'exceptional_report_consumer_known_bytes':exceptional+guard+16,
        'report_consumer_custom_frame_bytes':guard,
        'endgame_async_producer_partial': ({
            'interrupt_and_advanced_caller_bytes': exceptional+16,
            'linked_custom_chain_bytes': producer['bytes'],
            'largest_separate_native_callee_entry_bytes': 48,
            'sum_known_bytes': exceptional+16+producer['bytes']+48,
            'stock_boundaries': ['0x80026b28', '0x80026b7e', '0x80025994', '0x80026404'],
        } if producer else None),
        'endgame_managed_consumer_partial': ({
            'interrupt_and_exceptional_caller_bytes': exceptional,
            'linked_custom_chain_bytes': managed['bytes'],
            'sum_known_bytes': exceptional+managed['bytes'],
            'stock_boundary': '0x80026e58',
        } if managed else None),
        'observation_hook_frames_bytes':{
            name:frames.get(name,0) for name in ('board_adc_observe_enter','board_adc_observe_publish','board_adc_observe_traversal')
        },
        'excludes': ['native descendants beyond identified prologues', 'concurrent and nested interrupts',
                     'runtime stack selection and measured high-water marks'],
    }


def linked_stack(elf, sections, symbols, frames, *, stock=None, ep2_diagnostic=False):
    text = next(section for section in sections if section['name'] == '.text')
    origin = text['address']
    functions = {name: s for name, s in symbols.items()
                 if s['bytes'] and origin <= s['address'] < origin + text['bytes']}
    names = {s['address']: name for name, s in functions.items()}
    children = {name: set() for name in functions}
    indirect, external = [], {}
    for name, s in functions.items():
        address = s['address']
        offset = text['offset'] + address - origin
        for transfer in transfers(elf[offset:offset + s['bytes']], address):
            if transfer.target is None:
                indirect.append((name, transfer.address - address, transfer))
            elif transfer.target in names and transfer.target != address:
                children[name].add(names[transfer.target])
            elif transfer.target < origin or transfer.target >= origin + text['bytes']:
                external.setdefault(name, set()).add(f'{transfer.target:#010x}')

    expanded = {name: callees.copy() for name, callees in children.items()}
    bindings = dict(CALLBACK_BINDINGS)
    if 'recovery_start' in functions:
        # The two new and migrated record writers receive program_active_trailer
        # directly from save_active_trailers_impl, in the same erase transaction.
        bindings['qol_append'] = {0xbc: (18, 'program_active_trailer')}
        bindings['recovery_append'] = {0x40: (18, 'program_active_trailer')}
    if ep2_diagnostic:
        # Upload handlers are absent. The three Fn RGB read callbacks
        # still call the same board metadata and range implementations.
        bindings = {name: sites for name, sites in bindings.items() if name != 'gp_vendor_handle'}
        bindings['process'] = {0x8e: (14, 'fn_read_metadata'), 0x1ba: (14, 'fn_read_metadata'),
                               0x226: (14, 'rgb_storage_read_range')}
    expected = {(name, offset): binding for name, sites in bindings.items()
                for offset, binding in sites.items()}
    resolved, unresolved = [], []
    for name, offset, transfer in sorted(indirect):
        site = {'caller': name, 'offset': f'{offset:#x}', 'address': f'{transfer.address:#010x}',
                'register': REGISTER_NAMES[transfer.register], 'kind': 'call' if transfer.link else 'jump'}
        register, target = expected.get((name, offset), (None, None))
        if transfer.link and register == transfer.register and target in functions:
            expanded[name].add(target)
            resolved.append({**site, 'target': target})
            del expected[name, offset]
        else:
            unresolved.append(site)

    callback_paths = summarize_paths(expanded, frames)
    return {
        **summarize_paths(children, frames),
        'method': 'Sum of immediate linked custom frames along decoded fixed edges, including tail edges conservatively.',
        'excludes': ['native callers and callees', 'indirect callback edges', 'asynchronous or nested interrupt frames'],
        'indirect_transfer_functions': sorted({name for name, _, _ in indirect}),
        'external_targets_by_function': {name: sorted(targets) for name, targets in sorted(external.items())},
        'callback_expanded': {
            **callback_paths,
            'method': 'Same frame sum plus source-bound production callbacks matched against their linked call sites.',
            'resolved_sites': resolved,
            'unresolved_sites': unresolved,
            'unmatched_expected_sites': [
                {'caller': name, 'offset': f'{offset:#x}', 'register': REGISTER_NAMES[register], 'target': target}
                for (name, offset), (register, target) in sorted(expected.items())
            ],
            'excludes': ['unresolved transfers', 'native frame depths', 'asynchronous or nested interrupt frames'],
        },
        'native_partial': (
            stock_stack_observations(stock, callback_paths['entry_paths']) if stock is not None else None
        ),
        'adc_interrupt_partial': (
            adc_interrupt_observations(stock, callback_paths['entry_paths'], frames) if stock is not None else None
        ),
    }
