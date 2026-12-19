/* Development-only AGP1. No arbitrary addresses, event consumption or flash writes. */
static void diag16(uint8_t *p,uint16_t x){ p[0]=(uint8_t)x;p[1]=(uint8_t)(x>>8); }
static uint8_t composed192(uint8_t mode,uint8_t usage) {
    const uintptr_t h=KEYBOARD_REPORT_FLAGS;
    if(mode!=0 && mode!=3)return 255;
    if(usage>=0xe0 && usage<=0xe7)return (load8(h+(mode?25:1))>>(usage-0xe0))&1;
    if(usage<4 || usage>0x70)return 255;
    if(mode==3)return (load8(h+10+(usage-4)/8)>>((usage-4)&7))&1;
    for(unsigned i=3;i<=8;i++) {
        const uint8_t u=load8(h+i);
        if(u==usage)return 1;
        if(u==1)return 255;
    }
    return 0;
}
static __attribute__((noinline)) void inspect192(unsigned k,uint8_t *p) {
    const uintptr_t a=key_record(k);
    const unsigned slot=(a-RECORD_BASE)/72;
    const uintptr_t c=STOCK_ADVANCED_BASE+46u*slot;
    const uint64_t bit=UINT64_C(1)<<k;
    const unsigned sel=load16(0x8003d5a0u+2*slot);
    const unsigned adc=(sel>>12)*32+((sel>>8)&15)*4+(sel&255);
    p[0]=1;p[1]=k;p[2]=slot/21;p[3]=slot%21;
    p[6]=managed_keyboard_usb();
    /* Single foreground sample against CPU interrupt writers. The DMA sample
     * has its own clock. No claim of a single acquisition or delivered frame. */
    const uint32_t saved=irq_lock();
    p[4]=load8(STOCK_ACTIVE_PROFILE);p[5]=load8(STOCK_FN_ACTIVE_LAYER);
    p[7]=load8(STOCK_KEYBOARD_COMPOSED_PROTOCOL);
    p[8]=load8(a+8);p[9]=load8(a+9);p[10]=load8(c+16);p[11]=load8(c+17);
    diag16(p+12,load16(a+10));diag16(p+14,load16(a+24));diag16(p+16,load16(a+26));
    for(unsigned i=18;i<=24;i+=2)diag16(p+i,load16(c+i));
    unsigned bank=load8(0x836c1u);
    uint16_t action=bank<2 && p[5]<4 ? load16(c+8*bank+2*p[5]) : 0xffff;
    diag16(p+26,action);
    if(state.held_keys&bit || state.socd_pressed&bit){
        action=state.held_action[k];

    } else if(bank<2 && p[5]<4) {
        /* Native transparent fallback walks toward Main. */
        for(unsigned l=p[5];l && action==1;--l)action=load16(c+8*bank+2*(l-1));
    }
    if((state.fn_origin_keys&bit)&&state.fn_origin[k])action=0xf100u+state.fn_origin[k];
    diag16(p+28,action);
    #define FLAG192(field,n) ((state.field&bit)?1u<<(n):0u)
    diag16(p+30,FLAG192(held_keys,0)|FLAG192(native_socd,1)|FLAG192(socd_pressed,2)|
        FLAG192(socd_output,3)|FLAG192(triple_output,4)|FLAG192(fn_origin_keys,5)|
        FLAG192(controller_suppression,6)|FLAG192(keyboard_rearm,7)|FLAG192(cycle.held,8)|
        FLAG192(cycle.released,9)|(load8(0x80670u+slot)?1024:0));
    #undef FLAG192
    p[32]=state.fn_origin[k];
    const uint32_t count=load32(STOCK_KEYBOARD_LEDGER_COUNT);
    if(count<=KEYBOARD_POLICY_CAPACITY) {
        p[53]=count;
        for(unsigned i=0;i<count;i++) {
            uintptr_t entry=STOCK_KEYBOARD_LEDGER+2*i;
            if(load8(entry+1)!=k+1)continue;
            if(p[33]<2)p[34+p[33]]=load8(entry);
            ++p[33];
        }
    } else p[33]=p[53]=255;
    diag16(p+36,adc<64?(uint16_t)load32(0x876d0u+4*adc):0xffff);
    p[39]=keyboard_action(action)?(uint8_t)action:0;
    p[38]=composed192(p[7],p[39]);
    diag16(p+40,load16(a+34));
    for(unsigned i=40;i<=44;i+=2)diag16(p+i+2,load16(a+i));
    usb_put32(p+48,state.native_scan_invocations);
    p[52]=load8(a);
    irq_unlock(saved);
}
static bool diagnostic192(const uint8_t *q,uint8_t *r) {
    if(q[0]!=16 || (q[1]!=0x40 && q[1]!=0x41) || get32(q+4)!=0x31504741u)return false;
    clear(r,64);copy(r,q,8);
    if(q[2]!=1||q[8]||q[9]!=1||q[10]>=(q[1]==0x40?64:11))r[8]=GP_VENDOR_FORMAT;
    else if(q[1]==0x40){r[9]=54;inspect192(q[10],r+10);}
    else {r[9]=32;detail192(r+10,q[10]);}
    return true;
}
