"""Replay identical ADC streams under alternate scan cadences, not a rate benchmark."""
from compare import Trace, load, adc_sample, CLOCK, APP, O, bit, key, digest, HERE
import hashlib, json

def raw(t, variant):
    if variant=='dip':return 22500 if t==0 or 1450<=t<4200 else 26000
    if variant=='tap':return 22500 if 1000<=t<1700 else 26000
    if variant=='hold':return 22000 if 500<=t<5000 else 26000
    if variant=='reversal':
        return 26000 if t<500 or t>=6000 else 21700 if t<2500 or t>=3750 else 23300
    if variant=='ramp':
        return min(26000,22000+abs(t-3500)*2)
    raise AssertionError

def run(version):
    b,path,m=load(version)
    trace=Trace(b)
    rows=[]; invariants=[]
    for variant in ('hold','ramp','reversal','tap','dip'):
        for mode in (0,1,2):
            for adc in (8000,16000):
                for phase in (0,40):
                    row=dict(wave=variant,mode=mode,adc_hz=adc,scan_phase_us=phase)
                    for rate in (8000,13000):
                        trace.begin('sensitivity',mode)
                        flags=[False]*3
                        changes=[[] for _ in flags]
                        repeats=seq=0
                        stream=[]
                        for i in range(rate//100):
                            now=i*1000000//rate+phase
                            prior=seq
                            while seq < adc*9//1000 and seq*1000000//adc<=now:
                                stamp=seq*1000000//adc
                                value=raw(stamp,variant)
                                stream.append(value)
                                adc_sample(b,O,value)
                                b.set(CLOCK,30500+stamp//1000,4)
                                b.set(0xe6000000,stamp*24,4)
                                b.call(0x124-APP)
                                seq+=1
                            if now<9000 and seq==prior:repeats+=1
                            trace.step(now=now)
                            for n,active in enumerate((b.ledger(), b.get(key(O)+8)&1,b.get(b.fields['provisional194'],8)&bit(O))):
                                if bool(active)!=flags[n]:
                                    changes[n].append(now)
                                    flags[n]=bool(active)
                        assert not any(flags)
                        if rate==8000:adc_trace=stream
                        else:assert stream==adc_trace
                        invariants.append(trace.stable.hexdigest())
                        assert [e[0] for e in trace.edges] == changes[0]
                        row[str(rate)]=dict(ledger_us=changes[0],latch_us=changes[1],provisional_us=changes[2],
                                            visits_without_adc=repeats,complete=trace.count['complete'],
                                            nkro=trace.count['nkro'],stream_sha256=trace.stream.hexdigest())
                    rows.append(row)
    assert m['sha256']==digest(path)
    return m['sha256'],rows,invariants


def summary(rows):
    return {k:dict(cases=sum(x['wave']==k for x in rows),nkro_count_changed=sum(
        x['wave']==k and x['8000']['nkro']!=x['13000']['nkro'] for x in rows))
        for k in sorted({x['wave'] for x in rows})}


def count_delta(rows, key):
    return sum(len(x['8000'][key])!=len(x['13000'][key]) for x in rows)


def compare_rows(reference, candidate):
    changes = []
    assert len(reference)==len(candidate)==60
    for old, new in zip(reference, candidate):
        identity = {k:v for k,v in old.items() if k not in ('8000','13000')}
        assert identity == {k:v for k,v in new.items() if k not in ('8000','13000')}
        for rate in ('8000','13000'):
            expected=old[rate].copy()
            actual=new[rate].copy()
            # Ramps never set a provisional press. Other waves contain the
            # intentionally changed grace countdown in the raw stream hash.
            identical = expected.pop('stream_sha256') == actual.pop('stream_sha256')
            assert identical == (old['wave']=='ramp'), (identity,rate)
            if old['wave']=='dip' and rate=='13000':
                # Only the inner release/repress pair can disappear. Require
                # both outer timestamps, native latch and traversal unchanged.
                for k in ('ledger_us','provisional_us'):
                    assert len(expected[k]) == 4
                    expected[k] = expected[k][::3]
                assert expected['nkro']==4
                expected['nkro']=2
                changes.append(dict(**identity,scan_hz=int(rate),reference=old[rate]['ledger_us'],
                                    candidate=actual['ledger_us']))
            assert expected == actual, (identity, rate, expected, actual)
    assert len(changes)==12
    return changes


if __name__ == '__main__':
    ref,a,old_hashes=run(4)
    # Frozen v0194 results from the original sensitivity replay, independent
    # of the refreshed candidate's output and the current script digest.
    pin='9282f8f39ab363b5baac5524f47e607094dffbe4c797ca105aedbb26b99db391'
    assert hashlib.sha256(json.dumps(a,sort_keys=True).encode()).hexdigest()==pin
    image,b,new_hashes=run(20)
    assert len(new_hashes)==120 and old_hashes==new_hashes
    changed=compare_rows(a,b)
    data=dict(reference=ref,candidate=image,script=digest(HERE/'sensitivity.py'),hardware=False,
              scenarios_per_image=len(b)*2,synthetic_scan_hz=[8000,13000],adc_hz=[8000,16000],
              modes=[0,1,2],phase_us=[0,40],reference_results_sha256=pin,
              reference_ledger_transition_count_changed=count_delta(a,'ledger_us'),
              ledger_transition_count_changed=count_delta(b,'ledger_us'),
              latch_transition_count_changed=count_delta(b,'latch_us'),
              reference_per_wave=summary(a),per_wave=summary(b),
              report_changes=changed,results=b)
    print({k:v for k,v in data.items() if k not in ('results','report_changes')})
    (HERE/'sensitivity.json').write_bytes((json.dumps(data,indent=2)+'\n').encode())
