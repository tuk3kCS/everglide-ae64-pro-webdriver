"""Deterministic full-path stress. Do not equate scratch composition to host delivery."""
from replay import *
def stress(dz,seed,n=1024):
    init(dz)
    rng=random.Random(seed)
    counts=dict(frames=0,partial=0,holds=0,wrong=0,releases=0,latched_frames=0,empty_scratch=0)
    first=[]
    prev=[26000,26000]
    for j in range(n):
        keys=rng.choice(((O,),(I,),(O,I),(),(O,),(I,)))
        target=[rng.randint(15600,17400) if k in keys else 26000 for k in (O,I)]
        ramp=rng.choice([1,2,4,8,14,20])
        settle=36 if not keys else 30
        for r in range(1,ramp+settle+1):
            raw=[start+(stop-start)*min(r,ramp)//ramp+rng.randint(-24,24) for start,stop in zip(prev,target)]
            counts['partial']+=int(step(*raw))
            counts['frames']+=1
            if b.get(f['held_keys'],8):
                counts['latched_frames']+=1
                if not any(b.read(REPORT+10,16)):counts['empty_scratch']+=1
        prev=target
        counts['holds' if keys else 'releases']+=1
        if ((submissions[-1] if submissions else v.image([]))!=v.image(keys)
            or sorted(b.ledger())!=sorted(x.ledger(k,v.CODES[k]) for k in keys)
            or b.get(f['held_keys'],8)!=sum(bit(k) for k in keys)
            or any(bool(b.get(key(k)+8)&1)!=(k in keys) for k in (I,O))):
            counts['wrong']+=1
            if len(first)<3:first.append(dict(j=j,keys=keys,O=snap(O),I=snap(I)))
    return dict(dz=dz,seed=seed,first=first,**counts)
if __name__=='__main__':
    data=dict(image=h,hardware=False,runs=[stress(dz,1922300+dz) for dz in (200,0)])
    print(json.dumps(data))
    assert not any(t['wrong'] for t in data['runs'])
