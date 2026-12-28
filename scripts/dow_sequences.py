"""Controlled M68000 references for player loss, weapon parameters and lateral legs."""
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
def slots(addr,n,stride,flag):
    return [[i,ram.r16(addr+i*stride),ram.r16(addr+i*stride+2),ram.r16(addr+i*stride+8)]
            for i in range(n) if ram.r16(addr+i*stride+flag)]
refs={'death':[],'weapons':[],'legs':[]}
try:
    cpu.w_reg(m.Register.A4,0x360)
    ram.w16(0x300,1)  # Select the blond player at $7e6e.
    for joy in (1,9,8,10,2,6,4,5):
        ram.w16(0x360,3)
        ram.w8(0x396,joy)
        call(0x7e48)
        seq=[]
        while ram.r16(0x3b0) and len(seq)<40:
            call(0x7e34)
            if ram.r16(0x3b0):
                p=ram.r16(0x366)
                seq.append(p)
        refs['death'].append(seq)
    ram.w16(0x300,0)
    for i in range(18):
        ram.w16(0x36c,i)
        call(0x722c)
        refs['weapons'].append([ram.r16(0x360+j) for j in (74,76)]+[ram.r8(0x3ae),ram.r16(0x3c4)])
    for leg in [1,3,5]:
        ram.w_block(0x498,bytes(0x1e52-0x498))
        ram.w16(0x2cc,leg-1)
        call(0x653e)
        rows=[]
        for t in range(384):
            for addr in [0x8f76,0x8e82,0x925a]:
                call(addr)
            guns=[]
            for addr,n,stride in [(0x1c72,6,12),(0x1b92,16,14)]:
                guns.extend([[ram.r16(k+6),ram.r16(k+2),ram.r16(k+4)]for k in range(addr,addr+n*stride,stride)if ram.r16(k)])
            rows.append([ram.r32(0x1e40)-0x6ab14,slots(0x498,25,64,4),guns])
            ram.w8(0x1e3e,(185+t)&255)
            for i in range(25):
                p=0x498+64*i
                ram.w16(p,(ram.r16(p)+(-2 if leg==3 else 2))&65535)
        refs['legs'].append(rows)
finally:
    machine.cleanup()
subprocess.run(['node',str(Path(__file__).with_suffix('.mjs')),str(root)],input=json.dumps(refs),text=True,check=True)

report = root / "dow-shop/report.json"
if report.exists():
    shop = (root / "dogs-of-war/shop.bin").read_bytes()
    captures = {c["frame"]: c["ram"] for c in json.loads(report.read_text())["captures"]}
    for frame, balance in [(5350, 16400), (5600, 13500)]:
        memory = captures[frame]
        screen = bytes.fromhex("".join(memory[f"{a:x}"] for a in range(0x62de8, 0x62de8+32000, 4000)))
        assert len(screen) == 32000 and screen == shop
        assert int(memory["360"][180:184], 16) == balance
        print("SAE shop screen and balance matched at field", frame)

report = root / "dow-flames/report.json"
if report.exists():
    # $cd5e transposes sixteen interleaved rows into four planes per frame.
    src = (root / "dogs-of-war/graphics-0.bin").read_bytes()[0x18f68:][:1536]
    frames = b"".join(src[i+j:i+j+2] for i in range(0,1536,128)
                      for plane in range(0,8,2) for j in range(plane,128,8))
    for capture in json.loads(report.read_text())["captures"]:
        assert bytes.fromhex(capture["ram"]["4b2ba"]) == frames
        print("SAE flame frames matched at field",capture["frame"])
