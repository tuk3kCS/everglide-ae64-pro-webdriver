"""Endgame boot, QOL and Profile Cycle on the XS117 0.1.3.0 file map.

Offsets include the 4096-byte container header. v0.19.3 allows both confirmation steps
on Factory USB without changing the bootloader or persisted proof format. The only legacy format added
to a stock reader is the dense 0.1.0.0 calibration table used by v0.16.2.
"""
from pathlib import Path


def patches():
    return [
        (0x6d90, 'efe03027', 'board_dual_usb_publish_mouse', 1),
        (0x8aa0, 'efe09ff4', 'board_profile_scan_release', 1),
        (0xd5e0, 'e314f7f4', 'board_calibration_stamp', 0),
        (0x10610, 'efd02fbe', 'board_profile_deferred', 1),
        (0x106be, 'ef504036', 'board_power_on_startup', 1),
    ]


def pointer_patches():
    return [(0x1a8e8, '6c4f0280', 'board_profile_cycle')]


def substitutions():
    return []


def symbols():
    return dict(stock_power_on_rgb=0x80035a22, stock_recovery_uid=0x800309fe,
                stock_recovery_restart=0x80030492, stock_profile_deferred=0x8002d9f2,
                stock_profile_one=0x80024d18, stock_profile_two=0x80024d50,
                stock_profile_three=0x80024d88, stock_profile_four=0x80024dc2,
                stock_calibration_type=0x8002d5e4, stock_calibration_raw=0x8002d5f2,
                stock_calibration_reject=0x8002d528)


# +D524 has already validated word 0 (20250508). The 013 native reader
# accepts dense records at page +8, or tagged, packed records at page +16.
# The 010 writer at +C1A6 stores 126 records of 10 bytes at page +8. Its
# slot selector table matches 013 byte for byte. Never let an 010 stamp
# select the packed decoder. No RAM/stack expansion, writes or extra reads
# on the 013 fast path. Preserve the original loader's ra.
_CALIBRATION = """
    .balign 4
    .globl board_calibration_stamp
    .type board_calibration_stamp,@function
board_calibration_stamp:
    bne a4,a5,.Lcheck_legacy_calibration
    j stock_calibration_type
.Lcheck_legacy_calibration:
    li a5,0x20260929
    bne a4,a5,.Lbad_calibration
    lw a4,24(sp)
    li a5,0x584b4331
    beq a4,a5,.Lbad_calibration
    j stock_calibration_raw
.Lbad_calibration:
    j stock_calibration_reject
    .size board_calibration_stamp,.-board_calibration_stamp
"""


def transform(filename, text):
    filename = Path(filename).name
    # This port is isolated from earlier builds. A startup can arm only the
    # next step and only from an intact device-bound record. Keep the true
    # dual-USB selector, so startup never acts like preparation firmware.
    edits = {
        'recovery.c': [
            # Reject stale startup observations before advertising a pending
            # confirmation. A transient invalid live ADC sample is retryable.
            ('bool recovery_read(struct recovery_record *r,const struct qol_settings *s) {',
             '''static uint8_t classify(const struct power_on_sensor_capture *,const struct recovery_record *);
bool recovery_read(struct recovery_record *r,const struct qol_settings *s) {'''),
            ('#ifdef AE64_DUAL_USB\n        *r=', '        session.pending=0;\n#ifdef AE64_DUAL_USB\n        *r='),
            ('    return true;\n}\nbool recovery_append', '''    if(session.pending && (session.pending!=r->progress ||
       session.preference!=r->preference || classify(board_recovery_capture(),r)!=
       (session.pending==1?BOOT_NORMAL:BOOT_ESCAPE_SPACE)))session.pending=0;
    return true;
}
bool recovery_append'''),
            ('    recovery_read(&r,s);', '    const bool intact=recovery_read(&r,s);'),
            ('if(!dual && session.identity && r.preference) {',
             'if(dual && intact && !session.invalidated && session.identity && r.preference) {'),
            ('return r.progress==RECOVERY_PROVEN;', 'return intact && r.progress==RECOVERY_PROVEN;'),
            ('if(changed || !pref || pref!=r->preference || op!=session.pending',
             'if(session.invalidated || changed || !pref || pref!=session.preference || pref!=r->preference || op!=session.pending'),
        ],
        'power_on_startup.S': [('j stock_power_on_rgb', 'j ns_init')],
        'power_on_sensor.c': [
            ('0x8003b638', '0x8003d5a0'),
            ('0x86bb8', '0x876d0'),
            ('#define CALIBRATION_STAMP_1 UINT32_C(0x20260929)',
             '#define CALIBRATION_STAMP_1 UINT32_C(0x20260625)'),
            ('&& read32(CALIBRATION_PAGE + 4u) == CALIBRATION_STAMP_1)',
             '&&\n        (read32(CALIBRATION_PAGE + 4u) == CALIBRATION_STAMP_1 ||\n'
             '         (read32(CALIBRATION_PAGE + 4u) == UINT32_C(0x20260929) &&\n'
             '          read32(CALIBRATION_PAGE + 8u) != UINT32_C(0x584b4331))))'),
        ],
        'power_on_keymap.c': [('0x82ba9', '0x836c1'), ('0x8003b638', '0x8003d5a0')],
        'profile_cycle.S': [
            ('0x80026B9A', '0x800279E8'), ('event in s3', 'event in s5'),
            ('bne s3,a5,.Lreturn', 'bne s5,a5,.Lreturn'),
        ],
        'board_port.c': [
            # Use the same live sensor eligibility for GET and confirmation.
            ('static bool qol_request(const uint8_t *q,uint8_t *r) {', """
static bool recovery_sensor_valid(unsigned slot,uint16_t raw) {
    const uintptr_t addr=PERFORMANCE_BASE+slot*STOCK_PERFORMANCE_COLUMN_STRIDE;
    const uint16_t bottom=load16(addr+6u);
    return raw && raw!=UINT16_MAX && bottom && bottom!=UINT16_MAX &&
           load8(addr+STOCK_PERFORMANCE_CALIBRATION)==1;
}
static bool qol_request(const uint8_t *q,uint8_t *r) {"""),
            ("""        const uintptr_t addr=PERFORMANCE_BASE+slot*STOCK_PERFORMANCE_COLUMN_STRIDE;
        const uint16_t raw=load16(RECORD_BASE+slot*STOCK_RECORD_COLUMN_STRIDE+0x18u);
        const uint16_t bottom=load16(addr+6u);
        if(raw&&raw!=UINT16_MAX&&bottom&&bottom!=UINT16_MAX&&load8(addr+STOCK_PERFORMANCE_CALIBRATION)==1)""",
             """        const uint16_t raw=load16(RECORD_BASE+slot*STOCK_RECORD_COLUMN_STRIDE+0x18u);
        if(recovery_sensor_valid(slot,raw))"""),
            # GET-only status bit. SET without this bit just needs a new boot.
            ('    r[28]=proof.progress;', '''    r[28]=proof.progress;
    if(!bytes && !intact_before && proof.progress==RECOVERY_SET && proof.preference)
        r[11]=1; /* invalidated recovery record, explicit re-arm required */'''),
            ('    recovery_read(&proof,&saved);', '    const bool intact_before=recovery_read(&proof,&saved);'),
            ('        const bool install=false;', """        const bool install=false;
        const bool confirm=op==1 || op==2;
        if(confirm && (!intact_before || board_power_on_managed_usb() ||
             !recovery_sensor_valid(POWER_ON_ESCAPE_SLOT,load16(RECORD_BASE+POWER_ON_ESCAPE_SLOT*STOCK_RECORD_COLUMN_STRIDE+0x18u)) ||
             !recovery_sensor_valid(POWER_ON_SPACE_SLOT,load16(RECORD_BASE+POWER_ON_SPACE_SLOT*STOCK_RECORD_COLUMN_STRIDE+0x18u)))) {
            r[8]=GP_VENDOR_CONFLICT;return true;
        }"""),
            ('(install&&(profile_cycle_protected()||state.cycle.pending))',
             '((install||confirm||edit||op==3)&&(profile_cycle_protected()||state.cycle.pending))'),
            # Explicit op 3 lets a stale calibrated record become SET again.
            # Do not write on GET, on an empty record or for a redundant clear.
            ('op==3&&proof.progress<RECOVERY_REST',
             'op==3&&proof.progress<RECOVERY_REST&&(intact_before||proof.progress!=RECOVERY_SET||!pref)'),
            ('saved.mouse_speed!=next.mouse_speed||proof.preference!=pref)',
             'saved.mouse_speed!=next.mouse_speed||proof.preference!=pref||'
             '(confirm&&proof.progress!=op+1u))'),
            # During +D9CE the stock loader must populate the native
            # profile even though sensors and USB are not ready yet.
            # Custom overlays were redundantly decoded a second time
            # in board_usb_initialize. Leave the pre-probe path native.
            ('stock_fn_load_original();fn_load_current();main_rgb_load_current();',
             'stock_fn_load_original();\n'
             '    if(!state.initialized)return;\n'
             '    fn_load_current();main_rgb_load_current();'),
            # The native +105EC worker that consumes incoming commands
            # is created only at +106EA, after +106C2 returns. On a forced
            # keyboard boot EP0, endpoint callbacks and protocol contexts
            # are needed before native init. Profile contents are not.
            ('    gp_load_current();\n    fn_rgb_init(&fn_protocol,',
             '    const bool defer_profiles=boot_keyboard_only();\n'
             '    if(!defer_profiles)gp_load_current();\n'
             '    fn_rgb_init(&fn_protocol,'),
            ('    fn_protocol.main_per_profile=true;\n    fn_load_current();main_rgb_load_current();',
             '    fn_protocol.main_per_profile=true;\n'
             '    if(!defer_profiles){fn_load_current();main_rgb_load_current();}'),
            ('    if(status)state.usb_startup=USB_STARTUP_OFF;\n    return status;',
             '    if(status)state.usb_startup=USB_STARTUP_OFF;\n'
             '    else if(defer_profiles){gp_load_current();fn_load_current();main_rgb_load_current();}\n'
             '    return status;'),
            ('0x8d2d4u', '0x8de20u'),
            ('0x8d26cu', '0x8dd94u'), ('0x8d270u', '0x8dd98u'),
            ('0x8d274u', '0x8dd9cu'), ('0x8d278u', '0x8dda0u'),
        ],
    }
    for before, after in edits.get(filename, ()):
        if text.count(before) != 1:
            raise ValueError(f'{filename}: recovery source changed at {before}')
        text = text.replace(before, after)
    if filename == 'power_on_startup.S':
        text += _CALIBRATION
    return text
