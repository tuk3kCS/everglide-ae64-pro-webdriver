/* APF1 windows use the native millisecond clock. SPDX-License-Identifier: MIT */
#include "ae64_performance.h"
#ifdef AE64_PERF_TELEMETRY
enum { OK, FORMAT=2, BUSY, NOT_READY, STALE, EXPIRED, BAD_TOKEN };
#define WINDOW_MS 1000u
#define LEASE_MS 5000u

static uint32_t read32(const uint8_t *p) {
    return (uint32_t)p[0]|(uint32_t)p[1]<<8|(uint32_t)p[2]<<16|(uint32_t)p[3]<<24;
}
static void write32(uint8_t *p,uint32_t v) {
    for(unsigned i=0;i<4;i++)p[i]=(uint8_t)(v>>(i*8u));
}
void perf_sample(struct perf_state *s,enum perf_stage stage,struct perf_timer t,uint32_t now) {
    if(s->phase!=PERF_COLLECTING||s->id!=t.id)return;
    if((uint32_t)(t.tick-s->start)>WINDOW_MS+250u || (uint32_t)(now-s->start)>WINDOW_MS+250u ||
       (uint32_t)(now-t.tick)>WINDOW_MS+250u) {
        s->phase=PERF_IDLE;
        return;
    }
    if(stage==PERF_SCAN) {
        uint32_t gap=t.tick-s->last_scan;
        if(s->events[stage]&&gap>s->max_scan_gap)s->max_scan_gap=gap;
        s->last_scan=t.tick;
    }
    s->events[stage]++;s->elapsed[stage]+=now-t.tick;
}
void perf_advance(struct perf_state *s,uint32_t now,const struct perf_counts *counts) {
    if(s->phase!=PERF_COLLECTING || (uint32_t)(now-s->start)<WINDOW_MS)return;
    s->duration=now-s->start;s->end=now;
    if(s->duration>WINDOW_MS+250u) { s->phase=PERF_IDLE;return; }
    s->usb=(struct perf_counts){
        .accepted=counts->accepted-s->usb.accepted,.completed=counts->completed-s->usb.completed,
        .invalid=counts->invalid-s->usb.invalid,.busy=counts->busy-s->usb.busy,
        .overflow=counts->overflow-s->usb.overflow,.expired=counts->expired-s->usb.expired,
        .watchdogs=counts->watchdogs-s->usb.watchdogs,.queued=counts->queued,
    };
    s->phase=PERF_READY;
}
bool perf_request(struct perf_state *s,const uint8_t q[64],uint8_t r[64],uint32_t now,
                  const struct perf_counts *counts,bool busy,uint8_t flags,uint8_t profile,uint8_t mode,
                  uint8_t report_interval) {
    if(q[0]!=0x10||q[1]<0x40||q[1]>0x44||q[4]!='A'||q[5]!='P'||q[6]!='F'||q[7]!='1')return false;
    for(unsigned i=0;i<64;i++)r[i]=i<8?q[i]:0;
    static const uint8_t lengths[5]={0,0,4,9,8};
    uint8_t cmd=q[1]-0x40,n=lengths[cmd],*out=r+10;
    if(q[2]!=1||q[8]||q[9]!=n) { r[8]=FORMAT;return true; }
    for(unsigned i=10+n;i<64;i++)if(q[i]) { r[8]=FORMAT;return true; }
    if(cmd==0) {
        r[9]=8;write32(out,0x0030000a);out[4]=2;out[5]=flags;out[6]=1; /* native-ms source */
    } else if(busy)r[8]=BUSY;
    else if(cmd==1) {
        perf_advance(s,now,counts);
        r[9]=5;write32(out,s->id);out[4]=s->phase;
    } else if(cmd==2) {
        uint32_t token=read32(q+10);
        if(!token)r[8]=BAD_TOKEN;
        else if(s->phase==PERF_COLLECTING&&(uint32_t)(now-s->start)<WINDOW_MS+250u)r[8]=BUSY;
        else if(s->id&&(uint32_t)(now-s->start)<WINDOW_MS)r[8]=BUSY;
        else {
            uint32_t id=s->id+1u;
            *s=(struct perf_state){.id=id?id:1,.token=token,.start=now,.phase=PERF_COLLECTING,
                                  .usb=*counts,.flags=flags,.profile=profile,.mode=mode,
                                  .report_interval=report_interval};
            r[9]=4;write32(out,s->id);
        }
    } else if(cmd==3&&q[18]>1)r[8]=FORMAT;
    else if(read32(q+10)!=s->id||!s->id)r[8]=STALE;
    else if(read32(q+14)!=s->token)r[8]=BAD_TOKEN;
    else if(cmd==4) { s->phase=PERF_IDLE;s->token=0; }
    else {
        perf_advance(s,now,counts);
        if(s->phase==PERF_COLLECTING)r[8]=NOT_READY;
        else if(s->phase!=PERF_READY||(uint32_t)(now-s->end)>LEASE_MS)r[8]=EXPIRED;
        else {
            uint8_t page=q[18];
            if((s->pages_served&(1u<<page))&&(uint32_t)(now-s->last_page[page])<10u) {
                r[8]=BUSY;return true;
            }
            s->last_page[page]=now;s->pages_served|=(uint8_t)(1u<<page);
            write32(out,s->id);write32(out+4,s->duration);
            out[8]=page;out[9]=1;out[10]=s->flags;out[11]=0x1f;
            if(!page) {
                r[9]=52;
                for(unsigned i=0;i<PERF_STAGES;i++) {
                    write32(out+12+i*8,s->events[i]);write32(out+16+i*8,s->elapsed[i]);
                }
            } else {
                r[9]=52;write32(out+12,s->max_scan_gap);write32(out+16,s->usb.accepted);
                write32(out+20,s->usb.completed);write32(out+24,s->usb.invalid);write32(out+28,s->usb.busy);
                out[32]=s->profile;out[33]=s->mode;out[34]=s->report_interval;
                write32(out+36,s->usb.overflow);write32(out+40,s->usb.expired);
                write32(out+44,s->usb.watchdogs);out[48]=s->usb.queued;
            }
        }
    }
    return true;
}
#endif
