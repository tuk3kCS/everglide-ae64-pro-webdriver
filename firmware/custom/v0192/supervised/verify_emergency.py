"""AE64 v0.19.2 offline emergency and interruption replay.

Only the pinned V1.0.4.0 readback (or its exact reproduction) is accepted.
NOR/ROM, clocks, ADC and PHY are host models. No hardware or HID. Faulty
applications exist only in Unicorn RAM and are never exported.
"""
from pathlib import Path
import json
import struct
import sys
import zlib

if __package__:
    from .verify_recovery import Boot, APP, STOP, SP, word, uc, reg, check_usb_persona
else:
    from verify_recovery import Boot, APP, STOP, SP, word, uc, reg, check_usb_persona

D=Path(__file__).resolve().parents[1]
FW=D.parents[1]
sys.path.insert(0,str(FW.parent/'docs/firmware-research/tools'))
import bench_v017_boot_validation as boot

if not __debug__:raise RuntimeError('Assertions must be enabled')
HEADER=4096
PIN='29dc1a39f1ee6c0cacde9a3f9f0d24e36cd147730ae9821ef90199ef5ac90a86'
BASE='f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81'
MARKER=0xa9b8c7d6

def cold(blob,active,backup,decision):
    m=boot.Recovery(blob,active,backup)
    before=m.backup()
    trace=m.handoff(HEADER)
    assert m.backup()==before
    assert bytes(m.cpu.mem_read(boot.FLASH,len(blob)))==blob
    if decision=='restore':
        assert m.erased==[(APP,boot.BANK)]
        assert m.programmed==[(APP+i,256) for i in range(0,boot.BANK,256)]
        assert m.active()==before
    elif decision=='marker':
        assert m.erased==[(APP,HEADER)] and not m.programmed
        assert m.active()==b'\xff'*HEADER+active[HEADER:].ljust(boot.BANK-HEADER,b'\xff')
    else:
        assert not m.erased and not m.programmed
        assert m.active()==active.ljust(boot.BANK,b'\xff')
    starts=decision in ('restore','active')
    assert trace['handoff_entered']==starts and trace['recovery_entered']!=starts
    assert int(trace['final_pc'],16)==(APP+HEADER if starts else boot.RECOVERY_BRANCH)
    return m

class Cuts(boot.Recovery):
    """Observe the NOR service boundary without replacing the pinned writer.

    One simulated power loss preserves a prefix of an individual erase or
    program operation. This is a selected failure model, not physical NOR.
    """
    def __init__(self,blob,active,backup,points):
        self.points=points
        self.snapshots={}
        super().__init__(blob,active,backup)

    def service(self,cpu,pc,size,user):
        if pc not in (boot.ERASE,boot.PROGRAM):
            return super().service(cpu,pc,size,user)
        a,n=(cpu.reg_read(r) for r in (reg.UC_RISCV_REG_A0,reg.UC_RISCV_REG_A1))
        cuts=self.points.get((pc,a),[])
        old=bytes(cpu.mem_read(a,n)) if cuts else None
        super().service(cpu,pc,size,user)
        for label,prefix in cuts:
            assert 0<prefix<=n and label not in self.snapshots
            current=bytearray(self.active())
            current[a-APP+prefix:a-APP+n]=old[prefix:]
            self.snapshots[label]=bytes(current)

def interruptions(blob,base,image):
    cuts={
        (boot.ERASE,APP):[('partial_first_sector_erase',2048),('first_sector_erased',4096)],
        (boot.ERASE,APP+HEADER):[('partial_payload_sector_erase',2096)],
        (boot.PROGRAM,APP):[('partial_header_page',80)],
        (boot.PROGRAM,APP+HEADER):[('partial_payload_page',87)],
        (boot.PROGRAM,APP+65536):[('after_64KiB_boundary',256)],
    }
    transfer=Cuts(blob,base,base,cuts)
    transfer.transfer(image)
    assert transfer.validate()==1 and transfer.active(len(image))==image
    assert transfer.backup()==base.ljust(boot.BANK,b'\xff')
    assert len(transfer.snapshots)==6
    result={}
    for label,partial in transfer.snapshots.items():
        cold(blob,partial,base,'restore')
        cold(blob,partial,boot.with_bad_crc(base),'recovery')
        result[label]=dict(valid_backup='restore',invalid_backup='recovery',active_hash=boot.sha(partial))
    # Interrupt a separate whole-bank restoration. Once all CRC-covered bytes
    # are copied a subsequent boot can accept them even before the tail.
    page=(len(base)-1)&~255
    points={(boot.ERASE,APP):[('restore_erase_partial',8192),('restore_erase_complete',boot.BANK)],
            (boot.PROGRAM,APP):[('restore_header_partial',48)],
            (boot.PROGRAM,APP+32768):[('restore_body_partial',127)],
            (boot.PROGRAM,APP+page):[('restore_crc_region_complete',256)]}
    restore=Cuts(blob,boot.with_bad_crc(image),base,points)
    assert restore.run(boot.STARTUP)==1 and restore.active()==restore.backup()
    assert len(restore.snapshots)==5
    for label,partial in restore.snapshots.items():
        outcome='active' if label=='restore_crc_region_complete' else 'restore'
        m=cold(blob,partial,base,outcome)
        assert m.active(len(base))==base
        result[label]=dict(next_start=outcome,active_hash=boot.sha(partial))
    return result

def banks(blob,base,image):
    bad,damaged=boot.with_bad_crc(image),boot.with_bad_crc(base)
    result={}
    for name,active,backup,decision in [
            ('valid_active_valid_backup',image,base,'active'),
            ('valid_active_invalid_backup',image,damaged,'active'),
            ('invalid_active_valid_backup',bad,base,'restore'),
            ('invalid_active_invalid_backup',bad,damaged,'recovery'),
            ('wrong_board_active',image[:4]+word(0x00300009)+image[8:],base,'restore'),
            ('blank_banks',b'',b'','recovery')]:
        cold(blob,active,backup,decision)
        result[name]=decision
    marker=cold(blob,word(MARKER)+image[4:],base,'marker')
    cold(blob,marker.active(),base,'restore')
    result['update_marker_then_cold_restart']=['header_erase_and_recovery','restore']
    return result

def startup_faults(data,syms):
    result={}
    for name in ('blank_uid','erased_uid','uid','crc','bottom','qol','revision','incomplete',
                 'reserved','timer','threshold_gap','unconfigured','dma','stuck','adc'):
        t=Boot(data,syms,fault=name)
        assert (t.selector,t.mode)==(1,1),name
        if name=='timer':assert t.cycles==32769
        check_usb_persona(t,False)
        result[name]=dict(selector=t.selector,mode=t.mode,reason=t.reason,timer_reads=t.cycles)
    for depth in [(20000,20000),(20000,55000),(55000,20000),(37000,37000),
                  (55000,37000),(37000,20000),(0,55000),(65535,65535)]:
        t=Boot(data,syms,depth=depth)
        assert (t.selector,t.mode)==(1,1)
        assert t.reason==(2 if depth==(20000,20000) else 3)
        check_usb_persona(t,False)
        result[str(depth)]=dict(selector=t.selector,mode=t.mode,reason=t.reason)
    # Repeat three cold sessions. The preference is still Managed USB after
    # the temporary override and no flash write was accepted by the fixture.
    for pref in (1,2):
        trace=[]
        for held in (False,True,False):
            t=Boot(data,syms,pref=pref,depth=(20000,20000) if held else (55000,55000))
            trace.append([t.selector,t.mode,t.reason])
        assert trace==[[pref,0,0],[1,1,2],[pref,0,0]]
        result[f'preference_{pref}']=trace
    return result

def observe_usb(t,code=0):
    seen=[]
    names=['gp_load_current','fn_load_current','main_rgb_load_current','stock_usb_initialize']
    def observe(m,pc,*_):
        seen.append(next(k for k in names if t.syms[k]==pc))
        if pc==t.syms['stock_usb_initialize']:
            # USB PHY/controller initialization return status is modeled.
            m.reg_write(reg.UC_RISCV_REG_A0,code)
            m.reg_write(reg.UC_RISCV_REG_PC,m.reg_read(reg.UC_RISCV_REG_RA))
    for n in names:
        pc=t.syms[n]
        t.m.hook_add(uc.UC_HOOK_CODE,observe,begin=pc,end=pc)
    return seen

def order(data,syms):
    rows={}
    for name,options in [('normal',{}),('default_factory',{'pref':1}),('forced',{'depth':(20000,20000)}),
                         ('uncertain',{'fault':'crc'})]:
        for status in (0,1):
            t=Boot(data,syms,**options)
            seen=observe_usb(t,status)
            t.run(APP+0x1177a,STOP,0,0xf300c000)
            init=['stock_usb_initialize']
            optional=['gp_load_current','fn_load_current','main_rgb_load_current']
            expected=(init if status else init+optional) if t.mode else optional+init
            assert seen==expected and t.read(reg.UC_RISCV_REG_A0)==status,(name,status,seen)
            assert t.m.mem_read(syms['board_power_on_safe_usb_selected'],1)[0]==t.selector
            rows[f'{name}_native_status_{status}']=seen
    # Re-run the whole native loader with cold BSS and a real calibration
    # header. Break at ADC setup, before the recovery sample interval.
    t=Boot(data,syms)
    t.m.mem_map(0,8192)
    t.run(APP+0x172a0)
    seen=observe_usb(t)
    t.m.ctl_flush_tb()
    t.run(APP+0x106b6,APP+0x15960)
    assert not seen
    assert t.m.mem_read(syms['board_power_on_safe_usb_selected'],1)==b'\0'
    assert t.m.mem_read(0x870e4+21*10+6,3)==bytes.fromhex('204e01')
    rows['before_adc']=seen
    return rows

def spin(t,pc,end,site,*args):
    """Injected self-loop must execute, not merely occur in an image."""
    visits=0
    def observe(m,address,*_):
        nonlocal visits
        visits+=1
        if visits==128:m.emu_stop()
    t.m.hook_add(uc.UC_HOOK_CODE,observe,begin=site,end=site)
    t.m.reg_write(reg.UC_RISCV_REG_SP,SP)
    t.m.reg_write(reg.UC_RISCV_REG_RA,STOP)
    for i,v in enumerate(args):t.m.reg_write(reg.UC_RISCV_REG_A0+i,v)
    t.m.ctl_flush_tb()
    t.m.emu_start(pc,end,count=2000000)
    assert visits==128 and t.read(reg.UC_RISCV_REG_PC)==site,(hex(site),visits)
    return visits

def stalls(blob,base,image,syms):
    results={}
    for label,site,phase,options in [
            ('application_entry',APP+HEADER,'entry',{}),
            ('profile_load',APP+0xd2ac,'load',{}),
            ('calibration_load',APP+0xd504,'load',{}),
            ('adc_setup',APP+0x15960,'load',{}),
            ('recovery_detector',syms['board_power_on_detect'],'detector',{}),
            ('after_detection_rgb',syms['ns_init'],'detector',{}),
            ('normal_optional_profile',syms['gp_load_current'],'usb',{}),
            ('factory_usb_init',APP+0x1347e,'usb',{'depth':(20000,20000)}),
            ('managed_usb_init',APP+0x1347e,'usb',{}),
            ('forced_after_usb_profile',syms['gp_load_current'],'late',{'fault':'crc'})]:
        fixture=bytearray(image)
        assert APP+HEADER<=site<=APP+len(image)-4 and site%2==0
        struct.pack_into('<I',fixture,site-APP,0x6f)
        struct.pack_into('<I',fixture,16,zlib.crc32(fixture[HEADER:]))
        fixture=bytes(fixture)
        assert fixture!=image
        # Execute the captured boot decision on two clean resets. Then run
        # the selected application slice with the same altered bytes.
        for attempt in range(2):
            cold(blob,fixture,base,'active')
        t=Boot(image,syms,**options)
        t.m.mem_write(APP,fixture)
        if phase=='entry':
            visits=spin(t,site,STOP,site)
        elif phase in ('load','detector'):
            t.m.mem_map(0,8192)
            t.run(APP+0x172a0)
            if phase=='detector':
                t.m.ctl_flush_tb()
                t.run(APP+0x106b6,APP+0x15960)
                # ADC hardware is already modeled by Boot.
                visits=spin(t,APP+0x106be,APP+0x106c2,site)
            else:
                visits=spin(t,APP+0x106b6,APP+0x106be,site)
            selector=t.m.mem_read(syms['board_power_on_safe_usb_selected'],1)[0]
            assert selector==(2 if label=='after_detection_rgb' else 0),(label,selector)
        else:
            if phase=='late':observe_usb(t)
            visits=spin(t,APP+0x1177a,STOP,site,0,0xf300c000)
            assert t.selector==(1 if options else 2)
        results[label]=dict(pc=hex(site),fixture_sha256=boot.sha(fixture),
                            boot_decisions=['active','active'],spin_visits=visits)
    return results


def check():
    manifest=json.loads((D/'build-manifest.json').read_bytes())
    image=(D/'AE64-Pro-v0.19.2.candidate').read_bytes()
    elf=(D/'AE64-Pro-v0.19.2.elf').read_bytes()
    baseline=(FW/manifest['base']).read_bytes()
    reference=FW/'stock firmware/ae64-pro-flash-80000000-8001ffff.bin'
    if not reference.exists():reference=FW/'bootloader/build/AE64-Pro-V1.0.4.0-bootloader.bin'
    blob=reference.read_bytes()
    assert boot.sha(blob)==boot.PINNED_BOOT==PIN and len(blob)==0x20000
    assert boot.sha(baseline)==manifest['base_sha256']==BASE
    assert boot.sha(image)==manifest['sha256'] and boot.sha(elf)==manifest['elf_sha256']
    offset,length,crc=struct.unpack_from('<3I',image,8)
    assert offset==HEADER and length==len(image)-HEADER and crc==zlib.crc32(image[offset:])
    syms=manifest['symbols']
    result=dict(sha256=boot.sha(image),elf_sha256=boot.sha(elf),boot_sha256=PIN,backup_sha256=BASE,
                hardware_verified=False,independent_valid_crc_recovery=False,
                scope='Pinned boot decision and selected application slices. Synthetic NOR, ADC, UID, timers and USB initialization status. Stalls are in-memory variants with repaired CRC.',
                selection=banks(blob,baseline,image),interrupted_operations=interruptions(blob,baseline,image),
                forced_keyboard=startup_faults(image,syms),startup_order=order(image,syms),
                injected_stalls=stalls(blob,baseline,image,syms))
    assert boot.sha((D/'AE64-Pro-v0.19.2.candidate').read_bytes())==result['sha256']
    return result

if __name__=='__main__':
    result=check()
    (D/'supervised/emergency-results.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf8')
    print('Pinned emergency replay passed for',result['sha256'])
