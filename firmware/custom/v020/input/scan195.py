"""Inline RV32 edits. Factory bytes and the full signed table are rechecked by verify_layout."""
from struct import pack,unpack_from

def offsets(stock):
    rows=[]
    for v in unpack_from('<126H',stock,0x1d5a0):
        if v==0xffff:
            rows.append(-1)
            continue
        bank,position,channel=v>>12,v>>8&15,v&255
        assert bank<2 and position<8 and channel<4
        rows.append(2*(32*bank+4*position+channel))
    assert sorted(i for i in rows if i>=0)==list(range(0,128,2))
    return rows

def word(n):return pack('<I',n)
def branch(rs,kind,pc,dest):
    d=dest-pc
    assert d%2==0 and -4096<=d<4096
    return word((d>>12&1)<<31|(d>>5&63)<<25|rs<<15|kind<<12|(d>>1&15)<<8|(d>>11&1)<<7|99)
def edits(stock,table,jal):
    def emit(pc,stop,body,label):
        assert len(body)<=stop-pc and len(body)%2==0
        return pc,stock[pc:stop].hex(),(body+b'\x01\x00'*((stop-pc-len(body))//2)).hex(),label
    # Replace scanner-local pointer only. Interrupt and setup paths still use
    # the original selector words. s2 is the column, s10 the current record.
    yield emit(0x7e08,0x7e10,word(((table+2048)&~4095)|0x7b7)+word((table&4095)<<20|0x78793),'scanner byte table')
    pc=0x7e5e
    b=branch(14,0,pc,0x8ac8)                   # beqz a4, next
    b+=stock[0x7e6c:0x7e6e]+bytes.fromhex('ca97') # lw a5,24(sp) / add a5,s2
    b+=word(0x78703)                           # lb a4,0(a5)
    b+=stock[0x7e74:0x7e78]+stock[0x7e7c:0x7e7e] # live performance limit
    b+=branch(14,4,pc+len(b),0x8ac8)           # bltz a4, next
    b+=bytes.fromhex('814a')+stock[0x7e9e:0x7ea0]+stock[0x7ea6:0x7eac] # li s5,0 / load ADC
    b+=jal(pc+len(b),0x7eac,0)
    yield emit(pc,0x7eac,b,'scanner select')
    # No per-column sp+24 write. Preserve all other cursor increments.
    b=stock[0x8aca:0x8ace]+stock[0x8ad2:0x8adc]
    pc=0x8ac8+len(b)
    delta=0x7e56-pc
    b+=word(int.from_bytes(branch(18,1,pc,pc+delta),'little')|14<<20)
    yield emit(0x8ac8,0x8ae0,b,'scanner next column')
    yield emit(0x8ae4,0x8ae8,word(0x01578793),'scanner next row')
    # Pure address materialization. Preserve the exact read/modify/write.
    # a3 is reloaded at +83f8, a2 is the original masked value.
    b=word(0xd2603)+stock[0x8a6e:0x8a70]+word(0xcd2023)+jal(0x8a62,0x83f8,0)
    yield emit(0x8a58,0x8a74,b,'release cursor')
