void board_fn_save_hook(void) {
    if(state.initialized && state.profile!=load8(STOCK_ACTIVE_PROFILE))gp_load_current();
    const uint8_t *wire=state.initialized&&state.profile_valid?state.vendor.active:0;
    fn_save_ok=save_active_trailers(wire,state.vendor.revision,state.usb_preference_enabled,state.usb_saved_revision,0,0);
}
static bool save_profile(const uint8_t *wire,uint32_t revision,bool enabled,uint32_t usb_revision) {
    return state.profile_valid&&state.profile==load8(STOCK_ACTIVE_PROFILE)&&
        save_active_trailers(wire,revision,enabled,usb_revision,0,0);
}
static void gp_load_current(void) {
    const uint8_t profile=load8(STOCK_ACTIVE_PROFILE);
    _Alignas(4) uint8_t wire[GP_WIRE_BYTES];
    uint32_t disk_revision=1;bool reserved_usb_default;
    bool restored=profile<4 && gp_storage_read(RAM(gp_storage_address(profile)),profile,wire,&reserved_usb_default,&disk_revision);
    if(!restored)copy(wire,default_profile,GP_WIRE_BYTES);
    uint16_t ceiling[GP_KEY_COUNT];for(unsigned i=0;i<GP_KEY_COUNT;i++)ceiling[i]=10000;
    uint32_t revision=state.vendor.initialized?state.vendor.revision+1u:disk_revision;
    struct gp_physical_config mapping;uint8_t transport;
    if(!gp_wire_decode(wire,revision,ceiling,&mapping,&transport) || (transport!=GP_CAP_XINPUT&&mapping.mode!=GP_OFF)) {
        copy(wire,default_profile,GP_WIRE_BYTES);
        gp_wire_decode(wire,revision,ceiling,&mapping,&transport);
    }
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
    gp_vendor_publish(&state.vendor,wire,revision,GP_CAP_XINPUT|GP_CAP_USB_SWITCH|GP_CAP_USB_PERSISTENT|GP_CAP_PERSISTENT|GP_CAP_CURVE_POINTS|GP_CAP_DIAGNOSTICS|GP_CAP_REPORT_TUNING,ceiling,install,0);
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
        for(unsigned i=3;i<MAIN_RGB_BYTES;i+=4)if(colors[i]&&colors[i]!=255)return false;
        struct rgb_metadata stored;
        if(main_rgb_metadata(main_rgb_image(profile),profile,&stored)&&stored.revision==revision) {
            unsigned i=0;
            while(i<MAIN_RGB_BYTES&&stored.source[i]==colors[i])i++;
            if(i==MAIN_RGB_BYTES)return true;
        }
        if(!save_active_trailers(state.vendor.active,state.vendor.revision,state.usb_preference_enabled,state.usb_saved_revision,colors,revision+1u))return false;
        copy(RAM(MAIN_RGB_MATRIX),colors,MAIN_RGB_BYTES);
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
