#include "lighting_options.h"
static const uint8_t *fn_image(uint8_t profile) { return RAM(fn_storage_address(profile)); }
static void fn_load_current(void) {
    uint8_t profile=load8(STOCK_ACTIVE_PROFILE);
    board_lighting_options=light_read(profile);
    if(profile<4)fn_storage_decode(&fn_colors,profile,fn_image(profile));
    else fn_colors.loaded=false;
}
static void fn_ensure_current(void) {
    if(!fn_colors.loaded||fn_colors.profile!=load8(STOCK_ACTIVE_PROFILE))fn_load_current();
}
static const uint8_t *main_rgb_image(uint8_t profile) { return RAM(main_rgb_address(profile)); }
static void main_rgb_legacy(uint8_t *colors) {
    if(load32(SHARED_RGB_FLASH)==UINT32_C(0x20250508)&&load32(SHARED_RGB_FLASH+4)==UINT32_C(0x20260625))
        copy(colors,RAM(SHARED_RGB_FLASH+0x200u),MAIN_RGB_BYTES);
    else clear(colors,MAIN_RGB_BYTES);
}
/* Only the factory foreground dispatcher and deferred save task use
 * these fields. A new load or an accepted FNR1 write retires the old
 * owner even when the new profile number happens to be identical. */
static uint8_t oem_main_owner; /* zero idle, 1..4 active, 255 cancelled */
static bool oem_strip_pending;
/* Valid only between +da8c and +db2a of one foreground scheduler pass. */
static uint8_t due_main_owner;
static void retire_oem_main(void) {
    due_main_owner=0;
    if(oem_main_owner)oem_main_owner=255;
}
static void main_rgb_load_current(void) {
    retire_oem_main();
    uint8_t profile=load8(STOCK_ACTIVE_PROFILE);
    main_rgb_loaded_profile=profile;
    if(profile>=FN_RGB_PROFILES)return;
    uint8_t *matrix=RAM(MAIN_RGB_MATRIX);uint32_t revision;
    if(!main_rgb_read(main_rgb_image(profile),profile,matrix,&revision))main_rgb_legacy(matrix);
}
static __attribute__((noinline)) void save_strip_with_legacy_main(void) {
    /* The native strip save erases and rewrites both areas. Save the original
     * shared Main colors there so unconfigured slots keep the same baseline. */
    uint8_t active[MAIN_RGB_BYTES],*matrix=RAM(MAIN_RGB_MATRIX);
    copy(active,matrix,sizeof(active));main_rgb_legacy(matrix);
    stock_rgb_save_original();
    copy(matrix,active,sizeof(active));
}
void board_fn_load_hook(void) {
    if(state.initialized)native_socd_cancel(state.native_socd);
    stock_fn_load_original();
    if(!state.initialized)return;
    fn_load_current();main_rgb_load_current();
    /* A profile switch while Fn is held must still release its original
     * physical press, even if the newly loaded layer maps that key differently. */
    fn_reconcile();fn_transition();
    store32(STOCK_RGB_REFRESH_AT,0);
    if(state.initialized)gp_load_current();
}
static void program_active_trailer(uintptr_t address,uint32_t bytes,const uint8_t *data) {
    const uint8_t profile=load8(STOCK_ACTIVE_PROFILE);
    if(profile>=STOCK_PROFILE_COUNT||((uintptr_t)data&3u))return;
    /* Exact word-aligned writes in the active, native-owned keymap erase pair. */
    const uintptr_t offset=address-stock_keymap_address(profile);
    if((offset==LIGHT_OFFSET&&bytes==LIGHT_BYTES)||
       (offset==FN_STORAGE_OFFSET&&bytes==FN_STORAGE_HEADER)||
       (offset==FN_STORAGE_OFFSET+FN_STORAGE_HEADER&&bytes==FN_STORAGE_BYTES)||
       (offset==GP_STORAGE_OFFSET&&bytes==GP_STORAGE_HEADER)||
       (offset==GP_STORAGE_OFFSET+GP_STORAGE_HEADER&&bytes==GP_WIRE_BYTES)||
       (offset==GP_USB_STORAGE_OFFSET&&bytes==GP_USB_STORAGE_BYTES)||
#ifdef AE64_QOL_CONTROLS
       (offset==QOL_OFFSET&&bytes==QOL_BYTES)||
#ifdef AE64_RECOVERY_V2
       (profile==0&&offset==RECOVERY_OFFSET&&bytes==sizeof(struct recovery_record))||
#endif
#endif
       (offset==MAIN_RGB_OFFSET&&bytes==16u)||
       (offset==MAIN_RGB_OFFSET+16u&&bytes==MAIN_RGB_BYTES))stock_flash_program(address,bytes,data);
}
/* +d3e8 returns no status. Verify both native header words and all
 * 126 packed records before publishing a recovery proof. Check after
 * writing the neighboring trailers so their writes are covered too. */
_Static_assert(STOCK_KEYMAP_BYTES-8u==126u*STOCK_ADVANCED_COLUMN_STRIDE &&
               STOCK_ADVANCED_BASE+STOCK_KEYMAP_BYTES-8u==PERFORMANCE_BASE &&
               !(STOCK_KEYMAP_BYTES%4u), "native keymap readback bounds");
static bool native_keymap_matches(uint8_t profile) {
    const uintptr_t base=stock_keymap_address(profile);
    if(load8(STOCK_ACTIVE_PROFILE)!=profile ||
       load32(base)!=UINT32_C(0x20250508) || load32(base+4)!=UINT32_C(0x20260625))return false;
    for(unsigned i=0;i<STOCK_KEYMAP_BYTES-8u;i+=4)
        if(load32(base+8u+i)!=load32(STOCK_ADVANCED_BASE+i))return false;
    return load8(STOCK_ACTIVE_PROFILE)==profile;
}
static __attribute__((noinline)) bool commit_active_trailers(uint8_t profile,const struct gp_checked_wire *wire,bool enabled,uint32_t usb_revision,
                                 const uint8_t *new_rgb,uint32_t rgb_revision
#ifdef AE64_QOL_CONTROLS
                                 ,const struct qol_settings *controls
#ifdef AE64_RECOVERY_V2
                                 ,const struct recovery_record *proof
#endif
#endif
                                 ) {
    if(profile!=load8(STOCK_ACTIVE_PROFILE))return false;
    fn_ensure_current();
    if(!fn_colors.loaded||fn_colors.profile!=profile)return false;
    _Alignas(4) uint8_t previous_rgb[MAIN_RGB_BYTES];
    if(!new_rgb&&main_rgb_read(main_rgb_image(profile),profile,previous_rgb,&rgb_revision))new_rgb=previous_rgb;
#ifdef AE64_QOL_CONTROLS
    struct qol_settings previous_controls;
    if(!controls&&qol_read(profile,&previous_controls))controls=&previous_controls;
#ifdef AE64_RECOVERY_V2
    struct recovery_record previous_proof;
    if(!profile&&!proof&&controls&&recovery_read(&previous_proof,controls))proof=&previous_proof;
#endif
#endif
    if(profile>=STOCK_PROFILE_COUNT || profile!=load8(STOCK_ACTIVE_PROFILE))return false;
    const uint8_t pending=light_edit;
    if(pending && (pending>>2)!=profile+1u)return false;
    const uint8_t lighting=pending?(pending&LIGHT_MASK):board_lighting_options;
    stock_fn_save_original();
    /* Verify each trailer independently. An earlier failure must not skip
     * the other records after the native erase. */
    bool fn_ok=fn_storage_append(&fn_colors,program_active_trailer,fn_image(profile));
    bool gp_ok=!wire||gp_append_checked(profile,wire,enabled,program_active_trailer,RAM(gp_storage_address(profile)));
    bool usb_ok=!wire||gp_usb_storage_append(profile,enabled,usb_revision,program_active_trailer,RAM(gp_usb_storage_address(profile)));
    bool light_ok=light_append(profile,lighting);
    bool rgb_ok=!new_rgb||main_rgb_append(profile,new_rgb,rgb_revision,program_active_trailer,main_rgb_image(profile));
#ifdef AE64_QOL_CONTROLS
    bool qol_ok=!controls||qol_append(profile,controls,program_active_trailer);
    bool ok=fn_ok&&gp_ok&&usb_ok&&light_ok&&rgb_ok&&qol_ok&&native_keymap_matches(profile);
#ifdef AE64_RECOVERY_V2
    /* Publish authority last, after readback of all the adjacent records. */
    if(ok&&proof)ok=!profile&&recovery_append(proof,program_active_trailer);
#endif
    return ok;
#else
    return fn_ok&&gp_ok&&usb_ok&&light_ok&&rgb_ok&&native_keymap_matches(profile);
#endif
}
/* Keep the semantic decoder out of the RGB backup/program stack.
 * Recheck the profile after decoding, before the destructive operation. */
static __attribute__((noinline)) bool save_active_trailers_impl(
        const uint8_t *wire,uint32_t revision,bool enabled,uint32_t usb_revision,
        const uint8_t *rgb,uint32_t rgb_revision,const struct qol_settings *controls,
        const struct recovery_record *proof) {
    struct gp_checked_wire snapshot;
    const uint8_t slot=load8(STOCK_ACTIVE_PROFILE);
    if(slot>=STOCK_PROFILE_COUNT || (wire && !gp_prepare_wire(&snapshot,wire,revision))
       || slot!=load8(STOCK_ACTIVE_PROFILE))return false;
    return commit_active_trailers(slot,wire?&snapshot:0,enabled,usb_revision,rgb,rgb_revision,controls,proof);
}
#if defined(AE64_RECOVERY_V2)
#define save_active_trailers(...) save_active_trailers_impl(__VA_ARGS__,0,0)
#elif defined(AE64_QOL_CONTROLS)
#define save_active_trailers(...) save_active_trailers_impl(__VA_ARGS__,0)
#else
#define save_active_trailers save_active_trailers_impl
#endif
