"""Replay identical ADC streams under alternate scan cadences, not a rate benchmark."""
from compare import Trace, load, adc_sample, CLOCK, APP, O, bit, key, digest, HERE
import json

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
    rows=[]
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
                        row[str(rate)]=dict(ledger_us=changes[0],latch_us=changes[1],provisional_us=changes[2],
                                            visits_without_adc=repeats,complete=trace.count['complete'],
                                            nkro=trace.count['nkro'],stream_sha256=trace.stream.hexdigest())
                    rows.append(row)
    assert m['sha256']==digest(path)
    return m['sha256'],rows

ref,a=run(4)
image,b=run(20)
assert a==b
delta=lambda key:sum(len(x['8000'][key])!=len(x['13000'][key]) for x in a)
summary={k:dict(cases=sum(x['wave']==k for x in a),nkro_count_changed=sum(
    x['wave']==k and x['8000']['nkro']!=x['13000']['nkro'] for x in a)) for k in sorted({x['wave'] for x in a})}
data=dict(reference=ref,candidate=image,script=digest(HERE/'sensitivity.py'),hardware=False,scenarios_per_image=len(a)*2,
          synthetic_scan_hz=[8000,13000],adc_hz=[8000,16000],modes=[0,1,2],phase_us=[0,40],
          ledger_transition_count_changed=delta('ledger_us'),latch_transition_count_changed=delta('latch_us'),
          per_wave=summary,results=a)
print({k:v for k,v in data.items() if k!='results'})
(HERE/'sensitivity.json').write_bytes((json.dumps(data,indent=2)+'\n').encode())
