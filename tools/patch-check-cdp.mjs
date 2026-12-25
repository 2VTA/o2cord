// Reads the reporter's console output from the second Discord started by patch-check.sh
import fs from "fs";
let page;
for (let i = 0; i < 40 && !page; i++) {
    try { page = (await (await fetch("http://127.0.0.1:9231/json")).json()).find(x => x.type === "page" && /discord\.com\/(login|app|channels)/.test(x.url)); } catch { /* not up yet */ }
    if (!page) await new Promise(r => setTimeout(r, 1000));
}
if (!page) { console.log("Discord did not open"); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl), out = [];
const clean = a => a.map(x => x.value ?? x.description ?? "").join(" ").replace(/%c|color:[^;]*;|background:[^;]*;|font-weight:[^;]*;|border-radius:[^;]*;/g, "").replace(/[ \t]+/g, " ").trim();
const end = () => {
    const bad = out.filter(s => /Patch by|Find Fail|fatal/.test(s)).map(s => s.replace(/^.*?(Patch by|Webpack Find Fail)/s, "$1"));
    fs.writeFileSync(process.argv[2], bad.join("\n\n"));
    console.log(`${bad.length} problems`); bad.forEach(b => console.log("- " + b.slice(0, 260).replace(/\n/g, " ")));
    if (process.argv[3]) { // also save every Discord module's source, to write fixes against
        ws.onmessage = e => { const d = JSON.parse(e.data); if (d.id === 9) { fs.writeFileSync(process.argv[3], d.result.result.value); process.exit(0); } };
        ws.send(JSON.stringify({ id: 9, method: "Runtime.evaluate", params: { returnByValue: true, expression: "(()=>{const m=Vencord.Webpack.wreq.m,o={};for(const id in m){let f=m[id];const s=Object.getOwnPropertySymbols(f).find(s=>/originalFactory/.test(String(s)));o[id]=Function.prototype.toString.call(s?f[s]:f)}return JSON.stringify(o)})()" } }));
    } else setTimeout(() => process.exit(0), 200);
};
ws.onopen = () => ws.send('{"id":1,"method":"Runtime.enable"}');
ws.onmessage = e => {
    const d = JSON.parse(e.data);
    if (d.method !== "Runtime.consoleAPICalled") return;
    const s = clean(d.params.args); out.push(s);
    if (/Finished test|fatal error/.test(s)) end();
};
setTimeout(end, 100000);
