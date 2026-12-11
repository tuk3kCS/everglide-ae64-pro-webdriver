"""Exercise the RV32 decoder and fail-closed stack callback evidence."""
import struct
import unittest

from audit_stack import Transfer, linked_stack, stock_stack_observations, transfers


class TransferTests(unittest.TestCase):
    def test_compressed_returns_and_calls_using_link_registers(self):
        words = (0x8082, 0x8282, 0x9082, 0x9282, 0x9002, 0x8502)
        code = struct.pack('<6H', *words)
        self.assertEqual(list(transfers(code, 0x1000)), [
            Transfer(0x1004, None, 1, True),
            Transfer(0x1006, None, 5, True),
            Transfer(0x100a, None, 10, False),
        ])

    def test_auipc_and_jalr_require_adjacent_matching_register(self):
        auipc = struct.pack('<I', 0x00001317)
        jalr = struct.pack('<I', 0x00c300e7)
        self.assertEqual(list(transfers(auipc + jalr, 0x1000)), [
            Transfer(0x1004, 0x200c, 6, True),
        ])
        self.assertEqual(list(transfers(auipc + b'\x01\x00' + jalr, 0x1000)), [
            Transfer(0x1006, None, 6, True),
        ])

    def test_plain_jalr_return_requires_zero_displacement(self):
        code = struct.pack('<II', 0x00008067, 0x00408067)
        self.assertEqual(list(transfers(code, 0x1000)), [Transfer(0x1004, None, 1, False)])


class LinkedStackTests(unittest.TestCase):
    def audit(self, call, target='usb_start'):
        origin = 0x2000
        code = struct.pack('<47H', *([0x0001] * 47)) + struct.pack('<2H', call, 0x8082)
        symbols = {
            'ae64_xusb_submit': {'address': origin, 'bytes': 0x60},
            target: {'address': origin + 0x60, 'bytes': 2},
        }
        frames = {'ae64_xusb_submit': 16, target: 32}
        sections = [{'name': '.text', 'address': origin, 'bytes': len(code), 'offset': 0}]
        return linked_stack(code, sections, symbols, frames)

    def test_callback_extends_legacy_peak(self):
        report = self.audit(0x9702)
        self.assertEqual(report['largest_bytes'], 32)
        expanded = report['callback_expanded']
        self.assertEqual(expanded['largest_bytes'], 48)
        self.assertEqual(expanded['largest_path'], ['ae64_xusb_submit', 'usb_start'])
        self.assertEqual(len(expanded['resolved_sites']), 1)
        self.assertFalse(expanded['unresolved_sites'])

    def test_old_offset_with_different_register_or_missing_binding_is_unresolved(self):
        for call, target in ((0x9782, 'usb_start'), (0x9702, 'wrong_callback')):
            with self.subTest(call=call, target=target):
                expanded = self.audit(call, target)['callback_expanded']
                self.assertEqual(expanded['largest_bytes'], 32)
                self.assertFalse(expanded['resolved_sites'])
                self.assertEqual(len(expanded['unresolved_sites']), 1)
                self.assertTrue(any(site['caller'] == 'ae64_xusb_submit'
                                    for site in expanded['unmatched_expected_sites']))

    def test_native_evidence_requires_pinned_stock(self):
        with self.assertRaisesRegex(ValueError, 'pinned stock'):
            stock_stack_observations(b'another image')


if __name__ == '__main__':
    unittest.main()
