/* SPDX-License-Identifier: MIT
 * Any ABI change must come with a new layout and explicit migration tests.
 * The bank before the application is the factory bootloader, never a writer target.
 */
#if !defined(AE64_CUSTOM_MINOR) || !defined(AE64_CUSTOM_PATCH) || !defined(AE64_V016_VARIANT) || AE64_CUSTOM_MINOR != 20 || AE64_CUSTOM_PATCH != 0 || AE64_V016_VARIANT != 0
#error "Wrong XS117 protocol identity"
#endif
#if !defined(AE64_QOL_CONTROLS) || !defined(AE64_INPUT_CONCURRENCY) || !defined(AE64_NATIVE_USB) || !defined(AE64_DUAL_USB) || !defined(AE64_POWER_ON_SAFE_MODE) || !defined(AE64_ADC_OBSERVATION) || !defined(AE64_PROFILE_CYCLE) || !defined(AE64_RECOVERY_V2) || !defined(AE64_ENDGAME_TIMING)
#error "Incomplete v0.20 feature set"
#endif
_Static_assert(STOCK_KEYMAP_BASE == 0x800b2000u && STOCK_PROFILE_COUNT == 4u, "profile bank");
_Static_assert(STOCK_PROFILE_STRIDE == 16384 && STOCK_KEYMAP_ERASE_BYTES == 8192, "erase geometry");
_Static_assert(STOCK_KEYMAP_BYTES <= FN_STORAGE_OFFSET, "factory keymap overlap");
_Static_assert(FN_STORAGE_OFFSET+FN_STORAGE_HEADER+FN_STORAGE_BYTES <= RECOVERY_OFFSET, "Fn overlaps proof");
_Static_assert(sizeof(struct recovery_record)==44, "recovery readback ABI");
_Static_assert(RECOVERY_OFFSET+sizeof(struct recovery_record) <= GP_STORAGE_OFFSET, "proof overlaps controller");
_Static_assert(GP_STORAGE_OFFSET+GP_STORAGE_BYTES <= GP_USB_STORAGE_OFFSET, "controller overlaps USB");
_Static_assert(GP_USB_STORAGE_OFFSET+GP_USB_STORAGE_BYTES <= QOL_OFFSET, "USB overlaps controls");
_Static_assert(QOL_OFFSET+QOL_BYTES <= MAIN_RGB_OFFSET, "controls overlap colors");
_Static_assert(MAIN_RGB_OFFSET+16+MAIN_RGB_BYTES <= STOCK_KEYMAP_ERASE_BYTES, "profile overflow");
_Static_assert(STOCK_KEYMAP_BASE+(STOCK_PROFILE_COUNT-1)*STOCK_PROFILE_STRIDE+STOCK_KEYMAP_ERASE_BYTES == 0x800c0000u, "legacy palettes");
_Static_assert(sizeof state.reply==64 && sizeof state.out==64, "USB packet buffers");
_Static_assert(STOCK_ADVANCED_COLUMN_STRIDE==46 && STOCK_ADVANCED_ROW_STRIDE==21*46, "matrix geometry");

_Static_assert(offsetof(struct board_state,out)==1984, "USB OUT offset");
_Static_assert(sizeof state.started20==256, "per-key confirmation stamps");

_Static_assert(MAIN_RGB_BYTES==6*15*4 && MAIN_RGB_MATRIX+MAIN_RGB_BYTES==STOCK_FN_PIXEL_BASE, "OEM main palette geometry");
