import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const {instance} = await WebAssembly.instantiate(await readFile(new URL("core.wasm", import.meta.url)));
const c = instance.exports;
const view = (p, n) => new Uint8Array(c.memory.buffer, p, n);
c.start();
assert.equal(c.position(), 17);
assert.equal(c.move(-1,0), 0);
assert.equal(c.paint(18,1), 1);
assert.equal(c.move(1,0), 0);
assert.equal(c.paint(18,0), 1);
assert.equal(c.move(1,0), 1);
assert.equal(c.position(), 18);
assert.equal(c.paint(18,1), 0);
view(c.input(),160).fill(0);
assert.equal(c.restore(159),1);
assert.equal(c.move(1,0),0);
view(c.input(),160)[41] = 4;
assert.equal(c.restore(1),0);
assert.equal(c.position(),159);
for (const [layout, bytes] of [
    [0, [128,0,64,0,0,0,128,0]],
    [1, [128,0,0,0,64,0,128,0]]
]) {
    view(c.input(),8).set(bytes);
    assert.equal(c.decode(2,2,2,layout,8), 1);
    assert.deepEqual([...view(c.output(),4)], [1,2,2,0]);
}
assert.equal(c.decode(2,2,2,0,7),0);
assert.equal(c.decode(513,1,1,0,66),0);
console.log("Passed map, movement, restore and bitplane ABI checks");

// Two planes alternate by word within a row spanning two groups.
view(c.input(),8).set([0x80,0,0x40,0,0,0,0x80,0]);
assert.equal(c.decode(32,1,2,2,8),1);
assert.deepEqual([...view(c.output(),2)], [1,2]);
assert.equal(view(c.output(),32)[16],2);
