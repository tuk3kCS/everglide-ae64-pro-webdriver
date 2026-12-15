/* Offline, synthetic storage and boot captures. SPDX-License-Identifier: MIT */
#include "recovery.h"
#include "power_on_safe_mode.h"
#include "power_on_keymap.h"
#include "stock_runtime_abi.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

static uint8_t flash[STOCK_PROFILE_COUNT*STOCK_PROFILE_STRIDE],ram[1260],uid[12]={1,2,3};
static unsigned cut=44, writes;
uint8_t *board_test_ram(uintptr_t a) {
    if(a>=STOCK_KEYMAP_BASE&&a<STOCK_KEYMAP_BASE+sizeof(flash))return flash+(a-STOCK_KEYMAP_BASE);
    assert(a>=PERFORMANCE_BASE&&a<PERFORMANCE_BASE+sizeof(ram));
    return ram+(a-PERFORMANCE_BASE);
}
void stock_recovery_uid(uint8_t *out) { memcpy(out,uid,12); }
static void program(uintptr_t a,uint32_t n,const uint8_t *data) {
    assert(!(a%4)&&!((uintptr_t)data%4));
    assert((n==16&&(a-STOCK_KEYMAP_BASE)%STOCK_PROFILE_STRIDE==QOL_OFFSET)||
           (a==STOCK_KEYMAP_BASE+RECOVERY_OFFSET&&n==44));
    if(n>cut)n=cut;
    memcpy(board_test_ram(a),data,n);
    writes++;
}
static struct power_on_sensor_capture observation(unsigned value) {
    struct power_on_sensor_capture c={.flags=0x27,.fresh_cycles=8};
    for(unsigned i=0;i<2;i++) {
        const unsigned slot=i?POWER_ON_SPACE_SLOT:POWER_ON_ESCAPE_SLOT;
        uint8_t *p=ram+slot*10;
        p[6]=25000&255;p[7]=25000>>8;p[8]=1;
        c.keys[i]=(struct power_on_sensor_range){value,value+1,25000,1,slot};
    }
    return c;
}
static void save(struct recovery_record *r,struct qol_settings *s,unsigned pref,unsigned op,
                 struct power_on_sensor_capture *c) {
    ++s->revision;
    assert(recovery_edit(r,s,pref,op,c));
    recovery_consume();
    memset(flash+RECOVERY_OFFSET,255,44);
    memset(flash+QOL_OFFSET,255,16);
    assert(qol_append(0,s,program)&&recovery_append(r,program));
    assert(recovery_read(r,s));
}
int main(void) {
    memset(flash,255,sizeof(flash));
    struct qol_settings s=qol_latest();
    assert(s.pressed_max==UINT16_MAX&&s.released_min==UINT16_MAX&&s.mouse_speed==500);
    struct recovery_record r;
    struct power_on_sensor_capture rest=observation(52000),held=observation(25000);
    uint8_t reason;
    assert(!recovery_start(&rest,&s,false,&reason)&&reason==BOOT_INDETERMINATE);
    assert(!recovery_read(&r,&s)&&r.progress==0);
    s=(struct qol_settings){1,27000,50000,650};
    assert(qol_append(3,&s,program));
    s=qol_latest();
    assert(s.revision==1&&s.mouse_speed==650&&!recovery_read(&r,&s));
#ifdef AE64_DUAL_USB
    assert(r.progress==RECOVERY_SET);
#else
    assert(r.progress==RECOVERY_EMPTY && r.pressed==UINT16_MAX && r.released==UINT16_MAX);
    assert(!recovery_start(&rest,&s,false,&reason)&&reason==BOOT_INDETERMINATE);
    assert(!recovery_confirmable());
#endif
    assert(!recovery_edit(&r,&s,USB_MANAGED,1,&rest));
    save(&r,&s,USB_MANAGED,0,&rest);
    assert(!recovery_start(&held,&s,false,&reason)&&!recovery_confirmable());
    assert(!recovery_start(&rest,&s,true,&reason)&&!recovery_confirmable());
    assert(!recovery_start(&rest,&s,false,&reason)&&recovery_confirmable()==1);
    save(&r,&s,USB_MANAGED,1,&rest);
    assert(!recovery_edit(&r,&s,USB_MANAGED,2,&held));
    assert(!recovery_start(&rest,&s,false,&reason)&&!recovery_confirmable());
    assert(!recovery_start(&held,&s,false,&reason)&&recovery_confirmable()==2);
    save(&r,&s,USB_MANAGED,2,&held);
    assert(r.progress==3);
    const unsigned before=writes;
    assert(recovery_start(&rest,&s,true,&reason)&&reason==BOOT_NORMAL&&recovery_at_boot()==USB_MANAGED);
    assert(recovery_start(&held,&s,true,&reason)&&reason==BOOT_ESCAPE_SPACE);
    for(unsigned i=0;i<256;i++) {
        struct power_on_sensor_capture bad=rest;
        bad.flags=i;
        recovery_start(&bad,&s,true,&reason);
        assert((reason==BOOT_NORMAL)==(i==0x27));
    }
    for(unsigned i=0;i<2;i++) {
        for(unsigned k=0;k<8;k++) {
            struct power_on_sensor_capture bad=rest;
            struct power_on_sensor_range *key=&bad.keys[i];
            switch(k) {
                case 0:key->minimum=0;break;
                case 1:key->maximum=UINT16_MAX;break;
                case 2:key->minimum=40000;break;
                case 3:key->status=0;break;
                case 4:key->slot=99;break;
                case 5:key->bottom++;break;
                case 6:bad.fresh_cycles=7;break;
                case 7:*key=held.keys[i];break;
            }
            recovery_start(&bad,&s,true,&reason);
            assert(reason==BOOT_INDETERMINATE);
        }
    }
    assert(before==writes);
    for(unsigned i=0;i<44*8;i++) {
        flash[RECOVERY_OFFSET+i/8]^=1u<<(i%8);
        assert(!recovery_start(&rest,&s,true,&reason));
        flash[RECOVERY_OFFSET+i/8]^=1u<<(i%8);
    }
    uid[1]++;
    assert(!recovery_start(&rest,&s,true,&reason));
    uid[1]--;
    for(cut=0;cut<44;cut++) {
        memset(flash+RECOVERY_OFFSET,255,44);
        assert(!recovery_append(&r,program));
        assert(!recovery_start(&rest,&s,true,&reason));
    }
    assert(recovery_append(&r,program));
    assert(flash[RECOVERY_OFFSET-1]==255&&flash[RECOVERY_OFFSET+44]==255);
    assert(recovery_start(&rest,&s,true,&reason));
    save(&r,&s,USB_FACTORY,0,&rest);
    assert(recovery_start(&held,&s,true,&reason)&&reason==BOOT_ESCAPE_SPACE&&recovery_at_boot()==USB_FACTORY);
    ram[POWER_ON_SPACE_SLOT*10+6]++;
    assert(!recovery_read(&r,&s)&&r.progress==1);
    ram[POWER_ON_SPACE_SLOT*10+6]--;
    assert(!recovery_read(&r,&s));
    assert(recovery_start(&rest,&s,false,&reason));
    assert(recovery_read(&r,&s));
    s.pressed_max=5000;s.released_min=10000;
    save(&r,&s,USB_MANAGED,0,&rest);
    assert(!recovery_start(&held,&s,true,&reason)&&reason!=BOOT_NORMAL);
    assert(!recovery_start(&held,&s,false,&reason)&&!recovery_confirmable());
    assert(!recovery_start(&rest,&s,false,&reason)&&recovery_confirmable()==1);
    save(&r,&s,USB_MANAGED,1,&rest);
    assert(!recovery_start(&held,&s,false,&reason)&&!recovery_confirmable());
    puts("Recovery v2: migration, two-start proof, sensor boundaries, 256 flag combinations, 352 bit flips and 44 cuts passed");
    return 0;
}
