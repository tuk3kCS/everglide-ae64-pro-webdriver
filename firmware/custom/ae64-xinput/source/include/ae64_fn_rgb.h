/* Fn layer static RGB protocol. SPDX-License-Identifier: MIT */
#ifndef AE64_FN_RGB_H
#define AE64_FN_RGB_H
#include <stdint.h>
#include <stddef.h>
#include <stdbool.h>
#define FN_RGB_ROWS 6u
#define FN_RGB_COLS 15u
#define FN_RGB_LED_COUNT (FN_RGB_ROWS*FN_RGB_COLS)
#define FN_RGB_BYTES (FN_RGB_LED_COUNT*2u)
#define FN_LEGACY_COLS 21u
#define FN_LEGACY_BYTES (FN_RGB_ROWS*FN_LEGACY_COLS*3u)
#define FN_RGB_PROFILES 4u
#define FN_RGB_LAYERS 3u
#define MAIN_RGB_BYTES (6u*15u*4u)
#define RGB_MAX_TRANSFER_BYTES MAIN_RGB_BYTES
#define RGB_RECEIVED_BYTES ((RGB_MAX_TRANSFER_BYTES+7u)/8u)
/* The source is borrowed only within one serialized native request. */
struct rgb_metadata {
    const uint8_t *source;
    uint32_t revision;
    uint16_t length;
    uint8_t encoding;
    bool enabled;
    bool legacy;
};
typedef bool (*rgb_get_metadata_fn)(void *,uint8_t,uint8_t,struct rgb_metadata *);
typedef void (*rgb_read_range_fn)(const struct rgb_metadata *,unsigned,uint8_t *,unsigned);
typedef bool (*fn_rgb_install_fn)(void *,uint8_t,uint8_t,const uint8_t *,bool,uint32_t);
struct fn_rgb_context {
    _Alignas(4) uint8_t staging[RGB_MAX_TRANSFER_BYTES];
    uint8_t received[RGB_RECEIVED_BYTES],token[8];
    uint32_t revision,checksum,last_activity;
    uint8_t profile,layer;
    bool enabled,active,persistent,main_per_profile;
    rgb_get_metadata_fn metadata;
    rgb_read_range_fn read_range;
    fn_rgb_install_fn install;
    void *user;
};
void fn_rgb_init(struct fn_rgb_context *,rgb_get_metadata_fn,rgb_read_range_fn,fn_rgb_install_fn,void *,bool);
bool fn_rgb_handle(struct fn_rgb_context *,const uint8_t[64],uint8_t[64],uint32_t);
#endif
