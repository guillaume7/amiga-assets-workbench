"""Generate read-only path, animation and weapon tables for this disk revision."""
from pathlib import Path
import hashlib,sys
stage=Path(sys.argv[1]).read_bytes()
if hashlib.sha256(stage).hexdigest()!="0b6d60593f92811210ff8ccc508992ac9faf2307128d265b423433c8e309260b":
    raise ValueError("Unsupported Dogs of War stage")
for name,start,end in [('paths',0x107e,0x1bc6),('cycles',0x90e2,0x9168),('guns',0x9168,0x925a),('walk_table',0x6c74,0x6cc8),
                       ('deaths',0x7eb6,0x7efa),('prices',0xacde,0xad56),
                       ('flame_vectors',0x7cce,0x7d26),('grenade_vectors',0x7fc4,0x8032),('packs',0xaf08,0xaf24),('weapon_specs',0x72ca,0x737e),
                       ('rewards',0xa422,0xa452),('barrages',0x2bfe,0x2dfe),
                       ('bullet_colors',0x8982,0x89d6),('shot_samples',0x8352,0x8376)]:
    print(f'static const unsigned char {name}[]={{ // stage ${start:x}')
    for i in range(start,end,16):
        print('    '+','.join(map(str,stage[i:min(i+16,end)]))+',')
    print('};')
