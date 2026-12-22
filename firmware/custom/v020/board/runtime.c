/* Freestanding compiler support for ordinary RAM. SPDX-License-Identifier: MIT */
#include <stddef.h>
#include <stdint.h>

/* The byte interface may receive objects of any declared type. */
typedef uint32_t memory_word __attribute__((__may_alias__));

static void *copy_forward(void *dst,const void *src,size_t n) {
    unsigned char *d=dst;
    const unsigned char *s=src;
    if(n>=4u&&!(((uintptr_t)d^(uintptr_t)s)&3u)) {
        while((uintptr_t)d&3u) {
            *d++=*s++;
            n--;
        }
        while(n>=16u) {
            memory_word *words=(memory_word *)d;
            const memory_word *input=(const memory_word *)s;
            words[0]=input[0];
            words[1]=input[1];
            words[2]=input[2];
            words[3]=input[3];
            d+=16;s+=16;n-=16;
        }
        while(n>=4u) {
            *(memory_word *)d=*(const memory_word *)s;
            d+=4;s+=4;n-=4;
        }
    } else {
        while(n>=4u) {
            d[0]=s[0];
            d[1]=s[1];
            d[2]=s[2];
            d[3]=s[3];
            d+=4;s+=4;n-=4;
        }
    }
    if(n&1u)*d++=*s++;
    if(n&2u) {
        d[0]=s[0];
        d[1]=s[1];
    }
    return dst;
}

void *memcpy(void *dst,const void *src,size_t n) {
    return copy_forward(dst,src,n);
}

void *memset(void *dst,int value,size_t n) {
    unsigned char *d=dst;
    const unsigned char byte=(unsigned char)value;
    if(n>=4u) {
        while((uintptr_t)d&3u) {
            *d++=byte;
            n--;
        }
        const memory_word word=(uint32_t)byte*UINT32_C(0x01010101);
        while(n>=16u) {
            memory_word *words=(memory_word *)d;
            words[0]=word;
            words[1]=word;
            words[2]=word;
            words[3]=word;
            d+=16;n-=16;
        }
        while(n>=4u) {
            *(memory_word *)d=word;
            d+=4;n-=4;
        }
    }
    if(n&1u)*d++=byte;
    if(n&2u) {
        d[0]=byte;
        d[1]=byte;
    }
    return dst;
}

void *memmove(void *dst,const void *src,size_t n) {
    const uintptr_t destination=(uintptr_t)dst,source=(uintptr_t)src;
    if(!n||destination==source)return dst;
    /* Reverse only when an overlapping destination starts above its source. */
    if(destination<source||destination-source>=n)return copy_forward(dst,src,n);
    unsigned char *d=(unsigned char *)dst+n;
    const unsigned char *s=(const unsigned char *)src+n;
    if(n>=4u&&!((destination^source)&3u)) {
        while((uintptr_t)d&3u) {
            *--d=*--s;
            n--;
        }
        while(n>=16u) {
            memory_word *words=(memory_word *)(d-16);
            const memory_word *input=(const memory_word *)(s-16);
            words[3]=input[3];
            words[2]=input[2];
            words[1]=input[1];
            words[0]=input[0];
            d-=16;s-=16;n-=16;
        }
        while(n>=4u) {
            d-=4;s-=4;n-=4;
            *(memory_word *)d=*(const memory_word *)s;
        }
    } else {
        while(n>=4u) {
            d[-1]=s[-1];
            d[-2]=s[-2];
            d[-3]=s[-3];
            d[-4]=s[-4];
            d-=4;s-=4;n-=4;
        }
    }
    if(n&1u)*--d=*--s;
    if(n&2u) {
        d[-1]=s[-1];
        d[-2]=s[-2];
    }
    return dst;
}
