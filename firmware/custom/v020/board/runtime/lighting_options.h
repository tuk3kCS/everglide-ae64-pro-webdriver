/* SPDX-License-Identifier: MIT
 * Per-slot lighting options. Only the already owned 8 KiB keymap erase
 * pair is touched. No lighting event writes flash. Absent or corrupt records
 * mean normal Fn lighting and normal USB gating. */
enum { LIGHT_OFFSET=0x1bb0u, LIGHT_BYTES=12, LIGHT_MASK=3 };
_Static_assert(FN_STORAGE_OFFSET+FN_STORAGE_HEADER+FN_STORAGE_BYTES<=LIGHT_OFFSET &&
    LIGHT_OFFSET+LIGHT_BYTES<=RECOVERY_OFFSET && !(LIGHT_OFFSET%4), "lighting trailer overlaps");
volatile uint8_t board_lighting_options;
/* Foreground configuration task only. A pending edit is bound to a slot. */
static uint8_t light_edit;
static uint8_t light_read(uint8_t p) {
    if(p>=STOCK_PROFILE_COUNT)return 0;
    const uint8_t *r=RAM(stock_keymap_address(p)+LIGHT_OFFSET);
    /* Aligned flash words. Validate slot, reserved bytes and flags together. */
    const uint32_t fields=load32((uintptr_t)r+4);
    return load32((uintptr_t)r)==UINT32_C(0x3154474c) && (fields&~0x300u)==p &&
           load32((uintptr_t)r+8)==gp_crc32(r,8) ? (uint8_t)(fields>>8) : 0;
}
static void program_active_trailer(uintptr_t,uint32_t,const uint8_t *);
static __attribute__((noinline)) bool light_append(uint8_t p,uint8_t flags) {
    if(!flags)return light_read(p)==0; /* Erased bytes are the default. */
    _Alignas(4) uint8_t r[LIGHT_BYTES]={'L','G','T','1',p,flags};
    usb_put32(r+8,gp_crc32(r,8));
    program_active_trailer(stock_keymap_address(p)+LIGHT_OFFSET,sizeof(r),r);
    return light_read(p)==flags;
}
