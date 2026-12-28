"""Run unmodified Dogs of War routines against the WASM path interpreter."""
import json,sys,subprocess
from pathlib import Path
import machine68k as m
root=Path(sys.argv[1])
stage=(root/'dogs-of-war/dow-stage.bin').read_bytes()
body=(root/'dogs-of-war/mission-00.bin').read_bytes()[28:]
machine=m.Machine(m.CPUType.M68000,1024)
ram,cpu=machine.mem,machine.cpu
end=machine.create_execute_end('returned')
ram.w16(0x400,0xa000|machine.traps.alloc(lambda *_:end))
base=0x2be4
ram.w_block(base,stage)
ram.w_block(0x6ab14,body)
cpu.w_reg(m.Register.A5,0)
def call(address):
    ram.w32(0xefffc,0x400)
    cpu.w_sp(0xefffc)
    cpu.w_pc(base+address)
    if machine.execute(300000).result!=end:
        raise ValueError(hex(address))
rows=[]
try:
    ram.w16(0x2cc,65535)
    call(0x653e)
    for t in range(500):
        for addr in [0x8f76,0x8e82,0x925a]:
            call(addr)
        actors=[]
        for i in range(25):
            p=0x498+i*64
            if ram.r16(p+4):
                actors.append([i,((ram.r16(p)+32768)&65535)-32868,((ram.r16(p+2)+32768)&65535)-32868,ram.r16(p+8)])
        rows.append([ram.r32(0x1e40)-0x6ab14,actors])
        # Controlled scroll, independent of player collisions and rendering.
        ram.w8(0x1e3e,(185+t)&255)
        for i in range(25):
            p=0x49a+64*i
            ram.w16(p,(ram.r16(p)+1)&65535)
finally:
    machine.cleanup()
subprocess.run(['node',str(Path(__file__).with_suffix('.mjs')),str(root)],input=json.dumps(rows),text=True,check=True)
