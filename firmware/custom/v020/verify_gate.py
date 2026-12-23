"""Run all v0.20 offline gates. Does not publish, approve, open HID or program a device."""
import hashlib, json, sys, subprocess
from pathlib import Path
from verify_layout import inputs, verify
from verify_suite import verification_sources
D = Path(__file__).resolve().parent
ROOT = D.parents[2]
def load(name): return json.loads((D/name).read_bytes())
def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def check_driver():
    # Canonicalize line endings for Git checkouts. Raw firmware inputs stay byte-pinned.
    files = [*(ROOT.glob('*.js')), ROOT/'index.html', ROOT/'legacy/index.html',
             *(ROOT/'cloud-worker'/name for name in ('schema.js','prepare.js','fixture.js','worker.js')),
             D/'driver.cjs', D/'setup.cjs', *(ROOT/'js').rglob('*.js'), *(ROOT/'v2').rglob('*.js')]
    current={p.relative_to(ROOT).as_posix(): hashlib.sha256(p.read_bytes().replace(b'\r\n',b'\n')).hexdigest()
             for p in sorted(files)}
    assert current==load('driver-lock.json'), 'Driver changed. Review the ABI and rerun the full suite.'
def check():
    if not __debug__: raise SystemExit("Assertions required")
    check_driver()
    data=inputs()
    verify(**data)
    m=data["m"]
    assert not m["approved"] and not m["verified_on_hardware"]
    assert m["sha256"]=="9e4467b12c23aef6c2898393dd9faa290685ff75f2a6cf937e10c4592ce100a6"
    assert m["static_bytes"]<=5536 and len(m["patches"])==144
    stack=load("stack-audit.json")
    assert stack["direct"]<=512 and stack["largest_bytes"]<=1792 and stack["callback_expanded"]["largest_bytes"]<=2144
    totals={}
    for name,base,minimum in [('test-results.json',D,37),('web-verification.json',ROOT,43)]:
        r=load(name)
        assert r["sha256"]==m["sha256"] and r["elf_sha256"]==m["elf_sha256"] and r["hardware"] is False
        runs=r["runs"] if base==ROOT else r["runs"].values()
        names=set()
        for run in runs:
            f=run["file"]
            assert run["source_sha256"]==digest(base/f), f
            names.add(f)
        assert len(names)==len(runs) and len(names)>=minimum
        if base==ROOT:
            assert {"tests/firmware/v020-compatibility-tests.cjs","tests/profiles/v020-cloud-tests.cjs",
                    "tests/profiles/profile-bundle-tests.cjs"}<=names
        else:
            assert {"input/verify_events.py","supervised/verify_socd_timing.py","verify_contracts.py","audit/verify_boundary.py","replay/compare.py","verify_negative.py",
                    "replay/verify_time.py","audit/verify_restore.py","audit/verify_lighting.py",
                    "audit/verify_coalescing.py","audit/verify_native_save.py","audit/verify_dense_profiles.py"}<=names
            assert r['verification_sources']==verification_sources()
            for script,expected in (
                ('input/verify_timers.py',dict(traces=508,frames=3423,owners=64,zero_and_midpoint_pulses=4)),
                ('audit/verify_macro_timers.py',dict(macro_cases=952,long_press_cases=7,long_press_cancel_cases=35,elapsed_cases=112,wait_cases=70))):
                result=json.loads(r['runs'][script]['output'])
                assert result['sha256']==m['sha256'] and result['hardware'] is False
                assert expected.items()<=result.items()
            assert 'audit/verify_custom_timers.py' in names
            custom=load('audit/custom-timer-results.json')
            assert custom['sha256']==m['sha256'] and custom['elf_sha256']==m['elf_sha256']
            assert custom['usb_preemptions']==12 and custom['amber_samples']==72 and not custom['amber_repeated']
            events=json.loads(r['runs']['input/verify_events.py']['output'])
            clocks=json.loads(r['runs']['supervised/verify_socd_timing.py']['output'])
            for result in (events,clocks):
                assert result['sha256']==m['sha256'] and result['elf_sha256']==m['elf_sha256']
                assert result['hardware'] is False
            assert events['compared_states']==3506 and events['oem_packets']==1516
            assert events['transcript_sha256']=='54bdc4ee219f56cfe4a25f2efd5709c39502c9e8c7a0edd6701e8770649a38c7'
            costs={(x['groups'],x['scenario']):x for x in events['instructions']}
            assert set(costs)=={(0,'idle')} | {(n,k) for n in (1,4,21)
                for k in ('idle','held','one_edge','press','release')}
            for (n,scenario),row in costs.items():
                old,new=row['baseline'],row['candidate']
                assert old['arbitrations']==n
                assert new['arbitrations']==(0 if scenario in ('idle','held') else 1 if scenario=='one_edge' else n)
                assert new['instructions']<=old['instructions']-int(n>0)
            assert clocks['history_corruption_cases']==640
            assert clocks['factory_sha256']==m['base_sha256'] and clocks['strategies']==4
            assert clocks['dispatches']==24608 and clocks['delay_reads']==0 and clocks['extra_values']==[0,50]
        totals[name]=len(names)
    rebuild=load('rebuild-verification.json')
    assert rebuild['sha256']==m['sha256'] and rebuild['inputs']==len(m['sources'])+1==97
    assert set(rebuild['artifacts'])=={'AE64-Pro-v0.20.'+ext for ext in ('candidate','elf','map')} | {'memory.ld','build-manifest.json'}
    for artifact,h in rebuild['artifacts'].items():
        assert digest(D/artifact)==h,artifact
    boundary=load('audit/boundary-results.json')
    assert boundary['sha256']==stack['sha256']==m['sha256']
    replay=boundary['event_replay']
    assert replay['history_guard']==dict(histories=20000,skips=64)
    assert replay['frames']==3840 and replay['direct_dispatches']==3456
    assert replay['continuation_checks']==dict(edges=448,stable=64,inactive=64)
    assert replay['ledger_and_group_sha256']=='8ed91691daadaef2ff86c6374814db729cd73e77c5ce2464cf3b3cf0a8d4ce66'
    rc=boundary["recovery"]
    assert rc["low_128_kib_unchanged"] and rc["backup_unchanged"]
    assert rc["bad_crc_restored_valid_backup"] and rc["both_invalid_stayed_in_recovery"]
    assert len(rc["linked_0801_entry"])==4 and len(rc['transfers'])==6
    assert all(t["handoff"]=="0x80021000" and int(t['last_erase_byte'],16)<0x80060000 for t in rc['transfers'].values())
    assert sum(map(len,rc['interrupted_after_packets_restored'].values()))==6
    p=boundary['protocol']
    assert p['oem_exchanges']>=978 and p['custom_exchanges']>=141
    assert p["candidate_transcript_sha256"]=="ca4a6b04b3711e98950446dec0affb8d7d1f1ed18f1320bd128250b4dd3d15f4"
    assert boundary["matching_patches"]==144 and boundary["matching_native_symbols"]==90
    for report in ("negative-verification","image-verification","driver-verification","led/verification",
                   "input/input-verification","input/socd-verification","usb-verification","recovery-verification",
                   "ordinary-verification","performance-verification","signal-verification","diagnostic-verification",
                   "peripherals-verification","audit/lighting-results","audit/native-save-results","audit/dense-results","audit/coalescing-results","audit/restore-results","replay/time-verification"):
        data=load(report+".json")
        assert data["sha256"]==m["sha256"] and data.get("hardware",False) is False, report
        if "elf_sha256" in data:assert data["elf_sha256"]==m["elf_sha256"],report
    dense=load("audit/dense-results.json")
    assert dense["profiles"]==4 and dense["groups_per_profile"]==21 and dense["result"]=="PASS"
    assert dense["rows_written"]==dense["rows_reloaded"]==252 and dense["profile_order"]==[2,1,0,3]
    assert dense["erases_8192"]==[1]*4 and dense["first_save_tick"]==501
    native=load("audit/native-save-results.json")
    assert native["successes"]==8 and native["rejected"]==72 and native["proof_withheld"]==18
    assert native["all_neighbors_preserved"] is True and native["profiles"]==4
    saves=load("audit/coalescing-results.json")
    assert saves["profiles"]==4 and saves["result"]=="PASS"
    assert saves["rollover_cases"]==16
    combined=saves["coincident_main_and_keymap"]
    assert combined["prior_8192_byte_erases"]==[2]*8 and combined["candidate_8192_byte_erases"]==[1]*8
    assert combined["early_saves_through_500_ticks"]==0 and combined["elapsed_ticks_at_save"]==501
    rgb=load("audit/lighting-results.json")
    assert rgb["request_reply_sha256"]=="ef4aad3bd67cb06653846e7228e7875bbaa7893aba3235273c0fe7c9711cc1d4"
    assert rgb["v0195_main_packets_rejected"]==9 and sum(rgb["oem_packets_equal_to_stock"].values())==47
    assert rgb["mrg1"]["fresh_loads"]==32 and rgb["mrg1"]["untouched_outside_record"] is True
    assert rgb["deferred_ticks"]==dict(no_save_through=500,saved_at=501)
    assert len(rgb["deferred_scenarios"])==8 and rgb["rejected_main_flags"]==[1,127,254]
    restore=load("audit/restore-results.json")
    assert restore["supported_restore_decodes"]==dict(v0195=2,v020=1) and not restore["flash_writes"]
    assert restore["linked_restore_cases"]==132 and restore["one_bit_corruptions"]==1920
    assert restore["profile_transitions"]==8 and restore["null_arguments"]==4
    led=load("led/verification.json")
    assert led["profile_switches"]==dict(switches=112,resumed_writes=112,contaminated_slots=4)
    assert led["allocator"]["led_static_bytes"]<=992 and led["rotation_memory"]["carry_programs"]==6
    assert load("driver-verification.json")["requests"]>=166
    edits=load("ordinary-verification.json")["edits"]
    assert edits["positions"]==64 and edits["tests"]==704 and edits["failed_checks"]==0
    timing=load("replay/time-verification.json")
    assert timing["position_boundary_cases"]==128 and timing["paired_waves"]==60
    assert timing["partial_expiries"]==2 and timing["replacement_and_confirmation"] is True
    assert timing["expiry_ticks"]==48000 and timing["stalled_fallback_returns"]==128
    assert len(timing["pulses"])==12 and all(48000<=p["release_ticks"]<51000 for p in timing["pulses"])
    cursor=load("replay/cursor.json")
    assert cursor["candidate"]==m["sha256"] and cursor["mismatch_count"]==0 and cursor["selector_cases"]==1008
    sensitivity=load("replay/sensitivity.json")
    assert sensitivity["candidate"]==m["sha256"] and sensitivity["scenarios_per_image"]==120
    assert sensitivity["reference_ledger_transition_count_changed"]==len(sensitivity["report_changes"])==12
    assert sensitivity["ledger_transition_count_changed"]==sensitivity["latch_transition_count_changed"]==0
    assert len(boundary["rejected_mutations"])>=14 and len(boundary["identity_rejected_mutations"])>=13 and load("negative-verification.json")["rejected"]>=30
    scans=load("replay/census.json")["images"]["v020"]
    assert scans["sha256"]==m["sha256"] and scans["idle"]["instructions"]==11103
    trace=load("replay/v020.json")
    assert trace["image"]==m["sha256"] and trace["elf"]==m["elf_sha256"]
    assert trace["totals"]["scans"]==48252 and len(trace["runs"])==39
    assert trace["totals"]["presses"]==trace["totals"]["releases"]==4031
    assert trace["totals"]["boot"]==2355 and trace["totals"]["nkro"]==5101
    assert trace["verified_historical_references"]==[load("replay/"+n+".json")["image"] for n in ("v0194","v0195")]
    assert len(trace["comparison"]["exact_traces"])==12 and len(trace["comparison"]["timed_traces"])==27
    print("PASS offline gates",m['sha256'],totals)
    print("Hardware unverified. No flash approval.")
if __name__=="__main__":
    if not __debug__:raise SystemExit("Assertions required")
    if sys.argv[1:]!=["--check-reports"]:
        for args in [["build20.py"],["verify_rebuild.py"],["verify_suite.py","--web"]]:
            subprocess.run([sys.executable,"-B",*args],cwd=D,check=True)
    check()
