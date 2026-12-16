"use strict";
// Local projection of nzysl-max/effects.h. No USB requests or writes.
(function(root) {
  const grid = [];
  const rows = [
    [...Array(13).fill(1),2], [1.5,...Array(12).fill(1),1.5],
    [1.75,...Array(11).fill(1),2.25], [2,...Array(13).fill(1)],
    [...Array(8).fill(1.25),...Array(5).fill(1)]
  ];
  for (const bank of [0,1]) rows.forEach((widths,row) => {
    let left=0;
    widths.forEach(width => {
      const x=left+width*8, y=row*16+4+bank*8;
      left+=width*16;
      grid.push({x,y, radius:Math.round(Math.hypot(x-120,y-40)),
        angle:Math.round(Math.atan2(y-40,x-120)*128/Math.PI)&255});
    });
  });
  const triangle = n => 64-Math.abs((n&255)-128);
  const band = n => 255-2*Math.abs((n&255)-128);
  function color(d,i,t,rings) {
    const {x,y,radius,angle}=grid[i];
    let v=255,h=x+y+t;
    switch(d.effect) {
      case 3: v=band(3*y-t);h=y*2+t;break;
      case 4: v=band(radius*4-t);h=radius*2+t;break;
      case 5: v=band(angle*2+radius*2-t);h=angle+t;break;
      case 6: v=band(x+y*3-t);break;
      case 7: v=band(3*y+Math.trunc((x-120)**2/72)-t);h=x-y+t;break;
      case 11:case 12: {
        const a=triangle(2*x-t), offset=Math.trunc(a*(128-Math.abs(a))/160);
        v=255-12*Math.abs(y-40-offset);
        const second=255-12*Math.abs(y-40+offset);
        if(d.effect===12 && second>v){v=second;h+=128;}
        break;
      }
      case 15: {
        const seed=(x*37+(x>>3)*91)&255;
        v=255-2*((2*t+seed-3*y)&255);h=seed+t;break;
      }
      case 16: {
        const dx=x-120-Math.trunc(triangle(t)*7/4),dy=y-40-Math.trunc(triangle(2*t+64)/2);
        v=255-Math.trunc((dx*dx+dy*dy)/5);break;
      }
      case 20:
        v=0;
        for (const w of rings) {
          const distance=Math.abs(x-w.x)+Math.abs(y-w.y);
          const power=255-14*Math.abs(distance-(w.age>>7));
          if(power>v){v=power;h=w.x+3*w.y+(w.age>>7);}
        }
    }
    if (v<=0 || !d.brightness) return [0,0,0];
    let rgb;
    if (!d.effect || d.paint) {
      const c=parseInt(d.colors[i].slice(1),16);
      rgb=[c>>16,(c>>8)&255,c&255];
    } else {
      const a=(h&255)*6,b=a&255;
      rgb=[[255,b,0],[255-b,255,0],[0,255,b],[0,255-b,255],[b,0,255],[255,0,255-b]][a>>8];
    }
    return rgb.map(c=>Math.round(c*v*d.brightness/25500));
  }
  root.AE64MaxPreview={grid,color};
})(globalThis);
