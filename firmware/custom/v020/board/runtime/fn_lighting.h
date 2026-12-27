extern volatile uint8_t board_lighting_options, board_standalone_active;
static inline bool fn_display_enabled(void) {
    return (load32(STOCK_FLAGS)&STOCK_FLAG_FN_ACTIVE)&&
           !(board_lighting_options&1u)&&!board_standalone_active;
}
void board_fn_render_hook(void) {
    /* The native Fn gate and the custom overlay share the active profile. */
    fn_ensure_current();stock_fn_render();
#ifdef AE64_POWER_ON_SAFE_MODE
    if(board_power_on_safe_usb() && board_power_on_amber(stock_tick())) {
        for(unsigned i=0;i<FN_RGB_LED_COUNT;i++)
            store32(STOCK_FN_PIXEL_BASE+4u*i,0xffff8c00u);
        return;
    }
#endif
    uint8_t layer=load8(STOCK_FN_ACTIVE_LAYER);
    if(!fn_colors.loaded||!fn_display_enabled()||layer<1||layer>3||
       !(fn_colors.data[FN_STORAGE_COLORS]&(1u<<(layer-1u))))return;
    _Static_assert(FN_RGB_BYTES%4u==0 && _Alignof(struct fn_storage)>=4 &&
                   offsetof(struct fn_storage,data)%4u==0,"Aligned Fn color pairs");
    _Static_assert(__BYTE_ORDER__==__ORDER_LITTLE_ENDIAN__,"Native Fn color pair byte order");
    const uint8_t *colors=fn_colors.data+(layer-1u)*FN_RGB_BYTES;
#ifdef __clang__
#pragma clang loop unroll_count(3)
#endif
    for(unsigned i=0;i<FN_RGB_LED_COUNT;i+=2u) {
        uint32_t packed;
        /* Only the aligned byte array is accessed. The builtin copy keeps
         * the effective types independent and lowers to a native LW. */
        __builtin_memcpy(&packed,__builtin_assume_aligned(colors+2u*i,4),sizeof(packed));
        const struct rgb565_native_pair pixels=rgb565_pair_to_native(packed);
        store32(STOCK_FN_PIXEL_BASE+4u*i,pixels.first);
        store32(STOCK_FN_PIXEL_BASE+4u*i+4u,pixels.second);
    }
}
