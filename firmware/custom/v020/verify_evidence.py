"""Exercise stale evidence rejection. Mutations exist only in memory."""
from unittest.mock import patch
import verify_gate as gate
assert __debug__

def run():
    load = gate.load
    cases = [
        ('driver-lock.json', lambda j: j.pop('app.js')),
        ('test-results.json', lambda j: j.update(sha256='0'*64)),
        ('web-verification.json', lambda j: j.update(elf_sha256='0'*64)),
        ('rebuild-verification.json', lambda j: j['artifacts'].clear()),
        ('replay/v020.json', lambda j: j.update(image='0'*64)),
        ('stack-audit.json', lambda j: j['callback_expanded'].update(largest_bytes=2433)),
        ('audit/boundary-results.json', lambda j: j['recovery'].update(low_128_kib_unchanged=False)),
        ('audit/boundary-results.json', lambda j: j['protocol'].update(oem_exchanges=977)),
        ('negative-verification.json', lambda j: j.update(rejected=29)),
    ]
    gate.check()
    for name, mutate in cases:
        def modified(path):
            data = load(path)
            if path==name:
                mutate(data)
            return data
        with patch.object(gate, 'load', modified):
            try:
                gate.check()
            except AssertionError:
                continue
            raise AssertionError('Accepted stale evidence in '+name)
    print('PASS',len(cases),'stale or incomplete reports rejected')
if __name__=='__main__':run()
