"""Read-only audit. No imports from patch generators. RV32IMAC/ILP32."""
import hashlib,io,json,struct,zlib
from pathlib import Path
from elftools.elf.elffile import ELFFile
from capstone import Cs,CS_ARCH_RISCV,CS_MODE_RISCV32,CS_MODE_RISCVC
from capstone.riscv import RISCV_OP_IMM

D=Path(__file__).resolve().parent
ROOT=D.parents[2]
NAME='AE64-Pro-v0.20'
BASE=0x80020000
EXT=0x8003f000
END=0x80060000
LOW=0x8ac7c
TOP=0x8c47c
FACTORY='XS117_C048P010_AE64Pro_App_v0.1.3.0_20261209a.bin'
STOCK='f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81'
COMPILER='f54b14f02a4d7d8ac62a94a0663486eb166bba3745d85b466238c1b93e723d46'
sha=lambda b:hashlib.sha256(b).hexdigest()
def require(ok,msg):
    if not ok:raise ValueError(msg)
ref=(D/'reference19.json').read_bytes()
require(sha(ref)=='de7371a1ac89c294c45b77724d3aae3901377549b6d56506fbd577b21d5a843d','v019 reference')
REF=json.loads(ref)
# Independent register/continuation contract for the changes since v0.19.
USB={
  0x1107e:('early_clock','ef600002','pre-timer USB clock, finite polls only, fault in t5',0x11082),
  0x11c16:('init','ef30af87','descriptor writes until the original controller reset finishes, s0 controller and s1 mask',0x11c20),
  0x1186c:('clock','ef503003','SYSCTL clock ready bit 30 at 0xf40004d0, a0=0',0x11870),
  0x11d2a:('setup','8327c71a','SETUPSTAT bit 0 at a4+0x1ac, a5 result',0x11d32),
  0x11fce:('resume','83274718','PORTSC force resume at a4+0x184, a5 result or quarantine',0x11fd8),
  0x16b50:('phy','83270520','PHY control at a0+0x200, a4/a5 live result',0x16b5c),
  0x16bc6:('ready','83274422','PHY status at s0+0x224, a5 result',0x16bce),
  0x16c3e:('reset','8327051b','PRIME / FLUSH / STAT at a0, a5 result',0x16c50),
  0x16c70:('command','83270414','controller reset bit at s0+0x140, a5 result',0x16c78),
  0x16da8:('close','8326451b','target a5 mask at a0, a3 result',0x16dc2),
}
labels={
 'heap end':'Load exclusive allocator end in a1, leaving 6,144 bytes reserved.',
 'bcdDevice':'Keep the Endgame USB device revision.',
 'owned compose':'Remove redundant composition after synchronous publication. No register writes.',
 'ordinary cursor and column':'Reuse s11 record cursor, load s7 from sp+20, retain column increment.',
 'ordinary event cursor':'Keep second latch read via a5=s11 before clearing bit 7.',
 'scan cursor load':'Read the running sensor pointer in s10 into a4.',
 'scan presence bit':'Test the enable flag in a4.',
 'scan presence branch':'Bypass redundant address math after the presence test.',
 'adc_save_event192':'Save old +9 in dead a3, replay sb a4,9(a0), keep native operands through +7ce8.',
 'adc_dispatch192':'Preserve original advanced handler and restore ordinary scanner event before +7cec.',
 'input_event_row':'Return a5 at +6f2c for skips and fallback. For edges restore sp, set rows/columns at sp+100/104, a2=3 and a5=mask at +6fca. Preserve s6/s7/s8/s9.',
 'input_dirty_row':'At col zero only, inspect all 21 dirty bytes and advance s6/s7/s8/s11 and owner a1 to col 20 if empty. Return a5 to +6e96.',
 'v194_fallback_up':'Release a non-owned keyboard usage using the s8 physical record.',
 'v194_adc_down':'Forward a6 configuration identity through the early keyboard press.',
 'v194_adc_up':'Forward a6 configuration identity through the early keyboard release.',
 'v19_dispatch':'Resolve physical owner from s11 before ordinary dispatch.',
 'v19_timed':'Resolve timed physical owner from s10.',
 'v19_action':'Resolve the original binding instead of a new layer lookup.',
 'v19_release':'Release the saved action and resume native release bookkeeping.',
 'v19_group_transition':'Retain the logical layer until held owners end.',
 'v19_eligible':'Exclude suppressed and unarmed triple members.',
 'v19_group_press':'Record the exact physical triple winner.',
 'v19_group_release':'Release the cached winner through the original ledger.',
 'v19_layer_release':'Preserve physical identity across a layer change.',
 'protocol_131':'Retain the native protocol response shim.',
}
def contract():
    rows={}
    for key,old,new,label in REF['patches']:
        off=int(key,16)
        if off in REF['pointers']:mode='callback'
        elif off in (0x116e,0x1230):mode='ram-tail'
        elif off==0x1ec08 or label in labels and not label.startswith(('v19_','protocol_')) or label.startswith('.ae64_'):mode='literal'
        else:mode='call' if int(new[:2],16)&128 else 'jump'
        if off==0x1350c:new='b7b50800'
        if off==0x13514:new='9385c5c7'
        rows[off]=(old,new,label,mode)
    for off,(hook,old,role,cont) in USB.items(): rows[off]=(old,'','usb_wait_'+hook,'call' if hook in ('clock','early_clock') else 'jump')
    rows[0x7ccc]=('a304e500','','adc_save_event192','call')
    rows[0x7ce8]=('eff01fc8','','adc_dispatch192','call')
    for pc,raw,name in (
        (0x17468, '93f70702', 'led_fn_gate'),
        (0xccf2, '032707e1', 'lamp_online_a4'),
        (0xcd2e, '83a707e1', 'lamp_online_a5'),
        (0xcd9c, '83a707e1', 'lamp_render_a5'),
        (0x8d1c, 'efe0bfdf', 'lamp_key_activity'),
        (0x7fb6, '2322ed04', 'timer_override_arm'),
        (0x7fd0, '2322ed04', 'timer_override_arm'),
        (0x874c, '2328dd02', 'timer_rt_arm'),
        (0x8810, '2328dd02', 'timer_rt_arm'),
        (0x8962, '2328dd02', 'timer_rt_arm'),
        (0x8400, '13671700', 'timer_scan_override'),
        (0x8348, '637fe422', 'timer_ap_gate'),
        (0x8890, '63f98612', 'timer_rt_down'),
        (0x88be, '63fa8612', 'timer_rt_up'),
        (0x7db4, '63f68700', 'timer_scan_warm'),
        (0x7dd2, '63f78700', 'timer_scan_second'),
        (0x7f62, 'e3ff87e4', 'timer_scan_steady'),
        (0x5f96, '232c0402', 'timer_mt_hold_commit'),
        (0x72b6, '62878147', 'timer_mt_forced_commit'),
        (0x5fa4, '639ae604', 'timer_mt_finish'),
        (0xcdb2, '636ef400', 'timer_led_effect'),
        (0xcdd0, '636ef400', 'timer_led_effect'),
        (0xcdf4, '6369f400', 'timer_led_frame'),
        (0x4fb4, '5cd88547', 'timer_long_arm'),
        (0x4fca, '6367d700', 'timer_long_wait'),
        (0x5f76, '232c3403', 'timer_mt_arm'),
        (0x5f7e, '63eef400', 'timer_mt_wait'),
        (0x5fc6, '63f9e402', 'timer_mt_release'),
        (0x5fd8, '9387a400', 'timer_mt_tail'),
        (0x5fe2, '63eef400', 'timer_mt_wait'),
        (0x6030, 'ca971cdc', 'timer_toggle_arm'),
        (0x605a, '636bf900', 'timer_toggle'),
        (0x60e0, '63ebf400', 'timer_end_wait'),
        (0x6120, 'e3ebf4fc', 'timer_end_tail'),
        (0x6ad2, '2320fd00', 'timer_macro_arm'),
        (0x6aec, 'e3e5e9fe', 'timer_macro_wait'),
        (0x6bf6, '23a03401', 'timer_repeat_arm'),
        (0x6c1e, 'e36eeafc', 'timer_repeat_wait'),
        (0x7254, 'c2470947', 'timer_mt_forced_tail'),
        (0x72aa, 'e361f7fa', 'timer_mt_force'),
        (0xda32, '1307471f', 'timer_save_arm'),
        (0xda48, '63f6e600', 'timer_save_wait'),
        (0xda6e, '1307471f', 'timer_save_arm'),
        (0xda84, '63f6e600', 'timer_save_wait'),
        (0xdad2, '1307471f', 'timer_save_arm'),
        (0xdae8, '63f6e600', 'timer_save_wait'),
        (0xdb0c, '1307471f', 'timer_save_arm'),
        (0xdb22, '63f6e600', 'timer_save_wait'),
    ):
        rows[pc]=(raw,'',name,'call')
    for pc,raw,code,label in (
        (0x83fc, '6374d400', '6304d400', 'scan current timestamp fast path'),
        (0x7eac, 'b7e7080003a8c7e1c206c1822315dd001317480103568d0103550d026352070a', 'b7e7080003a8c7e12315dd001317480103568d0103550d026354070a13000000', 'scan unsigned sample'),
        (0x7f18, 'b7e7080003c797d5b7e7080083c687d583598d01558f631b071a637935013d473307e5024e9711832310ed0237e70800034707d56300071a', 'b7e7080003c797d583c687d583598d01558f631d071a637935013d473307e5024e9711832310ed0203c707d56304071a6f00800013000000', 'scan shared flag base'),
        (0x8326, 'ae8663f3e500ba86b247c206c182', 'ae8663f5e500ba866f004000b247', 'scan unsigned thresholds'),
    ):
        rows[pc]=(raw,code,label,'literal')
    rows[0x15a9e]=('37e70800','','timer_delay_guard','jump')
    rows[0x15a8e]=('7d15','0100','elapsed rollover','literal')
    rows[0x6f28]=('8347db00','','input_event_row','call')
    rows[0x6e92]=('83c70b00','','input_dirty_row','call')
    rows[0x75c8]=('efe02fcc','','v194_fallback_up','call')
    rows[0x79b8]=('efd07ffc','','v194_adc_down','call')
    rows[0x79e2]=('efe08f8a','','v194_adc_up','call')
    # Reviewed inline scanner edits. Every original byte is tied to XS117 013.
    for pc,old,new,role,mode in (
        (0x7e08, 'b7d703809387075a', None, 'scanner byte table', 'literal'),
        (0x7e5e, 'c2573e976e971843058be3000746e247054683d6070083572c0013d7c6003ec6e365e64413d68600937a8600e39f0a4293f6f60f8d45e3ead5423d8a0e073297e2570a07369706073e9783560700', 'e3050746e247ca970387070083572c003ec6e34c0744814ae2573e97835607006f00e002010001000100010001000100010001000100010001000100010001000100010001000100010001000100', 'scanner select', 'literal'),
        (0x8ac8, 'e2470509554789073ecc290c130d8d04130aea02631de9b6', '05095547290c130d8d04130aea026310e9b8010001000100', 'scanner next column', 'literal'),
        (0x8ae4, '9387a702', '93875701', 'scanner next row', 'literal'),
        (0x8a58, '930680041306805e3386c402b306d902b296ee9690426d9a90c259b2', '03260d006d9a2320cd006ff07f990100010001000100010001000100', 'release cursor', 'literal'),
    ):
        rows[pc]=(old,new,role,mode)
    return rows
def boundaries(raw,start,end):
    a=set()
    while start<end:
        a.add(start)
        start+=4 if raw[start]&3==3 else 2
    return a
def signed(n,bits):return n-(1<<bits) if n>>(bits-1) else n
def dest(off,op,mode):
    v=int.from_bytes(op[:4],'little')
    if mode=='callback':return v
    if mode=='ram-tail':
        j=int.from_bytes(op[4:],'little')
        require(v&4095==0x317 and j&0xfffff==0x30067,'RAM tail ABI')
        return (off-0x104a+(v&0xfffff000)+signed(j>>20,12))&0xfffffffe
    require(v&4095==(0xef if mode=='call' else 0x6f),'link register')
    return BASE+off+signed(((v>>31)<<20)|(v&0xff000)|((v>>20&1)<<11)|((v>>21&1023)<<1),21)
def disassemble(code,base):
    # Data or invalid encodings are explicit. Never skip an unknown halfword.
    cs=Cs(CS_ARCH_RISCV,CS_MODE_RISCV32|CS_MODE_RISCVC)
    cs.detail=True
    pc=0
    while pc<len(code):
        n=4 if code[pc]&3==3 else 2
        op=code[pc:pc+n]
        ins=next(cs.disasm(op,base+pc),None)
        yield base+pc,op,ins
        pc+=n
def segment_check(blob):
    e=ELFFile(io.BytesIO(blob))
    require(e.elfclass==32 and e.little_endian and e['e_machine']=='EM_RISCV' and e['e_type']=='ET_EXEC' and e['e_flags']==1,'ELF ABI')
    sections={}; used=set()
    for s in e.iter_sections():
        require(s['sh_type'] not in ('SHT_RELA','SHT_REL','SHT_DYNAMIC','SHT_DYNSYM'),'runtime dependency')
        if not s['sh_flags']&2:continue
        a=s['sh_addr']; n=s['sh_size']; align=s['sh_addralign']; end=a+n
        require(s.name in ('.text','.rodata','.bss') and s.name not in sections and n,'unexpected allocated section')
        require(align>0 and align&(align-1)==0 and a%align==0,'section alignment')
        bss=s.name=='.bss'
        if bss:require(LOW<=a<end<=TOP and s['sh_type']=='SHT_NOBITS' and s['sh_flags']==3,'static range')
        else:
            require(EXT<=a<end<=END and s['sh_type']=='SHT_PROGBITS','flash range')
            require(s['sh_flags']==6 if s.name=='.text' else s['sh_flags']==50,'allocation permissions')
        require(not used.intersection(range(a,end)),'section overlap')
        used.update(range(a,end))
        sections[s.name]=s
    require(len(sections)==3 and e.num_segments()==3 and sections['.text']['sh_addr']==EXT,'segment count or origin')
    for seg,name,flags in zip(e.iter_segments(),('.text','.rodata','.bss'),(5,4,6)):
        s=sections[name]
        require(seg['p_type']=='PT_LOAD' and seg['p_flags']==flags and seg['p_paddr']==seg['p_vaddr']==s['sh_addr'] and
            seg['p_offset']==s['sh_offset'] and seg['p_memsz']==s['sh_size'] and seg['p_filesz']==(0 if flags==6 else s['sh_size']) and
            seg['p_align']>=4 and (seg['p_align']&(seg['p_align']-1))==0 and (seg['p_vaddr']-seg['p_offset'])%seg['p_align']==0,'segment mismatch')
    symbols={}
    text=sections['.text'].data()
    starts={i+EXT for i in boundaries(text,0,len(text))}
    for s in e.get_section_by_name('.symtab').iter_symbols():
        if not s.name:continue
        require(s['st_shndx']!='SHN_UNDEF','unresolved symbol')
        symbols[s.name]=s['st_value']
        if s['st_info'].type=='STT_FUNC':
            require(s['st_value'] in starts and s['st_value']+s['st_size']<=EXT+len(text),'function boundary')
    require(symbols['__state_start']==sections['.bss']['sh_addr'] and symbols['__state_end']==symbols['__state_start']+sections['.bss']['sh_size'],'state symbols')
    require(e['e_entry']==symbols['board_usb_initialize'],'entry')
    return sections,symbols,starts
def inputs():
    f=lambda ext:(D/(NAME+ext)).read_bytes()
    return dict(m=json.loads((D/'build-manifest.json').read_bytes()),stock=(ROOT/'firmware'/FACTORY).read_bytes(),img=f('.candidate'),elf=f('.elf'),link=f('.map'),ld=(D/'memory.ld').read_bytes())
def verify(m,stock,img,elf,link,ld,*,locked=True):
    require(m['base']==FACTORY and sha(stock)==m['base_sha256']==STOCK,'factory digest')
    require(m['version']=='0.20.0.0' and m['compiler_sha256']==COMPILER and m['zig']=='0.17.0' and not m['approved'] and not m['verified_on_hardware'],'build metadata')
    require(sha(link)==m['map_sha256'] and sha(ld)==m['linker_script_sha256'],'link metadata')
    require(sha(elf)==m['elf_sha256'],'ELF digest')
    for path,h in m['sources'].items():
        p=(ROOT/path).resolve()
        require(ROOT in p.parents and p.is_file() and sha(p.read_bytes())==h,'source digest')
    require(len(img)==m['bytes'] and len(stock)<len(img)<=0x40000 and len(img)%4==0,'file length')
    magic,board,header,n,crc=struct.unpack_from('<5I',img)
    require(magic==0xbeaf5aa5 and header==4096 and board==0x0030000a,'board header')
    require(n==len(img)-4096,'payload length')
    require(crc==zlib.crc32(img[4096:]),'payload CRC')
    sections,symbols,starts=segment_check(elf)
    require(symbols==m['symbols'],'symbol mismatch')
    require(m['rendered']['memory.ld']==sha(ld),'linker rendering')
    require(m['budget']==6144 and m['heap_bytes']==10240 and m['static_bytes']==symbols['__state_end']-LOW,'RAM budget')
    reconstructed=bytearray(stock.ljust(len(img),b'\xff'))
    end=0
    report={}
    for key,s in sections.items():
        a=s['sh_addr'];size=s['sh_size']
        report[key]=dict(address=hex(a),length=size,alignment=s['sh_addralign'])
        if key=='.bss':continue
        reconstructed[a-BASE:a-BASE+size]=s.data()
        report[key]['sha256']=sha(s.data())
        end=max(end,a-BASE+size)
    require((end+3)&~3==len(img),'extension alignment')
    native=boundaries(stock,4096,0x1a7ac)
    patched=boundaries(img,4096,0x1a7ac)
    abi=dict(REF['abi'],stock_lamp_probe=0x80027b16,stock_init_resume=0x80031c20,stock_controller_init=0x80036c52,stock_descriptor_fill=0x80024c90)
    for i,(key,_,_,cont) in USB.items():
        if key not in ('init','clock','early_clock'):abi['stock_'+key+'_done']=BASE+cont
    require(abi==m['abi'] and all(symbols[k]==a and a-BASE in native and a-BASE in patched for k,a in abi.items()),'native continuation')
    # Verify the decoded LUI + ADDI target and independently reconstruct
    # all signed offsets, including the sentinel for unpopulated slots.
    hi,lo=struct.unpack_from('<II',img,0x7e08)
    addr=(hi&0xfffff000)+signed(lo>>20,12)
    require(hi&0xfff==0x7b7 and lo&0xfffff==0x78793,'scanner table registers')
    require(addr==symbols['sensor_offsets195'] and EXT<=addr<=BASE+len(img)-126,'scanner table address')
    sel=struct.unpack_from('<126H',stock,0x1d5a0)
    actual=struct.unpack_from('<126b',img,addr-BASE)
    expected=tuple(-1 if v==65535 else ((v>>6)&0x40)+((v>>5)&0x38)+2*(v&3) for v in sel)
    require(expected==actual and sorted(x for x in actual if x>=0)==list(range(0,128,2)),'sensor permutation')
    approved=contract()
    # The LUI/ADDI address is linked anew. Both opcodes and registers, the
    # reconstructed address and every signed entry were checked above.
    old,_,label,kind=approved[0x7e08]
    approved[0x7e08]=(old,img[0x7e08:0x7e10].hex(),label,kind)
    used=set(); ledger=[]
    for offset,old,new,label in m['patches']:
        i=int(offset,16); before=bytes.fromhex(old);after=bytes.fromhex(new);j=i+len(after)
        require(4096<=i<j<=len(stock) and len(before)==len(after),'patch bounds')
        require(i%2==0,'instruction alignment')
        require(not used.intersection(range(i,j)),'patch overlap')
        used.update(range(i,j))
        require(stock[i:j]==before,'factory bytes')
        require(i in approved and approved[i][0]==old and approved[i][2]==label,'site contract')
        _,literal,_,mode=approved.pop(i)
        if i<0x1a7ac:
            require({i,j}<=native and {i,j}<=patched,'instruction boundary')
        target=None
        if mode=='literal':
            require(new==literal,'inline instruction')
        else:
            target=dest(i,after,mode)
            require(target==symbols[label] and target in starts,'branch destination')
        purpose=labels.get(label,label.replace('_',' ').replace('.','').strip())
        convention={'literal':'Preserve native control flow and unaffected registers.',
                    'ram-tail':'Relocated SRAM stub, t1 scratch, preserve interrupted context.',
                    'callback':'Native function pointer to RV32 ILP32 callback, preserve sp and s0-s11.',
                    'call':'JAL ra, RV32 ILP32 or interior trampoline. Preserve sp, s0-s11 and live native operands.',
                    'jump':'JAL x0. Keep original ra, stack and live native context to continuation.'}[mode]
        if i in USB:
            purpose='Bound '+USB[i][2]+'. Resume at '+hex(BASE+USB[i][3])+'.'
            convention+=' Wait shim uses t0-t6 and dead a6 for saved MIE.'
        if i==0x11c16:
            purpose='Defer clearing DMA memory until reset and quiescence. Resume at 0x80031c20.'
            convention='s0 = controller context, s1 = IRQ mask, saved s2 retains MIE. Native frame restored at +4c32.'
        ledger.append(dict(offset=offset,address=hex(BASE+i),original=old,replacement=new,length=j-i,hook=label,
           role=purpose,abi=convention,kind=mode,target=hex(target) if target else None))
        reconstructed[i:j]=after
    require(not approved,'missing patch')
    struct.pack_into('<II',reconstructed,12,len(reconstructed)-4096,zlib.crc32(reconstructed[4096:]))
    require(reconstructed[4096:EXT-BASE]==img[4096:EXT-BASE],'unexplained native change')
    require(reconstructed[:16]==img[:16] and reconstructed[20:4096]==img[20:4096],'unexplained header change')
    require(reconstructed==img,'extension mismatch')
    require(sha(img)==m['sha256'],'application SHA-256')
    if locked:
        pin=json.loads((D/'review-lock.json').read_bytes())
        require(pin==lock(m),'review digest')
    return dict(sha256=sha(img),elf_sha256=sha(elf),bytes=len(img),payload_crc32=hex(crc),sectors=(len(img)+4095)//4096,
        physical=False,static=m['static_bytes'],free=6144-m['static_bytes'],alignment_loss=symbols['__state_start']-LOW,
        sections=report,source_hashes=len(m['sources']),patches=len(ledger),native_destinations=len(abi),ledger=ledger)
def lock(m):
    return {k:m[k] for k in ('sha256','elf_sha256','map_sha256','sources','base_sha256','commands','link','compiler_sha256','rendered','abi','patches','linker_script_sha256')}
