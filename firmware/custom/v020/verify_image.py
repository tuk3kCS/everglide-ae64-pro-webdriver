"""Audit the exact firmware and emit reviewable code, patch and stack records."""
from pathlib import Path
import sys,json
import verify_layout as v
D=v.D
sys.path.insert(0,str(D.parent/'ae64-xinput/source'))
import build as eg
import audit_stack as audit

def write(name,data):
    (D/name).write_bytes((json.dumps(data,indent=2)+'\n').encode())

def check():
    if not __debug__:raise SystemExit('Use assertions')
    x=v.inputs()
    result=v.verify(**x)
    app=x['img']; m=x['m']
    data,sections,symbols=eg.elf_read(D/(v.NAME+'.elf'))
    frames=eg.direct_stack_frames(data,sections,symbols)
    stack=audit.linked_stack(data,sections,symbols,frames)
    expanded=stack['callback_expanded']
    assert not expanded['unmatched_expected_sites']
    assert max(frames.values())<=1024 and stack['largest_bytes']<=2048 and expanded['largest_bytes']<=2432
    stack.update(sha256=m['sha256'],direct=max(frames.values()),direct_frames=frames)
    write('stack-audit.json',stack)
    sec,sym,starts=v.segment_check(x['elf'])
    allowed=starts|set(m['abi'].values())
    functions={val:name for name,val in m['symbols'].items() if val in starts and not name.startswith('.')}
    decoded=[]; jumps={}; unknown=0; pairs=0; previous=None; indirect=[]
    direct={'j','jal','c.j','c.jal','beq','bne','bge','blt','bgeu','bltu','bnez','beqz','c.beqz','c.bnez','bltz','bgez','blez','bgtz'}
    output=['AE64 Pro '+m['version']+'  '+m['sha256'],'RV32 little endian, compressed. Virtual addresses. Native listing is linear, including inline data.',
            'Relocated ADC routines use SRAM PCs at runtime. The native listing gives storage addresses.']
    for title,base,raw in [('Factory application through the native code region',v.BASE+4096,app[4096:0x1a7ac]),('Linked extension .text',v.EXT,sec['.text'].data())]:
        output.append('\n'+title)
        for pc,op,ins in v.disassemble(raw,base):
            if pc in functions:output.append('\n'+functions[pc]+':')
            line=('%08x  %-9s  '%(pc,op.hex()))+(ins.mnemonic+' '+ins.op_str if ins else '.byte (data or unsupported encoding)')
            if base==v.EXT:
                v.require(ins is not None and ins.size==len(op),'unsupported extension instruction '+hex(pc))
                decoded.append(pc)
                if ins.mnemonic in direct:
                    dest=pc+ins.operands[-1].imm
                    v.require(dest in allowed,'direct control target '+hex(pc))
                    line+='  -> '+hex(dest)
                    jumps[pc]=dest
                elif pc==m['symbols']['timer_ap_gate']+0x16:
                    # XS117 caller +8348 links ra to +834c. Only this exact
                    # return may take the second, native +8586 continuation.
                    v.require(op.hex()=='6780a023' and ins.mnemonic=='jalr','AP return encoding')
                    v.require(app[0x8586:0x858e].hex()=='2947e36bd7dc0143','AP continuation')
                    jumps[pc]=v.BASE+0x8586
                    line+='  -> native +8586 via ra+570'
                elif ins.mnemonic=='jalr':
                    prev=int.from_bytes(previous,'little')
                    inst=int.from_bytes(op,'little')
                    v.require(len(previous)==4 and prev&127==0x17 and ((prev>>7)&31)==((inst>>15)&31),'unpaired jalr')
                    dest=(pc-4+(prev&0xfffff000)+(int.from_bytes(op,'little',signed=True)>>20))&0xfffffffe
                    v.require(dest in allowed,'paired control target '+hex(pc))
                    jumps[pc]=dest
                    line+='  -> '+hex(dest)
                    pairs+=1
                elif ins.mnemonic in ('c.jr','c.jalr') and ins.op_str!='ra':
                    indirect.append([hex(pc),ins.mnemonic,ins.op_str])
                previous=op
            elif not ins:unknown+=1
            output.append(line)
    assert set(decoded)==starts
    for i,(key,_,_,cont) in v.USB.items():
        if key in ('clock','early_clock'):continue
        fn='usb_wait_'+key
        lo=sym[fn]; hi=lo+symbols[fn]['bytes']
        targets={t for pc,t in jumps.items() if lo<=pc<hi}
        v.require(v.BASE+cont in targets,fn+' continuation')
        if key=='init':
            v.require({sym['stock_descriptor_fill'],sym['stock_controller_init']}<=targets,'descriptor initialization')
    for title,left,right in [('Native tables and extension padding',0x1a7ac,v.EXT-v.BASE),('Linked read-only data and tail padding',v.EXT-v.BASE+len(sec['.text'].data()),len(app))]:
        output.append(title)
        for i in range(left,right,16):output.append('%08x  %s'%(v.BASE+i,app[i:min(right,i+16)].hex(' ')))
    for item in result['ledger']:
        if item['kind']=='callback':continue
        pc=int(item['address'],16)
        for name in ('original','replacement'):
            item[name+'_assembly']=[(i.mnemonic+' '+i.op_str).strip() if i else '.data '+b.hex()
                for _,b,i in v.disassemble(bytes.fromhex(item[name]),pc)]
    out=('\n'.join(output)+'\n').encode()
    (D/(v.NAME+'.disasm.txt')).write_bytes(out)
    result.update(disassembly_sha256=v.sha(out),native_unknown_words=unknown,linked_instructions=len(decoded),
        linked_direct_targets=len(jumps),auipc_jalr_pairs=pairs,indirect_sites=indirect,stack=dict(direct=stack['direct'],linked=stack['largest_bytes'],expanded=expanded['largest_bytes']),
        map_sha256=m['map_sha256'],heap_bytes=m['heap_bytes'])
    write('image-verification.json',result)
    lines=['# Native patch ledger','',m['sha256'],'','All offsets include the factory container header. The pointer table uses little-endian words. ADC tail destinations use RAM execution addresses. The register notes are review contracts. Dynamic replay covers selected paths only.','',
        '| Offset | Bytes | Hook | Destination | Purpose and ABI |','|---|---:|---|---|---|']
    for r in result['ledger']:
        lines.append('| '+r['offset']+' | '+str(r['length'])+' | '+r['hook']+' | '+(r['target'] or 'inline')+' | '+r['role']+' '+r['abi']+' |')
    lines.extend(['','Original bytes, replacements and instruction decodes are in [image-verification.json](image-verification.json). See [the USB audit](supervised/USB-WAITS.md) for the new wait contracts.'])
    (D/'PATCHES.md').write_bytes(('\n'.join(lines)+'\n').encode())
    print('Exact reconstruction',m['sha256'],result['patches'],result['linked_instructions'],result['linked_direct_targets'],result['stack'])
if __name__=='__main__':check()
