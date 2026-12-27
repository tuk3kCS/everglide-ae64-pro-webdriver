"""Exercise stale evidence rejection. Mutations exist only in memory."""
from unittest.mock import patch
import json
import verify_gate as gate
assert __debug__

def run():
    load = gate.load
    def alter(report,script,mutate):
        run=report['runs'][script]
        data=json.loads(run['output'])
        mutate(data)
        run['output']=json.dumps(data)
    events='input/verify_events.py'
    timing='supervised/verify_socd_timing.py'
    cases = [
        ('test-results.json',lambda j:alter(j,'audit/verify_standalone.py',lambda r:r['results'].popitem())),
        ('test-results.json',lambda j:alter(j,'audit/verify_light_options.py',lambda r:r.update(results={}))),
        ('test-results.json',lambda j:alter(j,'audit/verify_keep_rgb.py',lambda r:r.update(paired_sha256='0'*64))),
        ('non-socdv2-manifest.json',lambda j:j.update(approved=True)),
        ('non-socdv2-manifest.json',lambda j:j.update(base_sha256='0'*64)),
        ('non-socdv2-manifest.json',lambda j:j['patches'].pop()),
        ('test-results.json',lambda j:alter(j,'audit/paired/verify_timing.py',lambda r:r.update(premature_reports=1))),
        ('test-results.json',lambda j:alter(j,'audit/paired/verify_rollback.py',lambda r:r.update(low_unchanged=False))),
        ('test-results.json',lambda j:alter(j,'audit/verify_preflight.py',lambda r:r.update(erases_on_rejection=1))),
        ('test-results.json',lambda j:alter(j,'audit/verify_clock20.py',lambda r:r['delays'].update(both_frozen=0))),
        ('test-results.json',lambda j:alter(j,'input/verify_timers.py',lambda r:r['threshold'].update(frames=0))),
        ('test-results.json', lambda j: alter(j,events,lambda r:r.update(oem_packets=1515))),
        ('test-results.json', lambda j: alter(j,events,lambda r:r['instructions'][-2]['candidate'].update(arbitrations=21))),
        ('test-results.json', lambda j: alter(j,events,lambda r:r['instructions'][0]['candidate'].update(instructions=1000000))),
        ('test-results.json', lambda j: alter(j,timing,lambda r:r.update(delay_reads=1))),
        ('audit/boundary-results.json',lambda j:j['event_replay']['history_guard'].update(skips=65)),
        ('audit/boundary-results.json',lambda j:j['event_replay']['continuation_checks'].update(edges=447)),
        ('driver-lock.json', lambda j: j.pop('app.js')),
        ('test-results.json', lambda j: j.update(sha256='0'*64)),
        ('web-verification.json', lambda j: j.update(elf_sha256='0'*64)),
        ('rebuild-verification.json', lambda j: j['artifacts'].clear()),
        ('replay/v020.json', lambda j: j.update(image='0'*64)),
        ('stack-audit.json', lambda j: j['callback_expanded'].update(largest_bytes=2433)),
        ('audit/boundary-results.json', lambda j: j['recovery'].update(low_128_kib_unchanged=False)),
        ('audit/boundary-results.json', lambda j: j['protocol'].update(oem_exchanges=977)),
        ('audit/boundary-results.json', lambda j: j['protocol'].update(candidate_transcript_sha256='0'*64)),
        ('test-results.json', lambda j: j['verification_sources'].clear()),
        ('led/verification.json', lambda j: j['profile_switches'].update(resumed_writes=111)),
        ('replay/time-verification.json', lambda j: j['pulses'][0].update(release_ticks=47999)),
        ('replay/cursor.json', lambda j: j.update(mismatch_count=1)),
        ('replay/sensitivity.json', lambda j: j.update(ledger_transition_count_changed=1)),
        ('replay/v020.json', lambda j: j['comparison'].update(exact_traces=[])),
        ('ordinary-verification.json', lambda j: j['edits'].update(failed_checks=1)),
        ('usb-verification.json', lambda j: j.update(sha256='0'*64)),
        ('audit/restore-results.json', lambda j: j.update(sha256='0'*64)),
        ('audit/lighting-results.json', lambda j: j.update(sha256='0'*64)),
        ('audit/lighting-results.json', lambda j: j['mrg1'].update(fresh_loads=0)),
        ('audit/restore-results.json', lambda j: j.update(flash_writes=1)),
        ('audit/native-save-results.json', lambda j: j.update(proof_withheld=17)),
        ('audit/native-save-results.json', lambda j: j.update(all_neighbors_preserved=False)),
        ('audit/coalescing-results.json', lambda j: j['coincident_main_and_keymap'].update(candidate_8192_byte_erases=[2]*8)),
        ('driver-lock.json', lambda j: j.pop('cloud-worker/schema.js')),
        ('audit/dense-results.json', lambda j: j.update(rows_reloaded=251)),
        ('audit/dense-results.json', lambda j: j.update(erases_8192=[1,1,1,2])),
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
