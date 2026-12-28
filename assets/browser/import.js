const disk = document.querySelector("#disk"), status = document.querySelector("#result");
disk.onchange = async () => {
    const file = disk.files[0];
    if (!file) return;
    disk.disabled = true;
    status.textContent = "Checking disk hashes, extracting assets and building local tools…";
    try {
        const response = await fetch("/import", {method:"POST", body:file, headers:{"X-Workbench":"import"}});
        const data = await response.json();
        if (!response.ok) throw Error(data.error);
        sessionStorage.setItem("receipt", data.map(r => [r.id, r.status, r.warning].filter(Boolean).join(" · ")).join(" / "));
        location.assign("/?game=" + data[0].id);
    } catch (e) {
        status.textContent = e.message;
        disk.disabled = false;
        disk.value = "";
    }
};
status.textContent = sessionStorage.getItem("receipt") || "";
sessionStorage.removeItem("receipt");
const {games} = await (await fetch("/catalog.json")).json();
for (const game of games) {
    const row = document.createElement("details"), title = document.createElement("summary");
    title.textContent = game.title + " · " + game.sha256.length + (game.sha256.length===1?" disk":" disks");
    const notes = document.createElement("p"), addresses = document.createElement("pre");
    notes.textContent = game.notes;
    addresses.textContent = ["SHA-256", ...game.sha256, "", game.image+" · "+game.coordinates+" · base "+game.base,
        ...Object.entries({...game.code,...game.data}).map(([name,value])=>name+"  "+value)].join("\n");
    row.append(title,notes,addresses);
    document.querySelector("#catalog").append(row);
}
