"""Reproduce the append-only experimental patch; no hardware access or flashing."""
import argparse,hashlib,json,struct,subprocess,zlib
from pathlib import Path

STOCK_SHA='3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d'
BASE=0x80021000
APPEND=0x8003d000
ACTIVE_END=0x80060000
ACTIVE_CONTAINER_BYTES=ACTIVE_END-(BASE-4096)
PATCH_RAM=(0x8a960,0x8b960)
MIN_STATIC_HEADROOM=256
MAX_DIRECT_FRAME=1024
MAX_LINKED_CHAIN=2048
MAX_CALLBACK_CHAIN=2432
DEVELOPMENT_FEATURES=('adc-lookup','adc-filter','adc-observation','profile-cycle','adc-report-guard')
ENDGAME_FEATURES=('travel-math','input-concurrency','native-usb','timing','safe-mode')
ENDGAME_RELEASE_FEATURES=('travel-math','input-concurrency')
ENDGAME_BASELINE='6f1e2224f4616eb6e314b4ec18950fbf6e7fc37d6095829606268fb1a1f9b1da'
def sha(b):return hashlib.sha256(b).hexdigest()

def generate_adc_sensor_table(stock, destination):
    selectors=struct.unpack_from('<126H',stock,4096+0x1a638)
    inverse={}
    for slot,selector in enumerate(selectors):
        if selector==0xffff:continue
        bank,mux,channel=selector>>12,(selector>>8)&15,selector&255
        if bank>=2 or mux>=8 or channel>=4:raise ValueError('Factory ADC selector is out of range')
        index=bank*32+mux*4+channel
        if index in inverse:raise ValueError('Duplicate factory ADC selector')
        inverse[index]=slot
    if set(inverse)!=set(range(64)):raise ValueError('Incomplete factory ADC inventory')
    destination.write_text('.byte '+', '.join(str(inverse[i]) for i in range(64))+'\n',encoding='ascii')


def generate_safe_mode_references(stock, references_path, destination, fixed_pair_only=False):
    references=json.loads(references_path.read_bytes()) if references_path else []
    if not isinstance(references,list) or len(references)>64:
        raise ValueError('Safe Mode references must be an array of up to 64 measurements')
    selectors=struct.unpack_from('<126H',stock,4096+0x1a638)
    slots=set()
    rows=[]
    fields=('bottom','pressed_min','pressed_max','rest_min','rest_max','slot','status')
    for entry in references:
        if not isinstance(entry,dict) or set(entry)!=set(fields) or any(type(x) is not int for x in entry.values()):
            raise ValueError('Each Safe Mode reference needs the defined integer fields')
        bottom,pressed_min,pressed_max,rest_min,rest_max,slot,status=(entry[name] for name in fields)
        if (not 0<=slot<len(selectors) or selectors[slot]==0xffff or slot in slots or
                status!=1 or not 0<bottom<65535 or
                not 0<pressed_min<=pressed_max<65535 or not 0<rest_min<=rest_max<65535 or
                not (pressed_max<rest_min or rest_max<pressed_min)):
            raise ValueError('Invalid Safe Mode reference identity or overlapping ADC intervals')
        slots.add(slot)
        rows.append('    {'+', '.join(str(entry[name]) for name in fields)+'},\n')
    if fixed_pair_only and slots!={21,111}:
        raise ValueError('Fixed Esc + Space requires measured reference bands for slots 21 and 111')
    destination.write_text('static const struct power_on_reference power_on_references[] = {\n'+
                           (''.join(rows) or '    {0},\n')+
                           '};\nstatic const unsigned power_on_reference_count = '+str(len(rows))+';\n',
                           encoding='ascii')
    return len(rows)

def source_hashes(root):
    """Hash tracked build and test text independent of checkout line endings."""
    files=(*root.glob('*.py'),*root.glob('*.json'),*root.glob('*.cjs'),
           *(root/'include').glob('*.h'),*(root/'src').glob('*.c'),
           *(root/'board').glob('*.h'),*(root/'board').glob('*.c'),
           *(root/'board').glob('*.S'),*(root/'board').glob('*.ld'),*(root/'portable').glob('*.c'),*(root/'tests').glob('*.c'))
    return {file.relative_to(root).as_posix():sha(file.read_bytes().replace(b'\r\n',b'\n')) for file in sorted(set(files))}
def jal(pc,target,rd=1):
    d=target-pc
    if d%2 or not -(1<<20)<=d<(1<<20):raise ValueError('JAL out of range')
    w=((d>>20)&1)<<31|((d>>1)&0x3ff)<<21|((d>>11)&1)<<20|((d>>12)&255)<<12|rd<<7|0x6f
    return struct.pack('<I',w)
def lui_addi(register,value):
    high=(value+0x800)>>12;low=value-(high<<12)
    return struct.pack('<II',(high<<12)|(register<<7)|0x37,((low&4095)<<20)|(register<<15)|(register<<7)|0x13)
def runtime_tail(pc,target):
    # AUIPC t1; JALR x0, t1. Use the relocated instruction-RAM PC.
    delta=(target-pc+0x80000000)%0x100000000-0x80000000
    high=(delta+0x800)>>12
    low=delta-(high<<12)
    return struct.pack('<II',(high&0xfffff)<<12|0x317,(low&4095)<<20|0x30067)
def elf_read(path):
    b=path.read_bytes()
    if b[:6]!=bytes.fromhex('7f454c460101') or struct.unpack_from('<H',b,18)[0]!=243:raise ValueError('Expected RV32 LE ELF')
    h=struct.unpack_from('<16sHHIIIIIHHHHHH',b);off,entsize,count,names=h[6],h[11],h[12],h[13]
    s=[struct.unpack_from('<IIIIIIIIII',b,off+i*entsize) for i in range(count)]
    st=s[names];strings=b[st[4]:st[4]+st[5]]
    def name(table,n):return table[n:table.index(0,n)].decode()
    sections=[];symbols={}
    for x in s:
        n=name(strings,x[0]);sections.append({'name':n,'type':x[1],'flags':x[2],'address':x[3],'offset':x[4],'bytes':x[5]})
        if x[1]==2:
            linked=s[x[6]];table=b[linked[4]:linked[4]+linked[5]]
            for p in range(x[4],x[4]+x[5],16):
                sn,v,sz,info,other,ix=struct.unpack_from('<IIIBBH',b,p)
                if sn and ix:symbols[name(table,sn)]={'address':v,'bytes':sz,'section':ix}
    return b,sections,symbols

def direct_stack_frames(elf,sections,symbols):
    """Find immediate stack allocations in linked RV32IMAC function entries."""
    text=next(section for section in sections if section['name']=='.text')
    frames={}
    for name,symbol in symbols.items():
        if not symbol['bytes'] or not text['address']<=symbol['address']<text['address']+text['bytes']:continue
        start=text['offset']+symbol['address']-text['address']
        end=min(start+symbol['bytes'],text['offset']+text['bytes'])
        at=start;largest=0
        while at+2<=end:
            h=struct.unpack_from('<H',elf,at)[0]
            if h&3==3:
                if at+4>end:break
                inst=struct.unpack_from('<I',elf,at)[0]
                if inst&0xfffff==0x10113:
                    imm=inst>>20;largest=max(largest,4096-imm if imm&2048 else 0)
                at+=4
            else:
                if h&0xef83==0x6101:
                    imm=((h>>12&1)<<9)|((h>>6&1)<<4)|((h>>5&1)<<6)|((h>>3&3)<<7)|((h>>2&1)<<5)
                    largest=max(largest,1024-imm if imm&512 else 0)
                elif h&0xef83==0x0101:
                    imm=((h>>12&1)<<5)|(h>>2&31)
                    largest=max(largest,64-imm if imm&32 else 0)
                at+=2
        if largest:frames[name]=largest
    return dict(sorted(frames.items(),key=lambda item:(-item[1],item[0])))

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--zig',required=True,type=Path);p.add_argument('--stock',required=True,type=Path);p.add_argument('--out',required=True,type=Path)
    p.add_argument('--evaluator-opt',choices=('Os','O2','O3'),default='O2',
                   help='Optimization level for the physical evaluator translation unit only')
    p.add_argument('--stock-scanner',action='store_true',help='Leave the native scanner bytes unchanged for comparison')
    p.add_argument('--stock-rgb-encoder',action='store_true',help='Leave the native LED encoder unchanged for comparison')
    p.add_argument('--features',nargs='*',choices=DEVELOPMENT_FEATURES,default=DEVELOPMENT_FEATURES,
                   help='Build only the listed v0.16 changes for differential comparison')
    p.add_argument('--endgame-features',nargs='*',choices=ENDGAME_FEATURES,default=ENDGAME_RELEASE_FEATURES,
                   help='Select v0.17 features or pass an empty list to restore the v0.16 control image')
    p.add_argument('--safe-mode-references',type=Path,
                   help='Optional same-keyboard, physically measured cold-boot ADC bands')
    p.add_argument('--safe-mode-fixed-pair-only',action='store_true',
                   help='Recognize only the physically measured Esc + Space chord')
    p.add_argument('--safe-mode-reference-revision',type=int,default=0,
                   help='DeviceInfo patch number for revised fixed-pair reference bands')
    p.add_argument('--ep2-diagnostic',choices=('custom','factory'),
                   help='Build the v0.17.4 retirement diagnostic with the selected descriptor publisher')
    p.add_argument('--endgame-combined-candidate',action='store_true',
                   help='Build the full v0.17.5 Endgame candidate')
    p.add_argument('--qol-controls', action='store_true',
                   help='Build the v0.16.1.1 or v0.17.5.1 adjustable Safe Mode and mouse controls variant')
    p.add_argument('--recovery-v2',action='store_true',help='Require device-bound, two-start recovery proof')
    p.add_argument('--rgb-overlap',action='store_true',help='Beta only: simultaneous L19/L20 waves')
    p.add_argument('--usb-writeback-probe',action='store_true',
                   help='Build the separate deferred-writeback qualification image')
    p.add_argument('--native-endgame-rollback',action='store_true',
                   help='Retain Endgame input improvements with the native USB transport')
    a=p.parse_args();root=Path(__file__).resolve().parent;out=a.out.resolve();out.mkdir(parents=True,exist_ok=True)
    features=tuple(name for name in DEVELOPMENT_FEATURES if name in a.features)
    endgame=tuple(name for name in ENDGAME_FEATURES if name in a.endgame_features or
                  name=='input-concurrency' and 'native-usb' in a.endgame_features)
    dual_usb='native-usb' in endgame and 'safe-mode' in endgame
    v016_safe=endgame==('safe-mode',) and a.safe_mode_fixed_pair_only
    if a.qol_controls and (not (v016_safe or a.endgame_combined_candidate) or a.usb_writeback_probe or a.ep2_diagnostic):
        p.error('QoL controls require the v0.16.1 or the full v0.17.5 production configuration')
    if a.recovery_v2 and (not a.qol_controls or a.safe_mode_references):
        p.error('Recovery v2 requires QoL and uses only the device calibration, never compiled references')
    if a.rgb_overlap and not (a.recovery_v2 and a.endgame_combined_candidate):
        p.error('RGB overlap requires the full recovery v2 Endgame build')
    math_control='travel-math' not in endgame
    if a.usb_writeback_probe and not a.endgame_combined_candidate:
        p.error('The USB writeback probe requires the combined candidate configuration')
    if a.endgame_combined_candidate and (
            endgame!=('travel-math','input-concurrency','native-usb','safe-mode') or
            features!=DEVELOPMENT_FEATURES or a.stock_scanner or a.stock_rgb_encoder or
            a.evaluator_opt!='O2' or a.ep2_diagnostic or a.native_endgame_rollback or
            not a.safe_mode_fixed_pair_only or a.safe_mode_reference_revision!=5):
        p.error('The combined candidate requires the full input pipeline, Endgame features and fixed-pair revision 5')
    ep2_reference_revisions=(3,4) if a.ep2_diagnostic=='custom' else (3,)
    if a.ep2_diagnostic and (tuple(f for f in endgame if f!='travel-math')!=('input-concurrency','native-usb','safe-mode') or
                            not a.safe_mode_fixed_pair_only or a.safe_mode_reference_revision not in ep2_reference_revisions):
        p.error('EP2 diagnosis requires native USB, input concurrency and a supported fixed-pair reference revision')
    if a.native_endgame_rollback and (tuple(f for f in endgame if f!='travel-math')!=('input-concurrency','safe-mode') or
                                      not a.safe_mode_fixed_pair_only or a.safe_mode_reference_revision!=3):
        p.error('Endgame rollback requires input concurrency and fixed-pair revision 3')
    if dual_usb and (not a.safe_mode_fixed_pair_only or 'adc-report-guard' not in features):
        p.error('Managed USB recovery requires the measured fixed chord and the guarded native report consumer')
    if a.safe_mode_references and 'safe-mode' not in endgame:
        p.error('Measured references require the safe-mode feature')
    version_patch=a.safe_mode_reference_revision
    if not 0<=version_patch<=255 or (version_patch and not a.safe_mode_fixed_pair_only):
        p.error('Reference revision must fit one byte and apply to a fixed-pair build')
    variant=0 if features==DEVELOPMENT_FEATURES and not a.stock_scanner and not a.stock_rgb_encoder and a.evaluator_opt=='O2' else (
        1+sum(1<<i for i,feature in enumerate(DEVELOPMENT_FEATURES) if feature in features))
    version_minor=17 if endgame else 16
    if endgame and (variant or endgame!=ENDGAME_RELEASE_FEATURES):
        variant=(0x80 if variant else 0)+1+sum(1<<i for i,feature in enumerate(ENDGAME_FEATURES) if feature in endgame)
    if a.safe_mode_fixed_pair_only:
        if v016_safe:
            if variant!=17 or version_patch not in (0,1):
                p.error('v0.16.1 requires the complete v0.16 input pipeline and fixed-pair revision 1')
            version_minor,version_patch,variant=16,1,0
        elif variant in ((23,24) if dual_usb else (19,20) if a.native_endgame_rollback else (18,)):
            variant|=0x20
        else:
            p.error('Fixed pair mode requires measured references and the native qualification or managed recovery features')
        if not a.safe_mode_references and not a.recovery_v2:
            p.error('Fixed pair mode requires the measured Esc + Space references')
    if a.ep2_diagnostic=='factory':
        variant=59 if math_control else 57
    elif a.ep2_diagnostic=='custom' and a.safe_mode_reference_revision==4:
        variant=60 if math_control else 58
    if a.ep2_diagnostic:
        version_patch=4
    if a.endgame_combined_candidate:
        version_patch,variant=5,64 if a.usb_writeback_probe else 63
        if a.usb_writeback_probe:
            a.ep2_diagnostic='custom'
    if a.qol_controls:
        variant=1
    if a.recovery_v2:
        version_patch,variant=(2,0) if v016_safe else (6,0) if a.rgb_overlap else (5,2)
    stock=a.stock.read_bytes()
    if sha(stock)!=STOCK_SHA:raise ValueError('Only the pinned stock v0.1.0.0 binary is supported')
    if struct.unpack_from('<IIIII',stock)!=(0xbeaf5aa5,0x0030000a,0x1000,len(stock)-4096,zlib.crc32(stock[4096:])):raise ValueError('Invalid stock container')
    zig=str(a.zig.resolve());elf=out/'ae64-xinput-experimental.elf'
    compiler_version=subprocess.check_output([zig,'version'],text=True).strip()
    if compiler_version!='0.17.0':raise ValueError('Use the pinned Zig 0.17.0 toolchain')
    sources=[*(root/'src').glob('*.c'),root/'board/board_port.c',root/'board/fn_storage.c',root/'board/gp_storage.c',root/'board/runtime.c',root/'board/trampolines.S']
    if not a.stock_scanner:
        sources.append(root/'board/scanner_math.S')
    if not a.stock_rgb_encoder:
        sources.append(root/'board/led_encode.S')
    if 'adc-lookup' in features:
        generate_adc_sensor_table(stock,out/'adc_sensor_table.inc')
        sources.append(root/'board/adc_lookup.S')
    if 'adc-observation' in features:
        sources.append(root/'board/adc_observation.S')
    if 'profile-cycle' in features:
        sources.append(root/'board/profile_cycle.S')
    if 'adc-report-guard' in features and ('native-usb' not in endgame or dual_usb):
        sources.append(root/'board/adc_report_consumer.S')
    if 'travel-math' in endgame:
        sources.append(root/'board/endgame_travel_math.S')
    if 'native-usb' in endgame:
        sources.extend((root/'board/native_usb_transport.c',root/'board/native_usb_push_nkro.S'))
    if dual_usb:
        sources.append(root/'board/native_usb_boot_switch.S')
    if 'safe-mode' in endgame:
        reference_count=generate_safe_mode_references(stock,a.safe_mode_references,out/'power_on_references.inc',
                                                       a.safe_mode_fixed_pair_only and not a.recovery_v2)
        sources.extend(root/'board'/name for name in ('power_on_startup.S','power_on_safe_mode.c',
                                                       'power_on_keymap.c','power_on_sensor.c'))
    if a.qol_controls:
        sources.append(root/'board/qol_settings.c')
    if a.recovery_v2 and stock[0xe74a:0xe754]!=bytes.fromhex('b70710f42947d8cffdbf'):
        raise ValueError('Factory PPOR reset tail mismatch')
    if a.recovery_v2:
        sources.append(root/'board/recovery.c')
    if a.rgb_overlap:
        sources.append(root/'board/rgb_overlap.c')
    commands=[];objects=[]
    for source in sources:
        obj=out/(source.stem+'.o')
        optimization='-'+a.evaluator_opt if source.name=='ae64_gamepad_physical.c' else '-Os'
        command=[zig,'cc','-target','riscv32-freestanding-none','-mcpu=generic_rv32+m+a+c','-mabi=ilp32','-ffreestanding','-fno-builtin','-fno-stack-protector','-ffunction-sections','-fdata-sections','-msmall-data-limit=0','-mno-relax',optimization,'-Wall','-Wextra','-Werror','-I',str(root/'include'),'-c',str(source),'-o',str(obj)]
        if a.ep2_diagnostic:
            command.append('-DAE64_EP2_DIAGNOSTIC')
        if a.qol_controls:
            command.append('-DAE64_QOL_CONTROLS')
        if a.recovery_v2:
            command.append('-DAE64_RECOVERY_V2')
        if a.usb_writeback_probe and source.name=='native_usb_transport.c':
            command.append('-DAE64_USB_DEFERRED_PROBE')
        if a.ep2_diagnostic=='factory' and source.name=='native_usb_transport.c':
            command.extend(('-DAE64_EP2_FACTORY_BUILDER','-DAE64_DUAL_USB'))
        if source.name in ('adc_lookup.S','power_on_safe_mode.c'):
            command.extend(('-I',str(out)))
        if source.name=='power_on_safe_mode.c' and a.safe_mode_fixed_pair_only:
            command.append('-DAE64_POWER_ON_FIXED_PAIR_ONLY')
        if source.name in ('power_on_safe_mode.c','recovery.c') and dual_usb:
            command.append('-DAE64_DUAL_USB')
        if source.name=='board_port.c':
            command.append(f'-DAE64_V016_VARIANT={variant}')
            if dual_usb:command.append('-DAE64_DUAL_USB')
            if version_patch:command.append(f'-DAE64_CUSTOM_PATCH={version_patch}')
            if endgame:command.append(f'-DAE64_CUSTOM_MINOR={version_minor}')
            if 'input-concurrency' in endgame:command.append('-DAE64_INPUT_CONCURRENCY')
            if 'native-usb' in endgame:command.append('-DAE64_NATIVE_USB')
            if 'timing' in endgame:command.append('-DAE64_ENDGAME_TIMING')
            if 'safe-mode' in endgame:command.append('-DAE64_POWER_ON_SAFE_MODE')
            if 'adc-observation' in features:command.append('-DAE64_ADC_OBSERVATION')
            if 'profile-cycle' in features:command.append('-DAE64_PROFILE_CYCLE')
        subprocess.run(command,check=True);commands.append(command);objects.append(obj)
    relocated={}
    if 'adc-filter' in features:
        obj=out/'adc_filter.o'
        command=[zig,'cc','-target','riscv32-freestanding-none','-mcpu=generic_rv32+m+a+c',
                 '-mabi=ilp32','-mno-relax','-c',str(root/'board/adc_filter.S'),'-o',str(obj)]
        subprocess.run(command,check=True);commands.append(command)
        data,layout,_=elf_read(obj)
        if any(s['type'] in (4,9) and s['name'].endswith(
                ('.ae64_adc_filter_only','.ae64_adc_compare','.ae64_adc_update')) for s in layout):
            raise ValueError('ADC instruction-RAM window has unresolved relocations')
        relocated={s['name']:data[s['offset']:s['offset']+s['bytes']]
                   for s in layout if s['name'].startswith('.ae64_adc_')}
    command=[zig,'build-exe','-target','riscv32-freestanding-none','-mcpu','generic_rv32+m+a+c','-O','ReleaseSmall','-fno-strip','-fentry=board_usb_initialize','--gc-sections','-T',str(root/'board/memory.ld'),'-femit-bin='+str(elf),*[str(x) for x in objects]]
    subprocess.run(command,check=True);commands.append(command)
    e,sections,symbols=elf_read(elf)
    relocations=[x for x in sections if x['type'] in (4,9) and x['bytes']]
    if relocations:raise ValueError('Unresolved relocation section')
    payload=bytearray(stock[4096:]);original_length=len(payload);payload.extend(b'\xff'*(APPEND-BASE-len(payload)))
    for s in sections:
        if not s['flags']&2 or not s['bytes']:continue
        if s['type']==8:
            if not PATCH_RAM[0]<=s['address']<s['address']+s['bytes']<=PATCH_RAM[1]:raise ValueError('BSS outside reserved heap')
            continue
        if s['name'] not in ('.text','.rodata') or not APPEND<=s['address']<s['address']+s['bytes']<=ACTIVE_END:
            raise ValueError('Unsupported allocated section or patch outside the captured application bank')
        i=s['address']-BASE;end=i+s['bytes']
        if len(payload)<end:payload.extend(b'\xff'*(end-len(payload)))
        payload[i:end]=e[s['offset']:s['offset']+s['bytes']]
    patches=[]
    def patch(offset,expected,replacement,reason):
        if payload[offset:offset+len(expected)]!=expected:raise ValueError('Stock signature mismatch '+hex(offset))
        if len(expected)!=len(replacement):raise ValueError('Patch changes original length')
        payload[offset:offset+len(expected)]=replacement
        patches.append({'payload_offset':hex(offset),'container_offset':hex(offset+4096),'before':expected.hex(),'after':replacement.hex(),'reason':reason})
    def hook(offset,signature,symbol,rd=1):patch(offset,bytes.fromhex(signature),jal(BASE+offset,symbols[symbol]['address'],rd),symbol)
    if not a.stock_scanner:
        # Reuse the incremented record pointer in s11. Keep both native branch destinations.
        patch(0x5fd0,bytes.fromhex('130780043387e40292473e97'),bytes.fromhex('03a70d00058be308074a31a0'),
              'native scanner record pointer and enable test')
        hook(0x638a,'37d70380','scanner_math_positive_guard',0)
    if a.rgb_overlap:
        hook(0x9c78,'ef927ff6','endgame_rgb_ripple',0)
        hook(0x9f52,'ef92dfc8','endgame_rgb_ripple',0)
    hook(0xa594,'ef90707d','board_fn_render_hook')
    if not a.stock_rgb_encoder:
        hook(0xa4f0,'b316e800','board_led_encode',0)
    if 'adc-lookup' in features:
        hook(0x5d8a,'b7b70380','board_adc_lookup',0)
    if 'adc-observation' in features:
        for off, signature, name in (
            (0x16e,'17530280e702a3ab','board_adc_observe_enter'),
            (0x230,'17530280670043a3','board_adc_observe_publish'),
        ):
            patch(off,bytes.fromhex(signature),runtime_tail(off-0x4a,symbols[name]['address']),name)
        hook(0x6cc6,'0357e103','board_adc_observe_traversal',0)
    if 'profile-cycle' in features:
        hook(0xd8b4,'efd05fc1','board_profile_deferred')
        hook(0x6bf4,'efe07ffa','board_profile_scan_release')
        patch(0x17994,bytes.fromhex('a64f0280'),struct.pack('<I',symbols['board_profile_cycle']['address']),
              'board_profile_cycle')
    if 'adc-report-guard' in features and 'native-usb' not in endgame:
        hook(0x5e58,'ef50900e','board_adc_report_consumer')
        hook(0xbac6,'eff0bfc7','board_adc_report_consumer')
    endgame_rules=json.loads((root/'flash-safety-policy.json').read_text(encoding='utf-8'))['endgame_patches']
    for rule in endgame_rules:
        if rule['feature'] not in endgame:continue
        offset=int(rule['offset'],16)
        before=bytes.fromhex(rule['stock'])
        if a.qol_controls and offset==0x55a4:
            continue
        if dual_usb and rule['feature']=='native-usb':
            if 'dual_jal' in rule:
                patch(offset,before,jal(BASE+offset,symbols[rule['dual_jal']]['address'],rule.get('dual_rd',1)),
                      rule['dual_jal'])
            elif not rule.get('dual_stock'):
                raise ValueError(f'Dual USB policy missing route at {offset:#x}')
            continue
        if 'jal' in rule:
            after=jal(BASE+offset,symbols[rule['jal']]['address'],rule['rd'])+bytes.fromhex(rule.get('pad',''))
        else:
            after=bytes.fromhex(rule['literal'])
        patch(offset,before,after,rule.get('jal',rule.get('reason',rule['feature'])))
    if a.qol_controls:
        qol_rule=json.loads((root/'flash-safety-policy.json').read_text(encoding='utf-8'))['qol_mouse_patch']
        hook(int(qol_rule['offset'],16),qol_rule['stock'],qol_rule['dual_jal'] if dual_usb else qol_rule['jal'])
    if a.ep2_diagnostic=='factory':
        hook(0xefb2,'ef405067','board_native_ep2_factory_prime')
    if relocated:
        policy=json.loads((root/'flash-safety-policy.json').read_text(encoding='utf-8'))
        rules=[r for r in policy['patches'] if r.get('feature')=='adc-filter']
        if {r['source_section'] for r in rules}!=relocated.keys():raise ValueError('Incomplete ADC window layout')
        for rule in rules:
            replacement=relocated[rule['source_section']]
            if replacement!=bytes.fromhex(rule['literal']):raise ValueError('ADC window differs from its audited bytecode')
            patch(int(rule['offset'],16),bytes.fromhex(rule['stock']),replacement,rule['source_section'])
    hook(0xae5e,'ef827fd9','board_fn_load_hook',0)
    hook(0xaf9a,'ef825fc7','board_fn_save_hook',0)
    hook(0xb562,'eff0bfd3','board_rgb_save_shared')
    hook(0x6e08,'eff06f8c','board_scan_hook')
    hook(0x6e20,'efe02ff9','board_key_process_hook')
    hook(0x46ee,'9307c5ff','board_keyboard_press_hook',0)
    hook(0x484a,'eff24fbc','board_keyboard_release_hook',0)
    hook(0x5b28,'efe26f8e','board_advanced_key_hook',0)
    patch(0x560c,bytes.fromhex('3307e5037297269703570700'),bytes.fromhex('03d706001377070805cb21a0'),
          'native first-pass record pointer and event-bit test')
    patch(0x56ac,bytes.fromhex('b387ec0282566689850c'),bytes.fromhex('82566689850c1c4021a0'),
          'native ordinary-pass record pointer and preserved traversal setup')
    hook(0x56c4,'b307e902','board_key_context_active_trampoline')
    hook(0x5744,'03c5cd03','board_timed_context_active_trampoline')
    hook(0x57f4,'83d90700','board_key_action_trampoline')
    hook(0x56e2,'631b070e','board_key_dispatch_trampoline')
    hook(0x58dc,'efe0dfe9','board_key_press_action')
    hook(0x59ba,'930a8004','board_key_release_trampoline')
    hook(0x5aa2,'efe07fe9','board_fn_release_trampoline')
    hook(0x4f1e,'eff0df95','board_native_socd_release')
    hook(0xc8ac,'ef70efbc','board_advanced_config_copy')
    hook(0x4938,'eff26fad','board_keyboard_reset_hook',0)
    hook(0x5b16,'eff04fba','board_socd_hook')
    if payload[0x5aa6:0x5ab0]!=bytes.fromhex('0545efe0dfadeff08fe5'):
        raise ValueError('Stock Fn-release cleanup sequence mismatch')
    hook(0xb7e6,'ef702043','board_keyboard_boot_timeout')
    hook(0xb80e,'ef70a040','board_keyboard_ep2_timeout')
    hook(0xeb36,'ef00e07a','board_keyboard_write')
    hook(0xeb5c,'ef008078','board_keyboard_write')
    for offset in (0x1bc04,0x1bc0c):
        patch(offset,bytes.fromhex('b8f90280'),struct.pack('<I',symbols['board_keyboard_complete']['address']),'board_keyboard_complete')
    hook(0x6e60,'efe04fd9','board_schedule_hook')
    hook(0xea70,'ef10f036','board_usb_initialize')
    hook(0xd776,'ef628fc9','board_dispatch_hook',0)
    hook(0xf752,'ef42cfc8','board_ep0_hook',0)
    patch(0x19754,struct.pack('<I',0x8002da42),struct.pack('<I',symbols['board_device_info']['address']),'extend the native DeviceInfo reply')
    for off,symbol in [(0x19f84,'board_device_descriptor'),(0x19f88,'board_configuration'),(0x19f90,'board_other_speed')]:
        patch(off,stock[off+4096:off+4100],struct.pack('<I',symbols[symbol]['address']),symbol)
    # Shrink the native heap [0x87964,0x8b964) to [0x87964,0x8a960).
    # Instructions loading its begin pointer at 0x10670/0x10678 stay untouched.
    replacement=lui_addi(11,0x8a960)
    patch(0x1066c,bytes.fromhex('b7c50800'),replacement[:4],'reserve patch state: heap end upper immediate')
    patch(0x10674,bytes.fromhex('93854596'),replacement[4:],'reserve patch state: heap end lower immediate')
    patch(0x1bc80,bytes.fromhex('0200'),bytes.fromhex('0d01'),'custom bcdDevice 0x010D; keyboard-only persona uses 0x010E')
    # Original startup copies/helpers and all original offsets are retained.
    if payload[0x1be98:0x1bff8]!=stock[0x1ce98:0x1cff8]:raise ValueError('Startup flash helpers changed')
    payload.extend(b'\xff'*(-len(payload)%8))
    if BASE+len(payload)>ACTIVE_END:raise ValueError('Padded image crosses the active bank')
    reserved_used=symbols['__state_end']['address']-PATCH_RAM[0]
    frames=direct_stack_frames(e,sections,symbols)
    from audit_stack import linked_stack
    stack=linked_stack(e,sections,symbols,frames,stock=stock,ep2_diagnostic=bool(a.ep2_diagnostic))
    callback_stack=stack['callback_expanded']
    if callback_stack['unmatched_expected_sites']:
        raise ValueError('Linked callback layout changed: '+str(callback_stack['unmatched_expected_sites']))
    if callback_stack['largest_bytes']>MAX_CALLBACK_CHAIN:
        raise ValueError('Linked custom callback stack chain budget exceeded')
    if 4096-reserved_used<MIN_STATIC_HEADROOM:raise ValueError('Static RAM headroom budget exceeded')
    if max(frames.values())>MAX_DIRECT_FRAME:raise ValueError('Direct stack frame budget exceeded')
    if stack['largest_bytes']>MAX_LINKED_CHAIN:raise ValueError('Linked custom stack chain budget exceeded')
    header=bytearray(stock[:4096]);struct.pack_into('<II',header,12,len(payload),zlib.crc32(payload))
    scanner_suffix='-stock-scanner' if a.stock_scanner else ''
    encoder_suffix='-stock-rgb' if a.stock_rgb_encoder else ''
    release='v0.17-endgame' if endgame else 'v0.16'
    feature_suffix='' if variant==0 else '-' + ('-'.join(endgame or features) or 'control')
    name='v0.17-endgame' if endgame else 'v0.16-input-pipeline'
    if endgame==('travel-math','input-concurrency','native-usb') and variant==8:
        name='v0.17-endgame-managed-usb';release=name;feature_suffix=''
    if endgame==('travel-math','safe-mode') and variant==18:
        name='v0.17-power-on-safe-mode';release=name;feature_suffix=''
        if reference_count:
            name+='-measured'
    if a.safe_mode_fixed_pair_only:
        name='v0.17-esc-space-safe-mode';release=name;feature_suffix=''
        if version_patch:
            name+=f'-r{version_patch}';release=name
    if dual_usb:
        name='v0.17-endgame-managed-usb-safe-mode';release=name;feature_suffix=''
        if 'travel-math' not in endgame:
            name+='-math-control'
    if v016_safe:
        name='v0.16.1-safe-mode';release=name;feature_suffix=''
    if a.ep2_diagnostic:
        name=f'v0.17.4-ep2-{a.ep2_diagnostic}';release=name;feature_suffix=''
        if a.safe_mode_reference_revision==4:
            name+='-r4';release=name
    if a.native_endgame_rollback:
        name='v0.17.3-native-usb-rollback';release=name;feature_suffix=''
    if math_control and (a.ep2_diagnostic or a.native_endgame_rollback):
        name+='-math-control';release=name
    if a.endgame_combined_candidate:
        name='v0.17.5-Endgame'+('-USB-writeback-probe' if a.usb_writeback_probe else '');release=name
    if a.qol_controls:
        name='v0.16.1.1-Safe-Mode' if v016_safe else 'v0.17.5.1-Endgame'
        release=name
    if a.recovery_v2:
        release=name='v0.16.2-Safe-Mode' if v016_safe else 'v0.17.6-beta' if a.rgb_overlap else 'v0.17.5.2-Endgame'
    binary=out/f'AE64-Pro-{name}{feature_suffix}{scanner_suffix}{encoder_suffix}.candidate';binary.write_bytes(header+payload)
    result={'status':'DEBUG_BUILD_HARDWARE_VALIDATION_PENDING','version':f'0.{version_minor}.{version_patch}.{variant}','release_name':release,'evaluator_optimization':a.evaluator_opt,'flash_approved':False,'stock_sha256':STOCK_SHA,'image':binary.name,'image_bytes':binary.stat().st_size,'image_sha256':sha(binary.read_bytes()),'payload_bytes':len(payload),'payload_crc32':f'{zlib.crc32(payload):08x}','original_payload_bytes':original_length,'append_vma':hex(APPEND),'reserved_ram':[hex(0x8a960),hex(0x8b960)],'sections':sections,'symbols':symbols,'patches':patches,'build_command':command,'compiler_version':compiler_version,'verified':{'host_tests':False,'hardware_boot':False,'windows_xinput':False,'bootloader_acceptance':False,'flashed':False}}
    result['build_commands']=commands
    result['native_scanner']='factory' if a.stock_scanner else 'record-pointer+positive-finite'
    result['native_rgb_encoder']='factory' if a.stock_rgb_encoder else 'lut4'
    result['development_features']=list(features)
    result['endgame_features']=list(endgame)
    if a.qol_controls:
        result['qol_controls']=2 if a.recovery_v2 else 1
    if a.rgb_overlap:result['rgb_overlap']=True
    if a.endgame_combined_candidate:
        result['build_profile']='combined-usb-probe' if a.usb_writeback_probe else 'combined-production'
    if a.ep2_diagnostic:
        result['ep2_diagnostic']={'publisher':a.ep2_diagnostic,'trace_schema':2,'snapshot_bytes':symbols['ep2_trace']['bytes'],
                                  'replaced_config_workspace_bytes':412,'qualification':'offline only'}
        if a.usb_writeback_probe:
            result['ep2_diagnostic']['deferred_writeback_probe']=True
    if 'safe-mode' in endgame:
        result['power_on_safe_mode']={'reference_count':reference_count,
            'reference_input_sha256':sha(a.safe_mode_references.read_bytes()) if a.safe_mode_references else None}
        if a.safe_mode_fixed_pair_only:
            result['power_on_safe_mode']['fixed_pair_only']=True
        if dual_usb:
            result['power_on_safe_mode']['requires_released_pair']=True
    result['endgame_baseline_sha256']=ENDGAME_BASELINE
    result['heap']={'original_begin':'0x87964','original_end':'0x8b964','new_end':'0x8a960','remaining_bytes':0x8a960-0x87964,'reserved_bytes':0x8b964-0x8a960}
    result['logical_program_range']=[BASE,BASE+len(payload)]
    result['active_container_range']=[BASE-4096,BASE-4096+len(header)+len(payload)]
    result['elf_sha256']=sha(e)
    result['source_sha256']=source_hashes(root)
    result['memory']={
        'section_bytes':{name:sum(s['bytes'] for s in sections if s['name']==name) for name in ('.text','.rodata','.data','.bss')},
        'reservation_used_bytes':reserved_used,'reservation_remaining_bytes':4096-reserved_used,
        'structure_bytes':{label:symbols[symbol]['bytes'] for label,symbol in
                           [('board_state','state'),('fn_storage','fn_colors'),('fn_rgb_context','fn_protocol'),
                            ('config_workspace','config_upload'),('ep2_trace','ep2_trace')] if symbol in symbols},
        'direct_stack_frame_bytes':frames,
        'linked_known_custom_stack':stack,
        'budgets':{'minimum_static_headroom_bytes':MIN_STATIC_HEADROOM,'direct_frame_bytes':MAX_DIRECT_FRAME,
                   'linked_known_custom_chain_bytes':MAX_LINKED_CHAIN,'callback_chain_bytes':MAX_CALLBACK_CHAIN,
                   'absolute_container_bytes':ACTIVE_CONTAINER_BYTES,
                   'candidate_container_bytes':ACTIVE_CONTAINER_BYTES},
    }
    (out/'build-manifest.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf8')
    print('Linked and packaged experimental image:',binary)
    print('Bytes:',binary.stat().st_size,'SHA256:',result['image_sha256'])
if __name__=='__main__':main()
