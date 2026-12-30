"use strict";

// Main lighting only. Run one stock RV32IMC effect call at a time in a worker.
// No boot, HID, device registers, dynamic JS, uploaded files or writes to the image.
// The descriptor supplies the 15×6 logical frame before Fn and physical LED gains.
const FLASH = 0x80020000, RAM = 0x80000, RETURN = 0x70000000;
const layouts = {
  // effect dispatcher, descriptor, initialized data, key records
  "0.0.5.0": [0xad92,0x1b730,0x1c300,0x82a68,76],
  "0.0.6.0": [0xad44,0x1b7bc,0x1c390,0x82a6c],
  "0.0.7.0": [0xad78,0x1b93c,0x1c510,0x82a6c],
  "0.0.8.0": [0xb052,0x1be10,0x1c9e8,0x82b6c],
  "0.1.0.0": [0xb258,0x1c020,0x1cc00,0x82bb8],
  "0.1.3.0": [0xc3e8,0x1df88,0x1eb88,0x836d0],
};

// Expand the compressed integer encodings used in the renderers into the
// same operations as the full width instructions. Offsets are in bytes.
// Integer dispatch keeps hot per-pixel loops inexpensive.
const OP = Object.freeze({
  li:0, pc:1, jal:2, jalr:3, eq:4, ne:5, lt:6,
  ge:7, ltu:8, geu:9, add:10, sub:11, sll:12, srl:13,
  sra:14, slt:15, sltu:16, and:17, or:18, xor:19, addi:20,
  slli:21, srli:22, srai:23, slti:24, sltiu:25, andi:26, ori:27,
  xori:28, mul:29, mulhu:30, mulhsu:31, mulh:32, div:33, divu:34,
  rem:35, remu:36, sb:37, sh:38, sw:39, lb:40, lh:41,
  lw:42, lbu:43, lhu:44,
});
function decode(word) {
  const w = word & 65535, d = w >> 7 & 31, b = w >> 2 & 31;
  const x = 8 + (d & 7), y = 8 + (b & 7);
  const imm = b - ((w >> 12 & 1) << 5);
  const op = (code, dst, left, right, value = 0) => ({code:OP[code],dst,left,right,value,size:2});
  if ((w & 3) === 3) {
    const src = word >>> 15 & 31, rhs = word >>> 20 & 31, f = word >>> 12 & 7;
    const hi = word >> 20, low = (word >> 25 << 5) | d;
    const full = (code, value = 0) => ({code:OP[code], dst:d, left:src, right:rhs, value, size:4});
    switch (w & 127) {
      case 0x37: return full("li", word & -4096);
      case 0x17: return full("pc", word & -4096);
      case 0x6f: return full("jal", (word >> 31 << 20) | (word & 0xff000) | (word >> 9 & 0x800) | (word >> 20 & 0x7fe));
      case 0x67: return full("jalr", hi);
      case 0x63: return full(["eq","ne",null,null,"lt","ge","ltu","geu"][f],
        (word >> 31 << 12) | (word << 4 & 0x800) | (word >> 20 & 0x7e0) | (d & 30));
      case 3: return full(["lb","lh","lw",null,"lbu","lhu"][f],hi);
      case 0x23: return full(["sb","sh","sw"][f],low);
      case 0x13: return full(["addi","slli","slti","sltiu","xori",hi & 1024 ? "srai":"srli","ori","andi"][f],hi);
      case 0x33: return full(word & 0x2000000 ?
        ["mul","mulh","mulhsu","mulhu","div","divu","rem","remu"][f] :
        [word & 0x40000000 ? "sub":"add","sll","slt","sltu","xor",word & 0x40000000 ? "sra":"srl","or","and"][f]);
    }
  }
  const offset = (w >> 7 & 0x38) | (w >> 4 & 4) | (w << 1 & 64);
  switch ((w & 3) * 8 + (w >> 13)) {
    case 0: return op("addi",y,2,0,(w >> 1 & 0x3c0) | (w >> 7 & 48) | (w >> 4 & 4) | (w >> 2 & 8));
    case 2: return op("lw",y,x,0,offset);
    case 6: return op("sw",0,x,y,offset);
    case 8: return op("addi",d,d,0,imm);
    case 9: case 13: return op("jal",(w & 0x8000) ? 0:1,0,0,
      -(w >> 1 & 2048) | (w >> 7 & 16) | (w >> 1 & 768) | (w << 2 & 1024) |
      (w >> 1 & 64) | (w << 1 & 128) | (w >> 2 & 14) | (w << 3 & 32));
    case 10: return op("li",d,0,0,imm);
    case 11: return d !== 2 ? op("li",d,0,0,imm << 12) :
      op("addi",2,2,0,-(w >> 3 & 512) | (w >> 2 & 16) | (w << 1 & 64) | (w << 4 & 384) | (w << 3 & 32));
    case 12: {
      const f = w >> 10 & 3;
      return f === 3 ? op(["sub","xor","or","and"][w >> 5 & 3],x,x,y) :
        op(["srli","srai","andi"][f],x,x,0,imm);
    }
    case 14: case 15: return op(w & 8192 ? "ne":"eq",0,x,0,
      -(w >> 4 & 256) | (w >> 7 & 24) | (w << 1 & 192) | (w >> 2 & 6) | (w << 3 & 32));
    case 16: return op("slli",d,d,0,b);
    case 18: return op("lw",d,2,0,(w >> 7 & 32) | (w >> 2 & 28) | (w << 4 & 192));
    case 20: return b ? op("add",d,w & 4096 ? d:0,b) : op("jalr",w >> 12 & 1,d,0);
    case 22: return op("sw",0,2,b,(w >> 7 & 60) | (w >> 1 & 192));
    default: throw Error("Unknown lighting instruction");
  }
}

// Keep the high half exact even when the full product exceeds Number precision.
function highProduct(a,b) {
  const lo = (a & 65535) * (b & 65535);
  return (a >>> 16) * (b >>> 16) +
    Math.floor(((a >>> 16)*(b & 65535) + (b >>> 16)*(a & 65535) + (lo >>> 16)) / 65536);
}
function machine(image) {
  const flash = new DataView(image), ram = new DataView(new ArrayBuffer(0x1a000));
  const regs = new Int32Array(32), cache = new Array(image.byteLength >> 1).fill(null);
  function call(entry, cfg, ctx) {
    regs[1] = RETURN; regs[2] = 0x98c00; regs[3] = 0x80b00;
    regs[10] = cfg; regs[11] = ctx;
    let pc = entry;
    for (let budget = 400000; budget > 0; --budget) {
      if (pc === RETURN - FLASH) return regs[10];
      if (pc < 4096 || pc >= image.byteLength || pc & 1) throw Error("Invalid lighting branch");
      const inst = cache[pc >> 1] ??= decode(flash.getInt32(pc,true));
      const {code,dst,left,right,value,size} = inst;
      const a = regs[left], b = regs[right];
      const address = (a + value) >>> 0;
      let next = pc + size, result;
      switch (code) {
        case OP.li: result = value; break;
        case OP.pc: result = FLASH + pc + value; break;
        case OP.jal: result = FLASH + next; next = pc + value; break;
        case OP.jalr: result = FLASH + next; next = (address - FLASH) & ~1; break;
        case OP.eq: if (a === b) next = pc + value; break;
        case OP.ne: if (a !== b) next = pc + value; break;
        case OP.lt: if (a < b) next = pc + value; break;
        case OP.ge: if (a >= b) next = pc + value; break;
        case OP.ltu: if ((a>>>0) < (b>>>0)) next = pc + value; break;
        case OP.geu: if ((a>>>0) >= (b>>>0)) next = pc + value; break;
        case OP.add: result = a + b; break;
        case OP.sub: result = a - b; break;
        case OP.sll: result = a << b; break;
        case OP.srl: result = a >>> b; break;
        case OP.sra: result = a >> b; break;
        case OP.slt: result = +(a < b); break;
        case OP.sltu: result = +((a>>>0) < (b>>>0)); break;
        case OP.and: result = a & b; break;
        case OP.or: result = a | b; break;
        case OP.xor: result = a ^ b; break;
        case OP.addi: result = address; break;
        case OP.slli: result = a << value; break;
        case OP.srli: result = a >>> value; break;
        case OP.srai: result = a >> value; break;
        case OP.slti: result = +(a < value); break;
        case OP.sltiu: result = +((a>>>0) < (value>>>0)); break;
        case OP.andi: result = a & value; break;
        case OP.ori: result = a | value; break;
        case OP.xori: result = a ^ value; break;
        case OP.mul: result = Math.imul(a,b); break;
        case OP.mulhu: result = highProduct(a,b); break;
        case OP.mulhsu: result = highProduct(a,b) - (a < 0 ? b : 0); break;
        case OP.mulh: result = highProduct(a,b) - (a < 0 ? b : 0) - (b < 0 ? a : 0); break;
        case OP.div: result = b ? a/b : -1; break;
        case OP.divu: result = b ? (a>>>0)/(b>>>0) : -1; break;
        case OP.rem: result = b ? a%b : a; break;
        case OP.remu: result = b ? (a>>>0)%(b>>>0) : a; break;
        case OP.sb: ram.setUint8(address-RAM,b); break;
        case OP.sh: ram.setUint16(address-RAM,b,true); break;
        case OP.sw: ram.setUint32(address-RAM,b,true); break;
        case OP.lb: case OP.lh: case OP.lw: case OP.lbu: case OP.lhu: {
          // L7 rainbow reads two unused values from the zero page.
          if (address === 0 || address === 4) { result = 0; break; }
          const src = address >= FLASH ? flash : ram, at = address - (src === flash ? FLASH : RAM);
          if (code === OP.lw) result = src.getInt32(at,true);
          else if (code === OP.lbu) result = src.getUint8(at);
          else if (code === OP.lb) result = src.getInt8(at);
          else if (code === OP.lh) result = src.getInt16(at,true);
          else result = src.getUint16(at,true);
          break;
        }
        default: throw Error("Unsupported lighting instruction");
      }
      if (dst && result !== undefined) regs[dst] = result;
      pc = next;
    }
    throw Error("Lighting frame exceeded its instruction limit");
  }
  return {call,ram,flash};
}

function renderer(image, version, settings) {
  const [entry,desc,data,keys,stride = 72] = layouts[version];
  const {call,ram,flash} = machine(image);
  const bytes = new Uint8Array(ram.buffer);
  const cfg = 0x14000, ctx = 0x14100; // private scratch, never on-device addresses
  bytes.set(new Uint8Array(image,data,0x2a0),0x300);
  ram.setUint32(cfg,FLASH+desc,true);
  const {mode,speed,direction,paletteIndex,palette} = settings;
  bytes.set([255,1,mode,100,speed,direction,paletteIndex],cfg+4);
  for (let i=0; i<8; i++) ram.setUint32(cfg+12+i*4,0xff000000 | parseInt(palette[i].slice(1),16),true);
  bytes.fill(100,cfg+44,cfg+47);
  const pixels = new Uint32Array(ram.buffer,flash.getUint32(desc+4,true)-RAM,90);
  const record = i => keys - RAM + i*stride;
  for (let i=0;i<126;i++) bytes[record(i)] = 1;
  let last = [];
  return function frame(pressed = [], currentSpeed = speed) {
    bytes[cfg+8] = currentSpeed;
    for (const k of last) bytes[record(k)+9] = 0;
    for (const k of pressed) bytes[record(k)+9] = 2;
    last = pressed;
    const delay = call(entry,RAM+cfg,RAM+ctx);
    return {delay,pixels};
  };
}

// Pin the bundled references independently of settings, catalog edits and user uploads.
const references = Object.freeze({
  "0.1.3.0": ["0.1.3.0", "XS117_C048P010_AE64Pro_App_v0.1.3.0_20261209a.bin",
    "f0ca339b8db04cdbbfff8c5a47dd245aa75be3189b5879569edfd326428a4d81"],
  "0.1.0.0": ["0.1.0.0", "XS117_C048P010_AE64Pro_App_v0.1.0.0_20260930a.bin",
    "3f99093d07426db7c0a4329f3b171eafe2544c92cf5d1e1c99faa358e5b61a1d"],
  "0.0.8.0": ["0.0.8.0", "XS117_C048P010_AE64Pro_App_v0.0.8.0_20260901a.bin",
    "3fcca6d179cba068cb9204dd0cc5fd673f277560781844bd003a54ff4f94d522"],
  "0.0.7.0": ["0.0.7.0", "XS117_C048P010_AE64Pro_App_v0.0.7.0_20260625a.bin",
    "4381feb550b632cd5e9aaf9e7737a7ac039bd0cbf771bd28795be02151919042"],
  "0.0.6.0": ["0.0.6.0", "XS117_C048P010_AE64Pro_App_v0.0.6.0_20260519a.bin",
    "f950df33cb39f21b73a8d836262453561b11f95b4152409efde620fac6c04c85"],
  "0.0.5.0": ["0.0.5.0", "XS117_C048P010_AE64Pro_App_v0.0.5.0_20260305a.bin",
    "c7b14473c088edd1eb48fcf8099a3ac3c3a58b381f6793c8b3b8ba3a85d10785"],
  "overlap": ["0.1.3.0", "custom/v0194/AE64-Pro-v0.19.4.candidate",
    "ef8cfb5e150ab73ba8679d163cdcc0277b37cdca3c0ee7f877fbbc3572c9c99b"],
  "nozy": ["0.1.0.0", "custom/nozyslay/AE64-Pro-v0.1.0.0-NozySlay.bin",
    "88e090267caeee78a618fbf7867b81b8e9410a5e22c3596bb1758f7a47715bbf"],
  "max": ["0.1.0.0", "AE64-Pro-v0.1.0.0-NzySL-Max.bin",
    "c74ef46cb08000038b53ec9791c6913dc487096cfa733fa4d0d1efacb613ca5e"],
});

async function loadReference(key) {
  const [version, file, expected] = references[key];
  const url = new URL("../../firmware/" + file, self.location.href);
  const response = await fetch(url, {redirect:"error", credentials:"omit"});
  if (!response.ok) throw Error("Missing lighting reference");
  const image = await response.arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", image));
  if (Array.from(hash, v=>v.toString(16).padStart(2,"0")).join("") !== expected)
    throw Error("Unexpected lighting reference");
  return {image,version};
}

if (typeof module !== "undefined") module.exports = {renderer, layouts, references};
else {
  let frame;
  function present({pixels,delay}) {
    const copy = pixels.slice();
    self.postMessage({pixels:copy,delay},[copy.buffer]);
  }
  self.onmessage = async ({data}) => {
    try {
      if (data.settings) {
        const {image,version} = await loadReference(data.reference);
        frame = renderer(image,version,data.settings);
        present(frame());
        return;
      }
      // Only advance on demand. Never build up work when the page is hidden.
      let result = frame(data.pressed,data.speed);
      for (let i=1; i<Math.min(8,data.steps); i++) result = frame([],data.speed);
      present(result);
    } catch {
      self.postMessage({failed:true});
      self.close();
    }
  };
}
