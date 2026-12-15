"""Offline host integration tests and image audit. Does not open USB/HID devices."""
import argparse,hashlib,importlib.util,json,os,struct,subprocess,sys,zlib
from pathlib import Path

def check(test,message):
    if not test:raise ValueError(message)
def main():
    sys.stdout.reconfigure(encoding='utf-8')
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--zig',required=True,type=Path);p.add_argument('--stock',required=True,type=Path);p.add_argument('--image-dir',required=True,type=Path);p.add_argument('--work',required=True,type=Path)
    p.add_argument('--wasi',action='store_true',help='Run portable C tests as wasm32-wasi under Node instead of native executables')
    p.add_argument('--image',type=Path,help='Image path when the candidate is stored separately from its evidence directory')
    p.add_argument('--sanitizer',choices=('undefined','address'),help='Instrument host tests and write separate verification evidence')
    p.add_argument('--asan-msvc-root',type=Path,help='Optional MSVC x64 AddressSanitizer runtime root for Zig on Windows')
    a=p.parse_args();root=Path(__file__).resolve().parent;out=a.image_dir.resolve();work=a.work.resolve();work.mkdir(parents=True,exist_ok=True)
    host_target=['-target','wasm32-wasi'] if a.wasi else []
    host_target+=['-UNDEBUG']
    if a.sanitizer:
        host_target+=['-fsanitize='+a.sanitizer]
        if a.sanitizer=='undefined':host_target+=['-fsanitize-trap=undefined']
    if a.asan_msvc_root:
        check(a.sanitizer=='address' and not a.wasi,'MSVC ASan runtime requires native address verification')
        asan_root=a.asan_msvc_root.resolve()
        asan_libs=[asan_root/'lib/x64'/f'clang_rt.asan_{name}-x86_64.lib'
                   for name in ('dynamic','dynamic_runtime_thunk')]
        check(all(path.is_file() for path in asan_libs),'MSVC ASan runtime libraries are missing')
        runtime=asan_root/'bin/Hostx64/x64'
        check((runtime/'clang_rt.asan_dynamic-x86_64.dll').is_file(),'MSVC ASan runtime DLL is missing')
        os.environ['PATH']=str(runtime)+os.pathsep+os.environ['PATH']
        host_target.extend(str(lib) for lib in asan_libs)
    suffix='.wasm' if a.wasi else '.exe'
    def run_test(file):return ['node',str(root/'run-wasi.cjs'),str(file)] if a.wasi else [str(file)]
    spec=importlib.util.spec_from_file_location('patch_build',root/'build.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
    manifest=json.loads((out/'build-manifest.json').read_text(encoding='utf-8'));stock=a.stock.read_bytes();image=(a.image or out/manifest['image']).read_bytes();payload=image[4096:]
    from verify_flash_safety import check_image
    baseline=root.parents[2]/'AE64-Pro-XInput-FnRGB-EXPERIMENTAL-v0.12.bin'
    linked=out/'ae64-xinput-experimental.elf'
    check(hashlib.sha256(linked.read_bytes()).hexdigest()==manifest['elf_sha256'],'ELF hash')
    check(manifest['source_sha256']==m.source_hashes(root),'Source manifest is stale or incomplete')
    flash_audit=check_image(stock,baseline.read_bytes(),image,linked.read_bytes(),manifest)
    active={*flash_audit['development_features'],*flash_audit['endgame_features']}
    definitions={'adc-observation':'AE64_ADC_OBSERVATION','profile-cycle':'AE64_PROFILE_CYCLE',
                 'input-concurrency':'AE64_INPUT_CONCURRENCY','timing':'AE64_ENDGAME_TIMING',
                 'native-usb':'AE64_NATIVE_USB','safe-mode':'AE64_POWER_ON_SAFE_MODE'}
    board_flags=['-D'+define for feature,define in definitions.items() if feature in active]
    minor,patch,variant=manifest['version'].split('.')[-3:]
    if flash_audit['endgame_features']:board_flags+=['-DAE64_CUSTOM_MINOR='+minor]
    board_flags+=['-DAE64_CUSTOM_PATCH='+patch,'-DAE64_V016_VARIANT='+variant]
    managed_fixture=[]
    production_board_suites=['board-integration']
    if 'native-usb' in active:
        board_flags+=['-DAE64_NATIVE_USB_MODEL']
        managed_fixture=[root/'board/native_usb_transport.c']
    if 'safe-mode' in active:
        managed_fixture.extend(root/'board'/name for name in
                               ('power_on_safe_mode.c','test_power_on_safe_mode_fixture.c'))
        if 'native-usb' in active:
            board_flags+=['-DAE64_DUAL_USB']
        if manifest.get('power_on_safe_mode',{}).get('fixed_pair_only'):
            board_flags+=['-DAE64_POWER_ON_FIXED_PAIR_ONLY']
    if manifest.get('qol_controls'):
        board_flags.append('-DAE64_QOL_CONTROLS')
        managed_fixture.append(root/'board/qol_settings.c')
        if manifest['qol_controls']==2:
            board_flags.append('-DAE64_RECOVERY_V2')
            managed_fixture.append(root/'board/recovery.c')
    driver_check="""const assert = require('node:assert/strict');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const [script, stock, baseline, candidate, retiredV013, release, archivedV013b, retiredV0142, endgame, qolVersion] = process.argv.slice(1);
const flasher = require(script);
(async () => {
    for (const file of [stock, baseline, release, endgame]) {
        const prepared = await flasher.prepare(fs.readFileSync(file));
        assert.equal(prepared.info.boardId, flasher.BOARD);
    }
    const image = fs.readFileSync(candidate);
    if (image.equals(fs.readFileSync(release))) {
        assert.equal((await flasher.prepare(image)).entry.customFirmware, '0.14.7.0');
    } else if (image.equals(fs.readFileSync(endgame))) {
        assert.equal((await flasher.prepare(image)).entry.customFirmware, '0.17.4.63');
    } else if (qolVersion) {
        assert.equal((await flasher.prepare(image)).entry.customFirmware, qolVersion);
    } else {
        await assert.rejects(flasher.prepare(image), /not approved/);
    }
    for (const file of [retiredV013, archivedV013b, retiredV0142]) {
        await assert.rejects(flasher.prepare(fs.readFileSync(file)), /not approved/);
    }
    await assert.rejects(flasher.prepareTest(image, 'ae64-test.candidate'), /not approved/);
    await assert.rejects(flasher.prepareTest(fs.readFileSync(retiredV013), 'v0.13.candidate'), /not approved/);
    globalThis.location = new URL('http://127.0.0.1:4173/');
    const exact = flasher.localFileTestFirmwares()
        .find(entry => entry.sha256 === createHash('sha256').update(image).digest('hex'));
    if (exact) assert.equal((await flasher.prepareTest(image, exact.file)).entry.customFirmware, exact.customFirmware);
    else await assert.rejects(flasher.prepareTest(image, 'ae64-test.candidate'), /not approved/);
})().catch(error => { console.error(error); process.exitCode = 1; });"""
    firmware_dir=root.parents[2]
    subprocess.run(['node','-e',driver_check,str(root.parents[3]/'js/firmware/flasher.js'),str(a.stock),
                    str(baseline),str(a.image or out/manifest['image']),
                    str(firmware_dir/'AE64-Pro-v0.13-reliability.bin'),
                    str(firmware_dir/'AE64-Pro-v0.14.7-Tung-beo.bin'),
                    str(root.parent/'v0.13.b/AE64-Pro-v0.13.b-reliability.candidate'),
                    str(firmware_dir/'AE64-Pro-v0.14.2-Tung-beo.bin'),
                    str(firmware_dir/'AE64-Pro-v0.17.4-Endgame.bin'),
                    manifest['version'] if manifest['image_sha256'] in (
                        'd4ce3b2c187514510659d290613a5c73a0373b2b255449703525a4d807a468db',
                        '57775eb0a775a7788a6dae6a22b0821db3e31334a42bb1240b97572fc2d9e63d',
                        '349b46965be7beea0bfa934030e98f9524d72ccea1ba21f419213105fb6cd014') else ''],check=True)

    flash_negative_tests=subprocess.check_output([sys.executable,str(root/'test_flash_safety.py'),
        '--stock',str(a.stock),'--baseline',str(baseline),'--candidate',str(a.image or out/manifest['image']),
        '--elf',str(linked),'--manifest',str(out/'build-manifest.json')],text=True).strip()
    print(flash_negative_tests)
    stack_audit=subprocess.run([sys.executable,str(root/'test_audit_stack.py')],
                              check=True,text=True,capture_output=True)
    print(stack_audit.stderr.strip())
    check(hashlib.sha256(stock).hexdigest()==m.STOCK_SHA,'Stock hash')
    check(hashlib.sha256(image).hexdigest()==manifest['image_sha256'],'Image hash')
    check(struct.unpack_from('<5I',image)==(0xbeaf5aa5,0x0030000a,4096,len(payload),zlib.crc32(payload)),'Container format/CRC')
    check(len(image)%8==0 and len(image)<=0x40000,'Image alignment/bank bound')
    allowed=set(range(12,20))
    for patch in manifest['patches']:
        at=int(patch['container_offset'],16);before=bytes.fromhex(patch['before']);after=bytes.fromhex(patch['after'])
        check(stock[at:at+len(before)]==before,'Original bytes '+hex(at))
        check(image[at:at+len(after)]==after,'Patched bytes '+hex(at));allowed.update(range(at,at+len(after)))
    unexpected=[i for i,(x,y) in enumerate(zip(stock,image)) if x!=y and i not in allowed]
    check(not unexpected,'Unexpected changes to original image '+str(unexpected[:8]))
    e,sections,symbols=m.elf_read(out/'ae64-xinput-experimental.elf')
    from audit_stack import linked_stack
    frames=m.direct_stack_frames(e,sections,symbols)
    stack=linked_stack(e,sections,symbols,frames,stock=stock,ep2_diagnostic=bool(manifest.get('ep2_diagnostic')))
    check(frames==manifest['memory']['direct_stack_frame_bytes'] and
          json.loads(json.dumps(stack))==manifest['memory']['linked_known_custom_stack'],'Stack evidence differs from linked ELF')
    check(max(frames.values())<=1024 and stack['largest_bytes']<=2048 and
          not stack['callback_expanded']['unmatched_expected_sites'] and
          stack['callback_expanded']['largest_bytes']<=2432,'Stack budget or callback audit failed')
    check(not any(name.startswith('ae64_tx_') for name in symbols),'Portable transactional storage must stay out of the device link')
    check(struct.unpack_from('<I',e,36)[0]&6==0,'Hard-float ABI mismatch')
    for section in sections:
        if section['type']==8 and section['bytes']:check(0x8a960<=section['address']<section['address']+section['bytes']<=0x8b960,'State outside heap reservation')
        if section['flags']&2 and section['type']!=8 and section['bytes']:
            off=section['address']-m.BASE;check(payload[off:off+section['bytes']]==e[section['offset']:section['offset']+section['bytes']],'ELF/image section mismatch')
    def decode_jal(at):
        word=struct.unpack_from('<I',payload,at)[0];check(word&127==0x6f,'JAL opcode')
        delta=((word>>31)&1)<<20|((word>>21)&1023)<<1|((word>>20)&1)<<11|((word>>12)&255)<<12
        if delta&(1<<20):delta-=1<<21
        return m.BASE+at+delta,(word>>7)&31
    hooks=[(0xa594,'board_fn_render_hook',1),(0xae5e,'board_fn_load_hook',0),(0xaf9a,'board_fn_save_hook',0),(0x6e08,'board_scan_hook',1),(0x6e20,'board_key_process_hook',1),(0x46ee,'board_keyboard_press_hook',0),(0x484a,'board_keyboard_release_hook',0),(0x5b28,'board_advanced_key_hook',0),(0x56c4,'board_key_context_active_trampoline',1),(0x5744,'board_timed_context_active_trampoline',1),(0x57f4,'board_key_action_trampoline',1),(0x56e2,'board_key_dispatch_trampoline',1),(0x58dc,'board_key_press_action',1),(0x59ba,'board_key_release_trampoline',1),(0x5aa2,'board_fn_release_trampoline',1),(0x4938,'board_keyboard_reset_hook',0),(0x5b16,'board_socd_hook',1),(0x4f1e,'board_native_socd_release',1),(0xc8ac,'board_advanced_config_copy',1),(0xb7e6,'board_keyboard_boot_timeout',1),(0xb80e,'board_keyboard_ep2_timeout',1),(0xeb36,'board_keyboard_write',1),(0xeb5c,'board_keyboard_write',1),(0x6e60,'board_schedule_hook',1),(0xea70,'board_usb_initialize',1),(0xd776,'board_dispatch_hook',0),(0xf752,'board_ep0_hook',0)]
    if 'adc-lookup' in flash_audit['development_features']:
        hooks.append((0x5d8a,'board_adc_lookup',0))
    if 'adc-observation' in flash_audit['development_features']:
        hooks.append((0x6cc6,'board_adc_observe_traversal',0))
    if 'profile-cycle' in flash_audit['development_features']:
        hooks.extend(((0x6bf4,'board_profile_scan_release',1),(0xd8b4,'board_profile_deferred',1)))
        check(struct.unpack_from('<I',payload,0x17994)[0]==symbols['board_profile_cycle']['address'],'Profile Cycle handler pointer')
    if ('adc-report-guard' in flash_audit['development_features']
            and 'native-usb' not in flash_audit['endgame_features']):
        hooks.extend(((0x5e58,'board_adc_report_consumer',1),(0xbac6,'board_adc_report_consumer',1)))
    for at,name,rd in hooks:check(decode_jal(at)==(symbols[name]['address'],rd),'Hook destination '+name)
    if flash_audit['native_rgb_encoder']=='lut4':
        check(decode_jal(0xa4f0)==(symbols['board_led_encode']['address'],0),'Native LED encoder leaf jump')
        lut=symbols['led_encode_lut']
        at=lut['address']-m.BASE
        expected_lut=bytes(0xf8 if nibble & (1<<bit) else 0xc0
                           for nibble in range(16) for bit in (3,2,1,0))
        rodata=next(item for item in sections if item['name']=='.rodata')
        check(lut['address']%4==0 and lut['bytes']==len(expected_lut) and
              rodata['address']<=lut['address']<=rodata['address']+rodata['bytes']-lut['bytes'] and
              payload[at:at+lut['bytes']]==expected_lut,'Exact aligned LED symbol LUT')
    else:
        check('board_led_encode' not in symbols and 'led_encode_lut' not in symbols,'Factory LED encoder build')
    if flash_audit['native_scanner']=='record-pointer+positive-finite':
        check(decode_jal(0x638a)==(symbols['scanner_math_positive_guard']['address'],0),'Native travel guard destination')
        check(symbols['stock_scanner_math_positive']['address']==0x800273c6 and
              symbols['stock_scanner_math_fallback']['address']==0x8002738e,'Native travel guard continuations')
    check(payload[0x56bc:0x56c0]==stock[4096+0x56bc:4096+0x56c0],'Inline ordinary context flag check')
    check(payload[0x573a:0x573e]==stock[4096+0x573a:4096+0x573e],'Inline timed context type load')
    check(payload[0x5aa6:0x5ab0]==bytes.fromhex('0545efe0dfadeff08fe5'),'Skipped Fn-release calls changed')
    check(symbols['stock_socd_action']['address']==0x80025eba,'Factory SOCD handler')
    stock_payload=stock[4096:]
    check(payload[0xb7c6:0xb7e6]==stock_payload[0xb7c6:0xb7e6] and
          payload[0xb7ea:0xb80e]==stock_payload[0xb7ea:0xb80e] and
          payload[0xb812:0xb816]==stock_payload[0xb812:0xb816],'Factory keyboard watchdog logic')
    check(payload[0x12c18:0x12c1c]==bytes.fromhex('6fb07fed') and
          payload[0xeaee:0xeaf0]==bytes.fromhex('8280'),'Factory watchdog follow-up is a return')
    check(symbols['stock_write']['address']==0x800302e4,'Factory keyboard write ABI')
    check(symbols['stock_keyboard_complete']['address']==0x8002f9b8,'Factory keyboard completion ABI')
    for at in (0x1bc04,0x1bc0c):
        check(struct.unpack_from('<I',payload,at)[0]==symbols['board_keyboard_complete']['address'],'Keyboard completion callback')
    check(payload[0x1bc14:0x1bc18]==bytes.fromhex('b8f90280'),'Factory EP3 completion callback')
    check(symbols['stock_keyboard_compose']['address']==0x80025994,'Factory working keyboard composer')
    check(payload[0x4994:0x4bc8]==stock[0x5994:0x5bc8],'Factory keyboard composer changed')
    check(symbols['stock_advanced_config_copy_original']['address']==0x80024c7a,'Factory advanced settings copy')
    check(payload[0xc8a2:0xc8ac]==stock[0xd8a2:0xd8ac],'Native advanced type and memcpy argument setup changed')
    check(decode_jal(0xb562)==(symbols['board_rgb_save_shared']['address'],1),'Shared RGB save call')
    check(symbols['stock_rgb_save_original']['address']==0x8002c29c,'Native RGB save entry')
    for at,name in [(0x19f84,'board_device_descriptor'),(0x19f88,'board_configuration'),(0x19f90,'board_other_speed')]:
        check(struct.unpack_from('<I',payload,at)[0]==symbols[name]['address'],'USB descriptor callback '+name)
    # Verify each advertised RGB patch explicitly before comparing all remaining bytes.
    check(struct.unpack_from('<I',payload,0x19754)[0]==symbols['board_device_info']['address'],'DeviceInfo handler entry')
    check(symbols['stock_device_info']['address']==0x8002da42,'Native DeviceInfo address')
    check(payload[0xca42:0xcb0a]==stock_payload[0xca42:0xcb0a],'Native DeviceInfo handler changed')
    for begin,end,label in [(0x6e6e,0xa4f0,'RGB effects and encoder color scaling'),(0xa4f4,0xa536,'RGB encoder remainder and native return'),(0xc442,0xc544,'lighting mode handler'),(0xa9c0,0xaa36,'RGB timing loop'),(0x1456a,0x14906,'native Fn renderer'),(0x1b0b0,0x1b150,'twenty RGB callback pairs')]:
        expected=bytearray(stock_payload[begin:end])
        if manifest.get('rgb_overlap') and begin==0x6e6e:
            for at in (0x9c78,0x9f52):
                check(decode_jal(at)==(symbols['endgame_rgb_ripple']['address'],0),'Reactive RGB renderer hook')
                expected[at-begin:at-begin+4]=payload[at:at+4]
        check(payload[begin:end]==expected,label+' changed')
    expected_columns=[list(range(14)),list(range(14)),list(range(12))+[13],[0]+list(range(2,15)),[0,1,2,6,9,10,12,13,14]]
    for row,columns in enumerate(expected_columns,1):
        table=stock_payload[0x1a734+row*42:0x1a734+(row+1)*42]
        actual=[col for col in range(21) if table[col*2+1]]
        check(actual==columns,'Pinned physical matrix row '+str(row))
    slots=[row*21+column for row,columns in enumerate(expected_columns,1) for column in columns]
    inverse=bytearray(126)
    for key,slot in enumerate(slots,1):inverse[slot]=key
    for name,expected in (
        ('physical_record_keys',bytes(inverse)),
        ('physical_record_offsets',struct.pack('<64H',*(slot*0x48 for slot in slots))),
        ('physical_performance_offsets',struct.pack('<64H',*(slot*10 for slot in slots))),
    ):
        at=symbols[name]['address']-m.BASE
        check(symbols[name]['bytes']==len(expected) and payload[at:at+len(expected)]==expected,
              'Linked factory physical layout '+name)
    for name,save,cont in [('stock_dispatch_original',0x80024c0e,0x8002e77a),('stock_ep0_original',0x80024bde,0x80030756),('stock_fn_load_original',0x80024bf4,0x8002be62),('stock_fn_save_original',0x80024c0e,0x8002bf9e),('stock_keyboard_release_original',0x80024c0e,0x8002584e),('stock_advanced_key_original',0x80024c0e,0x80026b2c),('stock_keyboard_reset_original',0x80024c0e,0x8002593c)]:
        at=symbols[name]['address']-m.BASE
        check(decode_jal(at)==(save,5),'Trampoline save helper '+name)
        # Assembler may use a 32-bit JAL x0 or compressed C.J for the continuation.
        half=struct.unpack_from('<H',payload,at+4)[0]
        if half&3==3:check(decode_jal(at+4)==(cont,0),'Trampoline continuation '+name)
        else:raise ValueError('Unexpected compressed trampoline; update audit decoder')
    check(payload[0x10670:0x10674]==bytes.fromhex('37850800') and payload[0x10678:0x1067c]==bytes.fromhex('13054596'),'Heap begin instructions moved')
    check(payload[0x1066c:0x10670]+payload[0x10674:0x10678]==m.lui_addi(11,0x8a960),'Heap end reservation')
    check(payload[0x1be98:0x1bff8]==stock[0x1ce98:0x1cff8],'Copied native flash helper changed')
    check(symbols['stock_tick']['address']==0x80033b92,'Hardware millisecond accessor')
    check(payload[0x12b92:0x12b9c]==bytes.fromhex('b7d7080003a5472f8280'),'Millisecond reads GPTMR counter')
    check(payload[0xe6d0:0xe6d8]==bytes.fromhex('9307803e3355f502'),'GPTMR clock divided by 1000')
    at=symbols['stock_keyboard_press_original']['address']-m.BASE
    check(payload[at:at+4]==bytes.fromhex('9307c5ff'),'Keyboard append trampoline instruction')
    check(decode_jal(at+4)==(0x800256f2,0),'Keyboard append trampoline continuation')
    spec=importlib.util.spec_from_file_location('trampoline_check',root/'check_input_trampolines.py')
    t=importlib.util.module_from_spec(spec);spec.loader.exec_module(t)
    trampoline_evidence=t.check_trampolines(out/'ae64-xinput-experimental.elf',stock=stock,image=image)
    baseline_elf=root.parent/'v0.14.7/ae64-xinput-experimental.elf'
    check(hashlib.sha256(baseline_elf.read_bytes()).hexdigest() ==
          '0e3b0facb30bc17a31b32bec56033bb4ae6e75700d513fd241d966c7ec86c92a','Pinned trampoline baseline ELF hash')
    baseline_trampolines=t.check_trampolines(baseline_elf,stock=stock)
    check(baseline_trampolines['executed_linked_trampoline_variants']==224,'Baseline trampoline coverage')
    (out/'baseline-trampoline-verification.json').write_text(json.dumps(baseline_trampolines,indent=2)+'\n')
    (out/'input-trampoline-verification.json').write_text(json.dumps(trampoline_evidence,indent=2)+'\n')
    sources=[*(root/'src').glob('*.c'),root/'board/board_port.c',root/'board/fn_storage.c',root/'board/gp_storage.c',root/'board/test_board.c',*managed_fixture];exe=work/('board-tests'+suffix)
    compile_command=[str(a.zig.resolve()),'cc',*host_target,*board_flags,'-DAE64_HOST_TEST','-std=c11','-O2','-Wall','-Wextra','-Werror','-I',str(root/'include'),*[str(x) for x in sources],'-o',str(exe)]
    subprocess.run(compile_command,check=True);test=subprocess.run(run_test(exe),check=True,text=True,capture_output=True);print(test.stdout.strip())
    range_source=root/'board/test_range_regression.c';range_stdout=None
    if range_source.exists():
        production_board_suites.append('range-regression')
        range_file=work/('range-tests'+suffix)
        range_command=[str(a.zig.resolve()),'cc',*host_target,*board_flags,'-DAE64_HOST_TEST','-std=c11','-O2','-Wall','-Wextra','-Werror','-I',str(root/'include'),*[str(x) for x in [*(root/'src').glob('*.c'),root/'board/board_port.c',root/'board/fn_storage.c',root/'board/gp_storage.c',range_source,*managed_fixture]],'-o',str(range_file)]
        subprocess.run(range_command,check=True)
        range_stdout=subprocess.check_output(run_test(range_file),text=True);print(range_stdout.strip())
    fn_tests={}
    if manifest.get('qol_controls'):
        board = root/'board'
        qol_test = work/('qol-settings-tests'+suffix)
        subprocess.run([str(a.zig.resolve()),'cc',*host_target,'-DAE64_HOST_TEST',
                        '-std=c11','-O2','-Wall','-Wextra','-Werror','-I',str(root/'include'),
                        *map(str,(board/'test_qol_settings.c',board/'qol_settings.c',*(root/'src').glob('*.c'))),
                        '-o',str(qol_test)],check=True)
        fn_tests['qol-settings']=subprocess.check_output(run_test(qol_test),text=True).strip()
        print(fn_tests['qol-settings'])
        # Keep the reference-band tests independent of the adjustable production classifier.
        legacy=work/('legacy-board'+suffix)
        legacy_command=[arg for arg in compile_command[:-2] if arg not in
                        ('-DAE64_QOL_CONTROLS','-DAE64_RECOVERY_V2',str(board/'qol_settings.c'),str(board/'recovery.c'))]
        subprocess.run([*legacy_command,'-o',str(legacy)],check=True)
        fn_tests['legacy-board']=subprocess.check_output(run_test(legacy),text=True).strip()
        print('Legacy classifier:',fn_tests['legacy-board'])
        if manifest['qol_controls']==2:
            binary=work/('recovery-v2'+suffix)
            subprocess.run([str(a.zig.resolve()),'cc',*host_target,*board_flags,'-DAE64_HOST_TEST',
                            '-std=c11','-O2','-Wall','-Wextra','-Werror','-I',str(root/'include'),
                            *map(str,(board/'test_recovery.c',board/'recovery.c',board/'qol_settings.c',*(root/'src').glob('*.c'))),
                            '-o',str(binary)],check=True)
            fn_tests['recovery-v2']=subprocess.check_output(run_test(binary),text=True).strip()
            print(fn_tests['recovery-v2'])
    if 'safe-mode' in active and not a.wasi:
        binary=work/('power-on-sensor'+suffix)
        subprocess.run([str(a.zig.resolve()),'cc',*host_target,'-DAE64_POWER_ON_SENSOR_TEST',
                        '-std=c11','-O2','-Wall','-Wextra','-Werror',
                        str(root/'board/power_on_sensor.c'),str(root/'board/test_power_on_sensor.c'),
                        '-o',str(binary)],check=True)
        fn_tests['power-on-sensor']=subprocess.check_output([*run_test(binary),str(a.stock)],text=True).strip()
        print(fn_tests['power-on-sensor'])
    for name, define, source in (
        ('adc-observation','AE64_ADC_OBSERVATION','test_adc_observation.c'),
        ('profile-cycle','AE64_PROFILE_CYCLE','test_profile_cycle.c'),
    ):
        production_board_suites.append(name)
        binary=work/(name+suffix)
        sources=[*(root/'src').glob('*.c'),*(root/'board'/item for item in
                  ('board_port.c','fn_storage.c','gp_storage.c',source)),*managed_fixture]
        subprocess.run([str(a.zig.resolve()),'cc',*host_target,*[flag for flag in board_flags if flag!='-D'+define],'-DAE64_HOST_TEST','-D'+define,
                        '-std=c11','-O2','-Wall','-Wextra','-Werror','-I',str(root/'include'),
                        *(str(item) for item in sources),'-o',str(binary)],check=True)
        fn_tests[name]=subprocess.check_output(run_test(binary),text=True).strip()
        print(fn_tests[name])
    transport_model=root/'board/test_native_usb_transport.c'
    if transport_model.exists():
        for name, flags in (('native-usb-transport',[]),('native-usb-ep2-diagnostic',['-DAE64_EP2_DIAGNOSTIC']),
                            ('native-usb-writeback-probe',['-DAE64_EP2_DIAGNOSTIC','-DAE64_USB_DEFERRED_PROBE'])):
            binary=work/(name+suffix)
            subprocess.run([str(a.zig.resolve()),'cc',*host_target,'-DAE64_HOST_TEST','-DAE64_NATIVE_USB_MODEL',*flags,
                            '-std=c11','-O2','-Wall','-Wextra','-Werror','-I',str(root/'include'),
                            str(root/'board/native_usb_transport.c'),str(transport_model),'-o',str(binary)],check=True)
            fn_tests[name]=subprocess.check_output(run_test(binary),text=True).strip()
            print(fn_tests[name])
    binary=work/('native-usb-aux'+suffix)
    subprocess.run([str(a.zig.resolve()),'cc',*host_target,'-std=c11','-O2','-Wall','-Wextra','-Werror',
                    str(root/'board/test_native_usb_aux.c'),'-o',str(binary)],check=True)
    fn_tests['native-usb-aux']=subprocess.check_output(run_test(binary),text=True).strip()
    print(fn_tests['native-usb-aux'])
    runtime_test=work/('runtime-memory'+suffix)
    subprocess.run([str(a.zig.resolve()),'cc',*host_target,'-std=c11','-Os','-Wall','-Wextra','-Werror','-fno-builtin',
                    '-Dmemcpy=ae64_runtime_memcpy','-Dmemset=ae64_runtime_memset','-Dmemmove=ae64_runtime_memmove',
                    str(root/'board/runtime.c'),str(root/'board/test_runtime_memory.c'),'-o',str(runtime_test)],check=True)
    fn_tests['runtime-memory']=subprocess.check_output(run_test(runtime_test),text=True).strip()
    print(fn_tests['runtime-memory'])
    rgb565_test=work/('rgb565'+suffix)
    subprocess.run([str(a.zig.resolve()),'cc',*host_target,'-std=c11','-O2','-Wall','-Wextra','-Werror','-I',str(root/'include'),str(root/'board/test_rgb565.c'),'-o',str(rgb565_test)],check=True)
    fn_tests['rgb565']=subprocess.check_output(run_test(rgb565_test),text=True).strip();print(fn_tests['rgb565'])
    led_test=work/('led-encode24'+suffix)
    subprocess.run([str(a.zig.resolve()),'cc',*host_target,'-std=c11','-O2','-Wall','-Wextra','-Werror',
                    str(root/'board/test_led_encode.c'),'-o',str(led_test)],check=True)
    fn_tests['led-encode24']=subprocess.check_output(run_test(led_test),text=True).strip();print(fn_tests['led-encode24'])
    for name,extra in [('fn-protocol',[root/'board/test_fn_rgb.c']),('vendor-malformed',[root/'board/test_vendor_malformed.c']),('fn-storage',[root/'board/fn_storage.c',root/'board/gp_storage.c',root/'board/test_fn_storage.c']),('gp-storage',[root/'board/gp_storage.c',root/'board/test_gp_storage.c']),('gp-board',[root/'board/board_port.c',root/'board/fn_storage.c',root/'board/gp_storage.c',root/'board/test_gp_board.c']),('main-rgb',[root/'board/board_port.c',root/'board/fn_storage.c',root/'board/gp_storage.c',root/'board/test_main_rgb.c']),('fn-board',[root/'board/board_port.c',root/'board/fn_storage.c',root/'board/gp_storage.c',root/'board/test_fn_board.c']),('usb-switch',[root/'board/board_port.c',root/'board/fn_storage.c',root/'board/gp_storage.c',root/'board/test_usb_switch.c']),('rollover',[root/'board/board_port.c',root/'board/fn_storage.c',root/'board/gp_storage.c',root/'board/test_rollover.c']),('keyboard-release',[root/'board/board_port.c',root/'board/fn_storage.c',root/'board/gp_storage.c',root/'board/test_keyboard_release.c']),('layer-continuity',[root/'board/board_port.c',root/'board/fn_storage.c',root/'board/gp_storage.c',root/'board/test_layer_continuity.c']),('native-input',[root/'board/board_port.c',root/'board/fn_storage.c',root/'board/gp_storage.c',root/'board/test_native_input.c']),('scan-performance',[root/'board/board_port.c',root/'board/fn_storage.c',root/'board/gp_storage.c',root/'board/test_scan_performance.c']),('ledger-policy',[root/'board/test_ledger_policy.c']),('physical-cache',[root/'tests/test_physical_cached.c']),('transactional-storage',[root/'portable/ae64_transactional_storage.c',root/'tests/test_transactional_storage.c']),('real-timing',[root/'board/board_port.c',root/'board/fn_storage.c',root/'board/gp_storage.c',root/'board/test_real_timing.c'])]:
        has_board=root/'board/board_port.c' in extra
        if has_board:production_board_suites.append(name)
        fixture=managed_fixture if has_board else []
        command=[str(a.zig.resolve()),'cc',*host_target,*board_flags,'-DAE64_HOST_TEST','-std=c11','-O2','-Wall','-Wextra','-Werror','-I',str(root/'include'),*[str(x) for x in [*(root/'src').glob('*.c'),*extra,*fixture]],'-o',str(work/(name+suffix))]
        subprocess.run(command,check=True)
        result=subprocess.check_output(run_test(work/(name+suffix)),text=True).strip();print(result);fn_tests[name]=result
    harness=work/('fn-harness'+suffix)
    subprocess.run([str(a.zig.resolve()),'cc',*host_target,'-std=c11','-O2','-Wall','-Wextra','-Werror','-I',str(root/'include'),*[str(x) for x in [*(root/'src').glob('*.c'),root/'board/test_fn_harness.c']],'-o',str(harness)],check=True)
    client_test=root.parents[3]/'tests/lighting/fn-protocol-tests.cjs'
    fn_tests['browser_firmware']=subprocess.check_output(['node',str(client_test),'--harness',str(harness)],text=True,encoding='utf-8').strip();print(fn_tests['browser_firmware'])
    gamepad_harness=work/('gamepad-harness'+suffix)
    gamepad_sources=[root/'src'/name for name in ('ae64_gamepad.c','ae64_gamepad_physical.c','ae64_gamepad_protocol.c')]
    gamepad_sources.append(root.parent/'portable-reference/tests/protocol_harness.c')
    subprocess.run([str(a.zig.resolve()),'cc',*host_target,'-std=c11','-O2','-Wall','-Wextra','-Werror','-I',str(root/'include'),*[str(x) for x in gamepad_sources],'-o',str(gamepad_harness)],check=True)
    gamepad_test=root.parents[3]/'tests/gamepad/protocol-tests.cjs'
    fn_tests['gamepad_browser_firmware']=subprocess.check_output(['node',str(gamepad_test),str(gamepad_harness)],text=True,encoding='utf-8').strip();print(fn_tests['gamepad_browser_firmware'])
    # Independently packetize/reassemble the complete image, including its prefix.
    rebuilt=bytearray();count=0
    for off in range(0,len(image),56):
        chunk=image[off:off+56];packet=(bytes([8,2])+struct.pack('<IH',off,len(chunk))+chunk).ljust(64,b'\0')
        address,length=struct.unpack_from('<IH',packet,2);check(address==len(rebuilt) and length<=56,'Flash packet offset/length');rebuilt+=packet[8:8+length];count+=1
    check(rebuilt==image,'Flash packet round trip')
    evidence={'offline_only':True,'host_runtime':'node-wasi' if a.wasi else 'native','image_sha256':manifest['image_sha256'],'image_bytes':len(image),'static_checks':'container, original-byte preservation, ELF sections, ABI, hook destinations, trampolines, heap boundaries, native flash helpers, packet round trip','fn_tests':fn_tests,'board_test_stdout':test.stdout.strip(),'board_test_command':compile_command,'flash_packets':count,'hardware_boot':False,'windows_xinput':False,'bootloader_acceptance':False,'flashed':False}
    if range_stdout:evidence['range_regression_stdout']=range_stdout.strip()
    evidence.update(elf_sha256=manifest['elf_sha256'],source_hashes_verified=len(manifest['source_sha256']),
                    stack_bytes={'frame':max(frames.values()),'linked':stack['largest_bytes'],
                                 'callback':stack['callback_expanded']['largest_bytes']},
                    board_test_feature_flags=board_flags,
                    production_board_suites=production_board_suites,
                    production_board_managed_linkage=[file.relative_to(root).as_posix() for file in managed_fixture],
                    managed_transport_model=fn_tests.get('native-usb-transport'),
                    sanitizer=a.sanitizer,
                    sanitizer_runtime=('MSVC x64 '+a.asan_msvc_root.name if a.asan_msvc_root else None),
                    flash_audit=flash_audit,flash_negative_tests=flash_negative_tests,
                    stack_audit_tests=stack_audit.stderr.strip(),
                    web_driver_image_gate='Catalog images require exact hash and identity matches. Endgame also requires device recovery verification before transfer.',
                    trampoline_audit=trampoline_evidence,baseline_trampoline_variants=224)
    filename='verification'+('-'+a.sanitizer if a.sanitizer else '')+'.json'
    (out/filename).write_text(json.dumps(evidence,indent=2)+'\n',encoding='utf8')
    manifest['verified']['host_tests']=True;manifest['verified']['static_image_audit']=True
    (out/'build-manifest.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf8')
    print('PASS: complete image audit;',count,'flash packets; no hardware accessed.')
if __name__=='__main__':main()
