/* SPDX-License-Identifier: MIT
 * Recovery proof is generated only by startup observations on the device.
 * A live sensor read, USB reset or host claim cannot supply an observation. */
#include "recovery.h"
#include "fn_storage.h"
#include "power_on_keymap.h"
#include "power_on_safe_mode.h"
#include "stock_runtime_abi.h"
#include <stddef.h>

_Static_assert(sizeof(struct recovery_record)==44 && offsetof(struct recovery_record,crc)==40,"ACR2 layout");
_Static_assert(FN_STORAGE_OFFSET+FN_STORAGE_HEADER+FN_STORAGE_BYTES<=RECOVERY_OFFSET,"Fn overlap");
_Static_assert(RECOVERY_OFFSET+sizeof(struct recovery_record)<=GP_STORAGE_OFFSET,"gamepad overlap");
#ifdef AE64_HOST_TEST
extern uint8_t *board_test_ram(uintptr_t);
#define MAP(a) board_test_ram(a)
#else
#define MAP(a) ((const uint8_t *)(uintptr_t)(a))
#endif
static struct {
    uint8_t uid[12], preference, pending;
    bool identity, invalidated;
} session;

static uint32_t checksum(const struct recovery_record *r) {
    return gp_crc32((const uint8_t *)r,offsetof(struct recovery_record,crc));
}
static bool same(const uint8_t *p,const uint8_t *q,unsigned size) {
    for(unsigned i=0;i<size;i++)if(p[i]!=q[i])return false;
    return true;
}
static uint16_t calibrated(unsigned i) {
    const uint8_t *p=MAP(PERFORMANCE_BASE+STOCK_PERFORMANCE_COLUMN_STRIDE*(i?POWER_ON_SPACE_SLOT:POWER_ON_ESCAPE_SLOT));
    return p[STOCK_PERFORMANCE_CALIBRATION]==1?(uint16_t)(p[6]|(unsigned)p[7]<<8):0;
}
static bool acceptable(uint16_t pressed,uint16_t released) {
    return pressed && released<UINT16_MAX && (unsigned)pressed+1024u<=released;
}
static void clear_samples(struct recovery_record *r) {
    r->progress=r->pressed==UINT16_MAX?RECOVERY_EMPTY:RECOVERY_SET;
    for(unsigned i=0;i<2;i++)r->rest[i]=r->held[i]=r->bottom[i]=0;
}
static bool plausible(const struct recovery_record *r,unsigned i) {
    const unsigned rest=r->rest[i],bottom=r->bottom[i],held=r->held[i];
    if(!bottom || bottom+1024u>=rest || rest<r->released || rest>=UINT16_MAX)return false;
    if(r->progress==RECOVERY_REST)return !held;
    /* Independently require travel to the learned bottom. A host-supplied
     * threshold by itself can never establish that a key was fully held. */
    const unsigned tolerance=(rest-bottom)/5u;
    return held && held<=r->pressed && held+tolerance>=bottom && held<=bottom+tolerance;
}
static uint8_t classify(const struct power_on_sensor_capture *,const struct recovery_record *);
bool recovery_read(struct recovery_record *r,const struct qol_settings *s) {
    const uint8_t *bytes=MAP(STOCK_KEYMAP_BASE+RECOVERY_OFFSET);
    uint8_t *out=(uint8_t *)r;
    for(unsigned i=0;i<sizeof(*r);i++)out[i]=bytes[i];
    struct qol_settings anchor;
    if(r->magic!=RECOVERY_MAGIC || r->reserved || r->crc!=checksum(r) ||
       r->preference>USB_MANAGED || r->progress>RECOVERY_PROVEN ||
       !session.identity || !same(r->uid,session.uid,12) ||
       !qol_read(0,&anchor) || anchor.revision!=r->revision ||
       r->pressed!=anchor.pressed_max || r->released!=anchor.released_min ||
       r->pressed!=s->pressed_max || r->released!=s->released_min ||
       (r->progress==RECOVERY_EMPTY)!=(r->pressed==UINT16_MAX)) {
        session.pending=0;
#ifdef AE64_DUAL_USB
        *r=(struct recovery_record){.pressed=s->pressed_max,.released=s->released_min};
#else
        /* Preparation firmware requires a matching, device-bound ACR2 record.
         * Legacy profile tails still supply mouse speed and revision, never
         * recovery limits. Do not rewrite a profile during startup. */
        *r=(struct recovery_record){.pressed=UINT16_MAX,.released=UINT16_MAX};
#endif
        clear_samples(r);
        return false;
    }
    if(r->progress>=RECOVERY_REST) {
        for(unsigned i=0;i<2;i++) {
            if(!r->preference || !acceptable(r->pressed,r->released) ||
               !plausible(r,i) || calibrated(i)!=r->bottom[i])session.invalidated=true;
        }
        if(session.invalidated) {
            clear_samples(r);
            session.pending=0;
            return false;
        }
    }
    if(session.pending && (session.pending!=r->progress ||
       session.preference!=r->preference || classify(board_recovery_capture(),r)!=
       (session.pending==1?BOOT_NORMAL:BOOT_ESCAPE_SPACE)))session.pending=0;
    return true;
}
bool recovery_append(const struct recovery_record *r,gp_storage_program_fn program) {
    if(r->magic!=RECOVERY_MAGIC || r->crc!=checksum(r))return false;
    const uintptr_t address=STOCK_KEYMAP_BASE+RECOVERY_OFFSET;
    program(address,sizeof(*r),(const uint8_t *)r);
    return same(MAP(address),(const uint8_t *)r,sizeof(*r));
}

static uint8_t classify(const struct power_on_sensor_capture *c,const struct recovery_record *r) {
    const unsigned required=POWER_ON_SENSOR_CONFIG_VALID|POWER_ON_SENSOR_BANKS_ADVANCED|
        POWER_ON_SENSOR_COMPLETE|POWER_ON_SENSOR_FIXED_COMPLETE;
    if(c->flags!=required || c->fresh_cycles<8 || !acceptable(r->pressed,r->released))
        return BOOT_INDETERMINATE;
    bool rest=true,held=true;
    for(unsigned i=0;i<2;i++) {
        const struct power_on_sensor_range *k=&c->keys[i];
        if(k->slot!=(i?POWER_ON_SPACE_SLOT:POWER_ON_ESCAPE_SLOT) || k->status!=1 ||
           !k->bottom || k->bottom==UINT16_MAX || k->bottom!=calibrated(i) ||
           !k->minimum || k->maximum==UINT16_MAX || k->minimum>k->maximum ||
           (unsigned)k->maximum-k->minimum>=(unsigned)r->released-r->pressed)
            return BOOT_INDETERMINATE;
        rest &= k->minimum>=r->released && k->minimum>k->bottom+1024u;
        held &= k->maximum<=r->pressed;
        if(r->progress>=RECOVERY_REST) {
            const unsigned span=r->rest[i]-r->bottom[i];
            /* Use the two measured ends independently of the user's limits.
             * Any disagreement or partial travel stays on Factory USB. */
            rest &= k->minimum+span/8u>=r->rest[i] && k->maximum<=r->rest[i]+span/8u;
            held &= k->minimum+span/5u>=r->bottom[i] && k->maximum<=r->bottom[i]+span/5u;
            if((unsigned)k->maximum-k->minimum>span/8u)return BOOT_INDETERMINATE;
        }
    }
    return held?BOOT_ESCAPE_SPACE:rest?BOOT_NORMAL:BOOT_INDETERMINATE;
}
bool recovery_start(const struct power_on_sensor_capture *c,const struct qol_settings *s,
                    bool dual,uint8_t *reason) {
    session.identity=false;
    session.invalidated=false;
    session.pending=0;
    stock_recovery_uid(session.uid);
    for(unsigned i=0;i<12;i++)session.identity|=session.uid[i]!=0 && session.uid[i]!=255;
    struct recovery_record r;
    const bool intact=recovery_read(&r,s);
    session.preference=r.preference;
    *reason=classify(c,&r);
    if(dual && intact && !session.invalidated && session.identity && r.preference) {
        if(r.progress==RECOVERY_SET && *reason==BOOT_NORMAL)session.pending=1;
        if(r.progress==RECOVERY_REST && *reason==BOOT_ESCAPE_SPACE)session.pending=2;
    }
    return intact && r.progress==RECOVERY_PROVEN;
}
uint8_t recovery_at_boot(void) { return session.preference; }
uint8_t recovery_confirmable(void) { return session.pending; }
void recovery_consume(void) { session.pending=0; }

bool recovery_edit(struct recovery_record *r,const struct qol_settings *s,
                   uint8_t pref,uint8_t op,const struct power_on_sensor_capture *c) {
    const bool changed=r->pressed!=s->pressed_max || r->released!=s->released_min;
#ifdef AE64_DUAL_USB
    const bool install=false;
#else
    const bool install=op==RECOVERY_INSTALL_RESET && pref==r->preference &&
        s->pressed_max==UINT16_MAX && s->released_min==UINT16_MAX;
#endif
    if(!session.identity || pref>USB_MANAGED || (op>3 && !install) || !s->revision || !qol_valid(s) ||
       (changed && !install && !acceptable(s->pressed_max,s->released_min)) ||
       (r->preference && !pref))return false;
    if(op==1 || op==2) {
        if(session.invalidated || changed || !pref || pref!=session.preference || pref!=r->preference || op!=session.pending || r->progress!=op ||
           classify(c,r)!=(op==1?BOOT_NORMAL:BOOT_ESCAPE_SPACE))return false;
        r->progress++;
        for(unsigned i=0;i<2;i++) {
            if(op==1) {
                r->bottom[i]=c->keys[i].bottom;
                r->rest[i]=c->keys[i].minimum;
            } else r->held[i]=c->keys[i].maximum;
            if(!plausible(r,i))return false;
        }
    }
    r->pressed=s->pressed_max;
    r->released=s->released_min;
    if(changed || op==3 || install)clear_samples(r);
    r->preference=pref;
    r->magic=RECOVERY_MAGIC;
    for(unsigned i=0;i<12;i++)r->uid[i]=session.uid[i];
    r->revision=s->revision;
    r->crc=checksum(r);
    return true;
}
