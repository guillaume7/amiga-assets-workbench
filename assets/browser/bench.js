const el = id => document.getElementById(id);
const columns = 16, rows = 10, tile = 24;
const directions = {ArrowUp:[0,-1], ArrowDown:[0,1], ArrowLeft:[-1,0], ArrowRight:[1,0]};

function sample() {
    const bytes = new Uint8Array(2 * 16 * 2 * 2);
    for (let frame = 0; frame < 2; frame++) {
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const index = ((x + frame * 4) >> 2 ^ y >> 2) & 3;
                for (let plane = 0; plane < 2; plane++) {
                    if (index & (1 << plane)) {
                        bytes[frame * 64 + y * 4 + plane * 2 + (x >> 3)] |= 128 >> (x & 7);
                    }
                }
            }
        }
    }
    return new Blob([bytes]);
}

async function start() {
    const response = await fetch("core.wasm");
    if (!response.ok) throw new Error("Cannot load core.wasm (" + response.status + ")");
    const {instance} = await WebAssembly.instantiate(await response.arrayBuffer());
    const api = instance.exports;
    const memory = (address, count) => new Uint8Array(api.memory.buffer, address, count);
    const cells = () => memory(api.level(), columns * rows);
    const board = el("board"), context = board.getContext("2d");
    function drawMap() {
        for (const [i, value] of cells().entries()) {
            const x = i % columns * tile, y = Math.floor(i / columns) * tile;
            context.fillStyle = value ? "#a5ba97" : "#1d3832";
            context.fillRect(x, y, tile - 1, tile - 1);
            if (i === api.position()) {
                context.fillStyle = "#ffb06a";
                context.beginPath();
                context.arc(x + 12, y + 12, 7, 0, Math.PI * 2);
                context.fill();
            }
        }
        const i = api.position();
        el("levelStatus").textContent = "Position (" + i % columns + ", " + Math.floor(i / columns) + ")";
    }
    board.addEventListener("click", event => {
        board.focus();
        const rect = board.getBoundingClientRect();
        const x = Math.floor((event.clientX - rect.left) / rect.width * columns);
        const y = Math.floor((event.clientY - rect.top) / rect.height * rows);
        const cell = y * columns + x;
        api.paint(cell, 1 - cells()[cell]);
        drawMap();
    });
    board.addEventListener("keydown", event => {
        if (!Object.hasOwn(directions, event.key)) return;
        event.preventDefault();
        api.move(...directions[event.key]);
        drawMap();
    });
    el("reset").onclick = () => { api.start(); drawMap(); };
    el("save").onclick = () => {
        const data = {version:1, width:columns, height:rows, player:api.position(), tiles:[...cells()]};
        const url = URL.createObjectURL(new Blob([JSON.stringify(data)], {type:"application/json"}));
        const link = document.createElement("a");
        link.href = url;
        link.download = "level.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    el("load").onchange = async event => {
        const file = event.target.files[0];
        if (!file) return;
        try {
            if (file.size > 65536) throw new Error("Level exceeds 64 KiB");
            const data = JSON.parse(await file.text());
            if (data.version !== 1 || data.width !== columns || data.height !== rows ||
                !Number.isInteger(data.player) || data.player < 0 || data.player >= columns * rows ||
                !Array.isArray(data.tiles) || data.tiles.length !== columns * rows ||
                !data.tiles.every(v => v === 0 || v === 1)) throw new Error("Invalid level format");
            memory(api.input(), data.tiles.length).set(data.tiles);
            if (!api.restore(data.player)) throw new Error("Player starts in a wall");
            drawMap();
        } catch (error) {
            el("levelStatus").textContent = error.message;
        }
        event.target.value = "";
    };
    let source = sample(), revision = 0;
    const canvas = el("picture"), status = el("frameStatus");
    async function renderFrame() {
        const current = ++revision;
        try {
            const [w,h,p,offset,frame] = ["width","height","planes","offset","frame"].map(key => {
                const field = el(key);
                if (!field.checkValidity() || !Number.isSafeInteger(field.valueAsNumber))
                    throw new Error("Enter whole numbers within the indicated limits.");
                return field.valueAsNumber;
            });
            const size = Math.ceil(w / 16) * 2 * h * p;
            const begin = offset + size * frame, end = begin + size;
            if (!Number.isSafeInteger(end) || end > source.size) throw new Error("Frame extends beyond source.");
            const bytes = await source.slice(begin, end).arrayBuffer();
            if (current !== revision) return;
            memory(api.input(), size).set(new Uint8Array(bytes));
            if (!api.decode(w,h,p,Number(el("layout").value),size)) throw new Error("Unsupported frame geometry.");
            const pixels = memory(api.output(), w * h);
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d"), image = ctx.createImageData(w,h);
            for (let i = 0; i < pixels.length; i++) {
                const shade = Math.round(pixels[i] * 255 / (2 ** p - 1));
                image.data.set([shade,shade,shade,255], i * 4);
            }
            ctx.putImageData(image,0,0);
            canvas.hidden = false;
            status.textContent = "Bytes " + begin + "–" + (end - 1) + " · " + size + " bytes/frame · grayscale index preview";
        } catch (error) {
            if (current !== revision) return;
            canvas.getContext("2d").clearRect(0,0,canvas.width,canvas.height);
            status.textContent = error.message;
        }
    }
    el("source").onchange = event => {
        source = event.target.files[0] || sample();
        el("frame").value = 0;
        renderFrame();
    };
    el("settings").oninput = renderFrame;
    api.start();
    drawMap();
    await renderFrame();
    el("boot").hidden = true;
}

start().catch(error => { el("boot").textContent = error.message; });
