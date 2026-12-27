#ifdef AE64_QOL_CONTROLS
static uint16_t qol_get16(const uint8_t *p) { return (uint16_t)(p[0]|(unsigned)p[1]<<8); }
static void qol_put16(uint8_t *p,uint16_t v) { p[0]=(uint8_t)v;p[1]=(uint8_t)(v>>8); }

static bool recovery_sensor_valid(unsigned slot,uint16_t raw) {
    const uintptr_t addr=PERFORMANCE_BASE+slot*STOCK_PERFORMANCE_COLUMN_STRIDE;
    const uint16_t bottom=load16(addr+6u);
    return raw && raw!=UINT16_MAX && bottom && bottom!=UINT16_MAX &&
           load8(addr+STOCK_PERFORMANCE_CALIBRATION)==1;
}
static bool qol_request(const uint8_t *q,uint8_t *r) {
    if(q[0]!=0x10||q[1]!=QOL_COMMAND||get32(q+4)!=UINT32_C(0x31504741))return false;
    clear(r,64);copy(r,q,8);
    const uint8_t bytes=q[9];
#ifdef AE64_RECOVERY_V2
    if(q[2]!=1||q[8]||(bytes!=0&&bytes!=12)) { r[8]=GP_VENDOR_FORMAT;return true; }
    struct qol_settings saved=qol_latest();
    struct recovery_record proof;
    const bool intact_before=recovery_read(&proof,&saved);
#ifndef AE64_DUAL_USB
    /* Use the same effective limits as startup, including for mouse-only
     * saves. A user may explicitly enter the same numbers as a legacy pair. */
    saved.pressed_max=proof.pressed;
    saved.released_min=proof.released;
#endif
    const uint8_t profile=load8(STOCK_ACTIVE_PROFILE);
    if(bytes) {
        struct qol_settings next={get32(q+10),qol_get16(q+14),qol_get16(q+16),qol_get16(q+18)};
        const uint8_t pref=q[20],op=q[21];
        const bool edit=next.pressed_max!=saved.pressed_max || next.released_min!=saved.released_min ||
            pref!=proof.preference;
        const bool speed=next.mouse_speed!=saved.mouse_speed;
#ifdef AE64_DUAL_USB
        const bool install=false;
        const bool confirm=op==1 || op==2;
        if(confirm && (!intact_before || board_power_on_managed_usb() ||
             !recovery_sensor_valid(POWER_ON_ESCAPE_SLOT,load16(RECORD_BASE+POWER_ON_ESCAPE_SLOT*STOCK_RECORD_COLUMN_STRIDE+0x18u)) ||
             !recovery_sensor_valid(POWER_ON_SPACE_SLOT,load16(RECORD_BASE+POWER_ON_SPACE_SLOT*STOCK_RECORD_COLUMN_STRIDE+0x18u)))) {
            r[8]=GP_VENDOR_CONFLICT;return true;
        }
#else
        const bool install=op==RECOVERY_INSTALL_RESET;
#endif
        /* The install command echoes all current fields. Only firmware can
         * substitute the sentinel. Normal edits still require real limits. */
        if(!qol_valid(&next)||pref>USB_MANAGED||(op>4&&!install)||(op&&(edit||speed)))r[8]=GP_VENDOR_CONFIG;
        else if(next.revision!=saved.revision||state.usb_phase||UPLOAD_ACTIVE||!state.profile_valid||
                state.profile!=profile||state.suspended||state.usb_reset_pending||
                ((install||confirm||edit||op==3)&&(profile_cycle_protected()||state.cycle.pending))||
                ((edit||(op&&op!=4))&&profile!=0)||(load32(STOCK_DEFERRED_FLAGS)&STOCK_PROFILE_SWITCH_PENDING))
            r[8]=GP_VENDOR_CONFLICT;
        else if(op==4) {
            /* This handler is serialized with all flash calls. Do not enter
             * the updater, rewrite a marker, or allow a warm reset to provide
             * either of the mandatory startup samples. The pinned factory
             * tail only writes PPOR.SOFTWARE_RESET and waits for reset. */
            const uint32_t mask=irq_lock();
            if(proof.progress!=RECOVERY_PROVEN || profile_cycle_protected() || state.cycle.pending ||
               load8(STOCK_VENDOR_RING_READ)!=load8(STOCK_VENDOR_RING_WRITE))r[8]=GP_VENDOR_CONFLICT;
            else stock_recovery_restart();
            irq_unlock(mask); /* reachable on rejection or a host mock only */
        }
        else if(edit||speed||(op&&!(op==3&&proof.progress<RECOVERY_REST&&(intact_before||proof.progress!=RECOVERY_SET||!pref)))) {
            if(install)next.pressed_max=next.released_min=UINT16_MAX;
            if(!++next.revision)next.revision=1;
            if(!profile&&!recovery_edit(&proof,&next,pref,op,board_recovery_capture())) {
                r[8]=GP_VENDOR_CONFIG;return true;
            }
            recovery_consume();
            const bool ok=save_active_trailers_impl(state.vendor.active,state.vendor.revision,state.usb_preference_enabled,
                                                   state.usb_saved_revision,0,0,&next,profile?0:&proof);
            saved=qol_latest();
            board_qol_set_speed(saved.mouse_speed);
            const bool intact=recovery_read(&proof,&saved);
            if(!ok||(!profile&&!intact)||saved.revision!=next.revision||
               saved.pressed_max!=next.pressed_max||saved.released_min!=next.released_min||
               saved.mouse_speed!=next.mouse_speed||proof.preference!=pref||(confirm&&proof.progress!=op+1u))r[8]=GP_VENDOR_STORAGE;
        }
        if(r[8])return true;
    }
    r[9]=24;r[10]=2;r[26]=proof.preference;r[27]=USB_FACTORY;
#ifdef AE64_DUAL_USB
    if(board_power_on_managed_usb())r[27]=USB_MANAGED;
#endif
    r[28]=proof.progress;
    if(!bytes && !intact_before && proof.progress==RECOVERY_SET && proof.preference)
        r[11]=1; /* invalidated recovery record, explicit re-arm required */
    uint8_t status[POWER_ON_STATUS_BYTES];
    board_power_on_status(status);
    r[29]=status[2];r[30]=recovery_confirmable();
    r[32]=profile;r[33]=recovery_at_boot();
    for(unsigned i=0;i<2;i++) {
        const unsigned slot=i?POWER_ON_SPACE_SLOT:POWER_ON_ESCAPE_SLOT;
        const uint16_t raw=load16(RECORD_BASE+slot*STOCK_RECORD_COLUMN_STRIDE+0x18u);
        if(recovery_sensor_valid(slot,raw))
            r[31]|=(uint8_t)(1u<<i);
        qol_put16(r+22+2*i,raw);
    }
#else
    if(q[2]!=1||q[8]||(bytes!=0&&bytes!=10)) { r[8]=GP_VENDOR_FORMAT;return true; }
    struct qol_settings saved=qol_latest();
    if(bytes) {
        struct qol_settings next={get32(q+10),qol_get16(q+14),qol_get16(q+16),qol_get16(q+18)};
        if(!qol_valid(&next))r[8]=GP_VENDOR_CONFIG;
        else if(next.revision!=saved.revision||state.usb_phase||UPLOAD_ACTIVE||!state.profile_valid||
                state.profile!=load8(STOCK_ACTIVE_PROFILE)||(load32(STOCK_DEFERRED_FLAGS)&STOCK_PROFILE_SWITCH_PENDING))
            r[8]=GP_VENDOR_CONFLICT;
        else if(next.pressed_max!=saved.pressed_max||next.released_min!=saved.released_min||next.mouse_speed!=saved.mouse_speed) {
            if(!++next.revision)next.revision=1;
            const bool ok=save_active_trailers_impl(state.vendor.active,state.vendor.revision,state.usb_preference_enabled,
                                                   state.usb_saved_revision,0,0,&next);
            saved=qol_latest();
            board_qol_set_speed(saved.mouse_speed);
            if(!ok||saved.revision!=next.revision)r[8]=GP_VENDOR_STORAGE;
        }
        if(r[8])return true;
    }
    r[9]=16;r[10]=1;
#endif
    qol_put16(r+12,saved.pressed_max);qol_put16(r+14,saved.released_min);qol_put16(r+16,saved.mouse_speed);
    for(unsigned i=0;i<4;++i)r[18+i]=(uint8_t)(saved.revision>>(8*i));
#ifndef AE64_RECOVERY_V2
    /* Native axis query 04:03 reads these halfwords and shifts them by four.
     * Read the published scanner values directly without reprogramming ADC. */
    qol_put16(r+22,load16(RECORD_BASE+POWER_ON_ESCAPE_SLOT*STOCK_RECORD_COLUMN_STRIDE+0x18u));
    qol_put16(r+24,load16(RECORD_BASE+POWER_ON_SPACE_SLOT*STOCK_RECORD_COLUMN_STRIDE+0x18u));
#endif
    return true;
}

void stock_native_usb_push(uintptr_t control,const uint8_t *report);
void board_qol_native_mouse(uintptr_t control,const uint8_t *report) {
    uint8_t shaped[5];
    const uint32_t saved=irq_lock();
    copy(shaped,report,sizeof(shaped));
    board_qol_motion(shaped,stock_tick());
    irq_unlock(saved);
    stock_native_usb_push(control,shaped);
}
#endif
