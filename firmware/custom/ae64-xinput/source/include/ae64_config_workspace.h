/* Single-owner configuration transfer scratch space. SPDX-License-Identifier: MIT */
#ifndef AE64_CONFIG_WORKSPACE_H
#define AE64_CONFIG_WORKSPACE_H
#include <stdint.h>

#define CONFIG_TIMEOUT_MS 5000u
#define CONFIG_MAX_BYTES 360u
#define CONFIG_RECEIVED_BYTES ((CONFIG_MAX_BYTES+7u)/8u)
enum config_owner { CONFIG_NONE, CONFIG_RGB, CONFIG_GAMEPAD };
struct config_workspace {
    _Alignas(4) uint8_t data[CONFIG_MAX_BYTES];
    uint8_t received[CONFIG_RECEIVED_BYTES];
    uint8_t owner;
    uint32_t last_activity;
};
static inline void config_expire(struct config_workspace *workspace,uint32_t now) {
#ifdef AE64_EP2_DIAGNOSTIC
    if(!workspace)return;
#endif
    if(workspace->owner!=CONFIG_NONE&&(uint32_t)(now-workspace->last_activity)>CONFIG_TIMEOUT_MS)
        workspace->owner=CONFIG_NONE;
}
#endif
