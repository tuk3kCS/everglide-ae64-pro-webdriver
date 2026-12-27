"""Run driver round trips through the linked 013 USB queues. No physical USB."""
from pathlib import Path
import sys,json,hashlib,subprocess
D=Path(__file__).resolve().parent
sys.path.insert(0,str(D/'led'))
import verify_led as led

def replay():
    led.bind(led.DEFAULT)
    symbols=led.sym
    board=led.Board()
    b=board
    b.m.mem_write(symbols['board_power_on_safe_usb_selected'],b'\x02')
    # Set travel ceilings on all 126 slots in synthetic RAM.
    for i in range(126):b.put(0x870e4+10*i+2,4000,2)
    writes=[]
    def erase(addr,n,_):
        assert addr==0x800b2000 and n==8192,(hex(addr),n)
        b.m.mem_write(addr,b'\xff'*n)
        writes.append([addr,n])
    def program(addr,n,src):
        assert 0x800b2000<=addr<addr+n<=0x800b4000
        assert b.m.mem_read(addr,n)==b'\xff'*n
        b.m.mem_write(addr,bytes(b.m.mem_read(src,n)))
        writes.append([addr,n])
    for off,fn in [(0x1969e,lambda *_:None),(0x15900,erase),(0x1592a,program)]:
        b.platform(led.APP+off,fn)
    # Let the factory register interface 3 and its endpoints. Stub the
    # physical controller attach call only, then run the two EP0 probes.
    b.platform(symbols['stock_usb_initialize'],lambda *_:None)
    b.put(0x91a74,3,1)
    b.call(symbols['board_usb_initialize'],0,0xf300c000,symbols['stock_usb_event'])
    assert b.get(0x91a74,1)==4
    assert b.get(0x91abc)==symbols['in_complete'] and b.get(0x91b7c)==symbols['out_complete']
    for setup,length,signature in [
        ('8006ee0309041200',18,b'M\x00S\x00F\x00T\x00'),
        ('c020000004002800',40,b'XUSB10')]:
        b.m.mem_write(0x91000,bytes.fromhex(setup))
        b.call(led.APP+0x125f2,0,0x91000,0x91010,0x91014)
        assert b.m.reg_read(led.UC_RISCV_REG_A0)==1 and b.get(0x91014)==length
        assert signature in b.m.mem_read(b.get(0x91010),length)
    b.start_usb()
    def get(name):
        b.call(symbols[name],0)
        return b.m.reg_read(led.UC_RISCV_REG_A0)
    def descriptor(p):
        return bytes(b.m.mem_read(p,b.get(p+2,2)))
    config=descriptor(get('board_configuration'))
    assert len(config)==131 and config[4]==4 and config[91:99]==bytes.fromhex('0904030002ff5d01')
    assert config[-14:]==bytes.fromhex('0705850320000107050503200001')
    assert descriptor(get('board_other_speed'))[2:]==config[2:]
    count=0
    with subprocess.Popen(['node',D/'driver.cjs'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,cwd=D.parents[2]) as proc:
        for line in proc.stdout:
            if line.strip()=='factory':
                b.m.mem_write(symbols['board_power_on_safe_usb_selected'],b'\x01')
                b.call(symbols['board_usb_initialize'],0,0xf300c000,0)
                reply=b'\x01'
            elif line.strip()=='reload':
                b.call(led.APP+0xd2ac)
                reply=b'\x01'
            else:
                request=bytes.fromhex(line.strip())
                assert len(request)<=64 and request[0] not in (8,9)
                reply=b.request(request)
                count+=1
            proc.stdin.write(reply.hex()+'\n');proc.stdin.flush()
        assert proc.wait()==0
    assert count>=35 and writes
    digest=hashlib.sha256(led.DEFAULT.with_suffix('.candidate').read_bytes()).hexdigest()
    print('Driver replay passed',digest,count,'requests',len(writes),'modeled flash operations')
    return dict(sha256=digest,requests=count,flash_operations=writes)
if __name__=='__main__':
    result=replay()
    (D/'driver-verification.json').write_text(json.dumps(result,indent=2)+'\n')
