"""Drive the exact RV32 QoL dispatch and inspect the native reset store in emulated memory only."""
import hashlib
import json
from pathlib import Path
import struct
import sys
import zlib

from unicorn import UC_HOOK_MEM_WRITE
from unicorn.riscv_const import UC_RISCV_REG_A0, UC_RISCV_REG_MSTATUS, UC_RISCV_REG_PC, UC_RISCV_REG_RA
from bench_execution_rv32 import Machine, PERFORMANCE, RECORD, USB
from bench_qol_controls_rv32 import FLASH, SLOT, record

PPOR = 0xf410001c
COMMAND = 0x8115c


class Recovery(Machine):
    reply = None
    def count(self, uc, address, size, user):
        if address == 0x8002eca2:
            uc.mem_write(uc.reg_read(UC_RISCV_REG_A0), bytes(range(1,13)))
            uc.reg_write(UC_RISCV_REG_PC, uc.reg_read(UC_RISCV_REG_RA))
            return
        if address == 0x8002e4d8:
            self.reply = bytes(uc.mem_read(uc.reg_read(UC_RISCV_REG_A0),64))
        super().count(uc,address,size,user)


def check(folder):
    m = json.loads((folder / "build-manifest.json").read_bytes())
    image = (folder / m["image"]).read_bytes()
    assert hashlib.sha256(image).hexdigest() == m["image_sha256"]
    board = Recovery(m,image,(),(),0)
    uc = board.uc
    uc.mem_map(PPOR & ~4095,4096)
    uc.mem_write(FLASH+SLOT, record(0,7,27000,50000,750))
    proof = struct.pack("<I12s8HBBHI",0x32524341,bytes(range(1,13)),25519,26449,
                        52000,52000,25500,25500,27000,50000,2,3,0,7)
    uc.mem_write(FLASH+0x1bc0,proof+struct.pack("<I",zlib.crc32(proof)))
    capture = 0x95000
    uc.mem_write(capture,struct.pack("<BBHHHBBHHHBB8x",0x27,12,52000,52200,25519,1,21,
                                       52000,52200,26449,1,111))
    for slot,bottom in ((21,25519),(111,26449)):
        board.write(PERFORMANCE+slot*10+6,bottom,2)
        board.write(RECORD+slot*72+0x18,52100,2)
    board.invoke("qol_latest",capture+64)
    managed = "native-usb" in m["endgame_features"]
    # Fourth RV32 argument is the reason output pointer.
    uc.reg_write(UC_RISCV_REG_A0+3,capture+100)
    board.invoke("recovery_start",capture,capture+64,int(managed))
    assert uc.reg_read(UC_RISCV_REG_A0)==1
    if managed:
        board.write(board.symbols["board_power_on_safe_usb_selected"],2)
    board.invoke("board_usb_initialize",0,USB)
    writes=[]
    def observe(uc,kind,address,size,value,user):
        if address==PPOR:
            writes.append((uc.reg_read(UC_RISCV_REG_PC),address,size,value))
            assert not (uc.reg_read(UC_RISCV_REG_MSTATUS)&8)
            uc.emu_stop()
        else:
            assert 0x80000<=address<0x9a000,hex(address)
    uc.hook_add(UC_HOOK_MEM_WRITE,observe)
    header=b"\x10\x3f\x01\x7bAGP1"
    uc.mem_write(COMMAND,header+bytes(56))
    query=board.invoke("board_dispatch_hook")
    reply=board.reply
    assert reply[:12]==header+bytes([0,24,2,0]) and reply[28]==3
    assert struct.unpack_from("<HHHI",reply,12)==(27000,50000,750,7)
    assert reply[27]==1+managed and reply[31]==3
    if not managed:
        # Old C1 limits must stay unconfigured even after a factory detour.
        anchor=bytes(uc.mem_read(FLASH+0x1bc0,44))
        uc.mem_write(FLASH+0x1bc0,bytes([255])*44)
        uc.mem_write(FLASH+SLOT,record(0,7,28000,48000,750))
        board.invoke("board_dispatch_hook")
        assert struct.unpack_from("<HHHI",board.reply,12)==(65535,65535,750,7)
        assert board.reply[26:29]==bytes((0,1,0)) and not board.reply[30] and not writes
        uc.mem_write(FLASH+SLOT,record(0,7,27000,50000,750))
        uc.mem_write(FLASH+0x1bc0,anchor)
    command=header+bytes((0,12))+reply[18:22]+reply[12:18]+bytes((2,4))+bytes(42)
    blocked={}
    def reject(name, request=command):
        uc.mem_write(COMMAND,request)
        board.reply=None
        stats=board.invoke("board_dispatch_hook")
        assert board.reply and board.reply[8] in (3,4) and not writes, name
        blocked[name]={**stats,"rejected_status":board.reply[8]}
    reject("stale",command[:10]+bytes((6,))+command[11:])
    reject("change",command[:20]+bytes((1,))+command[21:])
    for name,reg in (("ring",0x8d2b1),("deferred",0x8d26c),
                     ("upload",board.symbols["config_upload"]+360+45)):
        board.write(reg,1)
        reject(name)
        board.write(reg,0)
    board.invoke("event",0,5)
    reject("suspended")
    board.invoke("event",0,6)
    board.write(FLASH+0x1bc0,0)
    reject("unverified")
    board.write(FLASH+0x1bc0,proof[0])
    uc.mem_write(COMMAND,command)
    board.reply=None
    try:
        board.invoke("board_dispatch_hook")
    except ValueError as err:
        assert "did not return" in str(err) and writes==[(0x8002e750,PPOR,4,10)]
    else:
        raise AssertionError("Restart fell through")
    assert board.reply is None
    result={"candidate_sha256":m["image_sha256"],"readback_hex":reply.hex(),"restart_hex":command.hex(),"query":query,"rejections":blocked,
            "reset_store":{"pc":hex(writes[0][0]),"address":hex(PPOR),"bytes":4,"value":10},
            "scope":"Unicorn synthetic identity, stored proof and RAM. Stops on the first modeled reset store. No hardware reset, restart or reconnection measured."}
    if not managed:
        result["legacy_threshold_readback"]=[65535,65535]
    (folder/"linked-qol-dispatch.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")
    print("PASS",folder.name,query,blocked)


if __name__=="__main__":
    for directory in sys.argv[1:]:
        check(Path(directory))
