"""Mutate isolated copies. Require rejection at the intended check."""
import copy,io,json,struct,zlib
import verify_layout as v
def run():
    base=v.inputs()
    v.verify(**base)
    evidence=[]
    def reject(label,reason,fn):
        x=copy.deepcopy(base)
        fn(x)
        # Reach the semantic tests, even after updating the claimed input hash.
        if reason!='ELF digest':x['m']['elf_sha256']=v.sha(x['elf'])
        if reason!='application SHA-256':x['m']['sha256']=v.sha(x['img'])
        try:v.verify(**x)
        except ValueError as error:
            if str(error)!=reason:raise
            evidence.append(dict(test=label,reason=reason))
        else:raise AssertionError('Accepted invalid '+label)
    def flip(name,offset,fix=False):
        def mutate(x):
            b=bytearray(x[name]);b[offset]^=1
            if fix:struct.pack_into('<I',b,16,zlib.crc32(b[4096:]))
            x[name]=bytes(b)
        return mutate
    def patch(index,field,val):
        return lambda x:x['m']['patches'][index].__setitem__(field,val)
    def section(name,field,val):
        def mutate(x):
            e=v.ELFFile(io.BytesIO(x['elf']))
            at=e['e_shoff']+e.get_section_index(name)*e['e_shentsize']+field
            b=bytearray(x['elf']);struct.pack_into('<I',b,at,val);x['elf']=bytes(b)
        return mutate
    reject('wrong factory application','factory digest',flip('stock',5000))
    reject('wrong board','board header',flip('img',4))
    reject('modified source hash','source digest',lambda x:x['m']['sources'].update({next(iter(x['m']['sources'])):'0'*64}))
    reject('omitted input','review digest',lambda x:x['m']['sources'].popitem())
    reject('wrong ELF digest','ELF digest',flip('elf',100))
    reject('wrong machine','ELF ABI',flip('elf',18))
    reject('invalid patch offset','patch bounds',patch(0,0,'0x40000'))
    reject('unexpected original','factory bytes',patch(0,1,'00000000'))
    reject('overlap','patch overlap',patch(1,0,base['m']['patches'][0][0]))
    reject('branch to self','branch destination',patch(0,2,'ef000000'))
    reject('wrong link register','link register',patch(0,2,'6f000000'))
    reject('odd instruction','instruction alignment',patch(0,0,'0x8cbd'))
    reject('missing site','missing patch',lambda x:x['m']['patches'].pop())
    reject('altered callback','branch destination',patch(next(i for i,p in enumerate(base['m']['patches']) if p[0]=='0x1a8e8'),2,'00000000'))
    reject('changed continuation','native continuation',lambda x:x['m']['abi'].update(stock_scan=v.EXT))
    reject('extra allocated debug section','unexpected allocated section',section('.debug_info',8,2))
    reject('code outside partition','flash range',section('.text',12,v.END))
    reject('RAM outside reservation','static range',section('.bss',12,0x8c480))
    reject('misaligned linked data','section alignment',section('.rodata',12,v.EXT+1))
    reject('forged RAM allocation','RAM budget',lambda x:x['m'].update(budget=6145))
    reject('changed metadata','unexplained header change',flip('img',0x100))
    reject('changed extension and new CRC','extension mismatch',flip('img',v.EXT-v.BASE+12,True))
    reject('file length','file length',lambda x:x.update(img=x['img'][:-4]))
    reject('bad payload size','payload length',flip('img',12))
    reject('bad CRC','payload CRC',flip('img',16))
    reject('modified native code with new CRC','unexplained native change',flip('img',0x5800,True))
    reject('wrong final SHA','application SHA-256',lambda x:x['m'].update(sha256='0'*64))
    reject('wrong map','link metadata',flip('link',0))
    reject('wrong linker script','link metadata',flip('ld',0))
    reject('different compiler options','review digest',lambda x:x['m']['commands'][0]['argv'].append('-O0'))
    out=dict(sha256=v.sha(base['img']),rejected=len(evidence),cases=evidence)
    (v.D/'negative-verification.json').write_bytes((json.dumps(out,indent=2)+'\n').encode())
    print('Rejected',len(evidence),'mutations',out['sha256'])
if __name__=='__main__':run()
