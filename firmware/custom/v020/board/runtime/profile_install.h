static bool oem_main_ready(uint8_t p) {
    return p<STOCK_PROFILE_COUNT && state.profile_valid && p==state.profile &&
        p==main_rgb_loaded_profile && !(load32(STOCK_DEFERRED_FLAGS)&STOCK_PROFILE_SWITCH_PENDING) &&
        !(load32(STOCK_FLAGS)&STOCK_PROFILE_ACTION_BLOCK);
}
static bool main_flags_ok(const uint8_t *colors) {
    for(unsigned i=3;i<MAIN_RGB_BYTES;i+=4)if(colors[i]&&colors[i]!=255)return false;
    return true;
}
static bool main_matches(const struct rgb_metadata *m,const uint8_t *colors) {
    for(unsigned i=0;i<MAIN_RGB_BYTES;i++)if(m->source[i]!=colors[i])return false;
    return true;
}
void board_fn_save_hook(void) {
    if(state.initialized && state.profile!=load8(STOCK_ACTIVE_PROFILE))gp_load_current();
    const uint8_t *wire=state.initialized&&state.profile_valid?state.vendor.active:0;
    const uint8_t owner=due_main_owner;
    due_main_owner=0;
    const uint8_t *rgb=0;
    uint32_t revision=0;
    if(owner) {
        const uint8_t p=load8(STOCK_ACTIVE_PROFILE);
        if(owner==p+1 && oem_main_ready(p) && main_flags_ok(RAM(MAIN_RGB_MATRIX))) {
            rgb=RAM(MAIN_RGB_MATRIX);
            struct rgb_metadata m;
            if(main_rgb_metadata(main_rgb_image(p),p,&m)) {
                revision=m.revision;
                if(!main_matches(&m,rgb))++revision;
            } else revision=1;
        } else main_rgb_load_current();
    }
    /* The keymap save is mandatory even if Main was unchanged. */
    fn_save_ok=save_active_trailers(wire,state.vendor.revision,state.usb_preference_enabled,state.usb_saved_revision,rgb,revision);
    if(rgb) {
        if(!fn_save_ok)main_rgb_load_current();
        store32(STOCK_RGB_REFRESH_AT,0);
    }
}
static bool save_profile(const uint8_t *wire,uint32_t revision,bool enabled,uint32_t usb_revision) {
    return state.profile_valid&&state.profile==load8(STOCK_ACTIVE_PROFILE)&&
        save_active_trailers(wire,revision,enabled,usb_revision,0,0);
}
static void gp_load_current(void) {
    const uint8_t profile=load8(STOCK_ACTIVE_PROFILE);
    _Alignas(4) uint8_t wire[GP_WIRE_BYTES];
    struct gp_physical_config mapping;uint8_t transport;
    bool restored=profile<4 && gp_storage_restore(RAM(gp_storage_address(profile)),profile,wire,&mapping,&transport);
    uint32_t revision=state.vendor.initialized?state.vendor.revision+1u:(restored?mapping.revision:1u);
    if(!restored || (transport!=GP_CAP_XINPUT&&mapping.mode!=GP_OFF)) {
        copy(wire,default_profile,GP_WIRE_BYTES);
        if(!gp_wire_decode(wire,revision,gp_storage_ceiling,&mapping,&transport))return;
    }
    mapping.revision=revision;
    uint32_t saved=irq_lock();
#ifndef AE64_EP2_DIAGNOSTIC
    config_upload.owner=CONFIG_NONE;
#endif
    const uint64_t previous_owners=all_owners_locked();
    if(state.initialized&&profile!=state.profile&&previous_owners) {
        const uint32_t count=load32(STOCK_KEYBOARD_LEDGER_COUNT);
        const uint32_t kept=keyboard_policy_compact(RAM(STOCK_KEYBOARD_LEDGER),count,previous_owners);
        if(kept!=count) {
            store32(STOCK_KEYBOARD_LEDGER_COUNT,kept);
            store8(STOCK_KEYBOARD_LEDGER_DIRTY,1);
        }
        reset_owners_locked();
    }
    state.mapping=mapping;mapping_changed();state.profile=profile;state.profile_valid=profile<4;
    gp_vendor_publish(&state.vendor,wire,revision,GP_CAP_XINPUT|GP_CAP_USB_SWITCH|GP_CAP_USB_PERSISTENT|GP_CAP_PERSISTENT|GP_CAP_CURVE_POINTS|GP_CAP_DIAGNOSTICS|GP_CAP_REPORT_TUNING,gp_storage_ceiling,install,0);
    reset_physical();
    irq_unlock(saved);
}
static bool fn_read_metadata(void *user,uint8_t profile,uint8_t layer,struct rgb_metadata *metadata) {
    (void)user;
    if(layer==0&&profile<FN_RGB_PROFILES) {
        if(!main_rgb_metadata(main_rgb_image(profile),profile,metadata)) {
            *metadata=(struct rgb_metadata){.length=MAIN_RGB_BYTES,.enabled=true,.legacy=true};
            if(load32(SHARED_RGB_FLASH)==UINT32_C(0x20250508)&&load32(SHARED_RGB_FLASH+4)==UINT32_C(0x20260625))
                metadata->source=RAM(SHARED_RGB_FLASH+0x200u);
        }
        return true;
    }
    return fn_storage_metadata(fn_image(profile),profile,layer,metadata);
}
static bool fn_install(void *user,uint8_t profile,uint8_t layer,const uint8_t *colors,bool enabled,uint32_t revision) {
    (void)user;
    /* The native save serializes the active keymap. Never change this index
     * merely to save another profile, which would overwrite its keymap. */
    if(profile!=load8(STOCK_ACTIVE_PROFILE)||profile>=4||layer>3)return false;
    if(layer==0) {
        if(!enabled||main_rgb_loaded_profile!=profile||!state.profile_valid||state.profile!=profile)return false;
        if(!main_flags_ok(colors))return false;
        struct rgb_metadata stored;
        if(main_rgb_metadata(main_rgb_image(profile),profile,&stored) &&
           stored.revision==revision && main_matches(&stored,colors)) {
            if(oem_main_owner || due_main_owner)main_rgb_load_current();
            return true;
        }
        if(!save_active_trailers(state.vendor.active,state.vendor.revision,state.usb_preference_enabled,state.usb_saved_revision,colors,revision+1u))return false;
        retire_oem_main();
        if(colors!=RAM(MAIN_RGB_MATRIX))copy(RAM(MAIN_RGB_MATRIX),colors,MAIN_RGB_BYTES);
        store32(STOCK_RGB_REFRESH_AT,0);
        return true;
    }
    fn_ensure_current();
    if(!fn_colors.loaded||fn_colors.revision!=revision)return false;
    uint8_t bit=(uint8_t)(1u<<(layer-1u));
    uint8_t *layer_colors=fn_colors.data+(layer-1u)*FN_RGB_BYTES;
    if(enabled==((fn_colors.data[FN_STORAGE_COLORS]&bit)!=0)) {
        unsigned i=0;while(i<FN_RGB_BYTES&&layer_colors[i]==colors[i])i++;
        if(i==FN_RGB_BYTES)return true; /* A legacy record migrates on the next actual save. */
    }
    copy(layer_colors,colors,FN_RGB_BYTES);
    if(enabled)fn_colors.data[FN_STORAGE_COLORS]|=bit;
    else fn_colors.data[FN_STORAGE_COLORS]&=(uint8_t)~bit;
    fn_colors.revision++;
    /* Native flash helpers manage interrupts themselves. Keep this outside
     * irq_lock: one native helper unconditionally reenables interrupts. */
    board_fn_save_hook();
    if(!fn_save_ok)fn_load_current();
    store32(STOCK_RGB_REFRESH_AT,0);
    return fn_save_ok;
}

/* XS117 +FE5A natively maps nine packets of 15 BGRA slots, pitched at
 * 21 columns, to the 15x6 matrix. The live readout is a separate buffer.
 * Keep the native echo, timer and padding semantics. Only defined flags
 * may enter a CRC-protected MRG1 trailer. */
static bool stage_oem_colors(const uint8_t *q) {
    if(q[2]==1) {if(q[3]<=2)oem_strip_pending=true;return true;}
    if(q[2]||q[3]>8)return true; /* original factory error reply */
    /* Page eight contains padding only. Echo without creating a
     * profile override or erasing the shared sector. */
    if(q[3]==8) {if(!oem_main_owner)oem_main_owner=255;return true;}
    uint8_t p=load8(STOCK_ACTIVE_PROFILE);
    if(!oem_main_ready(p))return false;
    for(unsigned i=0;i<15;i++) {
        unsigned n=q[3]*15u+i;
        if(n<126 && n%21<15 && q[7+4*i] && q[7+4*i]!=255)return false;
    }
    oem_main_owner=p+1;
    return true;
}

static void flush_due_main(void) {
    uint8_t p=load8(STOCK_ACTIVE_PROFILE),owner=due_main_owner;
    due_main_owner=0;
    if(owner==p+1 && oem_main_ready(p)) {
        struct rgb_metadata meta;
        fn_read_metadata(0,p,0,&meta);
        if(fn_install(0,p,0,RAM(MAIN_RGB_MATRIX),true,meta.revision))return;
    }
    main_rgb_load_current();
}

/* Keep strict expiry and zero-idle in sync with timer_save_wait. */
static bool save_expired(uint32_t now,uint32_t due) {
    uint32_t elapsed=now-due;
    if(due==UINT32_C(0x80000000))elapsed<<=1;
    return due && elapsed && elapsed<UINT32_C(0x80000000);
}
/* Mirror the deferred comparisons, including equality and wrap.
 * The factory still owns every dirty bit and deadline. Only hand off if
 * the next native writer will be the keymap in this scheduler pass. */
static bool keymap_due_next(void) {
    const uint32_t now=load32(STOCK_DEFERRED_TICK);
    const uint32_t keymap=load32(STOCK_KEYMAP_DEADLINE);
    const uint32_t macro=load32(STOCK_MACRO_DEADLINE);
    return !(load32(STOCK_DEFERRED_FLAGS)&0xffu) && save_expired(now,keymap) &&
           !save_expired(now,macro);
}
void board_rgb_save_shared(void) {
    uint8_t owner=oem_main_owner;
    bool strip=oem_strip_pending;
    oem_main_owner=0;
    oem_strip_pending=false;
    if(strip || !owner)save_strip_with_legacy_main();
    if(owner && owner<=STOCK_PROFILE_COUNT) {
        due_main_owner=owner;
        if(!keymap_due_next())flush_due_main();
    }
}
