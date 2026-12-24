// node tools/cow/render.mjs <outdir> [Move,Move]: draws the sheets with Chrome on a Mac. Then run slim.py and pack.mjs.
import{execFileSync}from"node:child_process";import fs from"node:fs";import path from"node:path";import os from"node:os";
const[out,only]=process.argv.slice(2);fs.mkdirSync(out,{recursive:true});const prof=fs.mkdtempSync(os.tmpdir()+"/cow-");
const url="file://"+path.join(import.meta.dirname,"cow.html")+(only?"#a="+only:"");
let html="";try{html=execFileSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",["--headless=new","--user-data-dir="+prof,"--no-first-run","--use-angle=metal","--enable-gpu","--ignore-gpu-blocklist","--timeout=170000","--dump-dom",url],{maxBuffer:1<<30,stdio:["ignore","pipe","ignore"],timeout:180000}).toString()}finally{fs.rmSync(prof,{recursive:true,force:true,maxRetries:5})}
const m=html.match(/<pre>@@(.*)@@<\/pre>/s);if(!m){console.log(html.slice(-1500));process.exit(1)}
const f=path.join(out,"anims.json");const all=fs.existsSync(f)?JSON.parse(fs.readFileSync(f)):{};
for(const s of JSON.parse(m[1])){fs.writeFileSync(path.join(out,s.name+".png"),Buffer.from(s.png.split(",")[1],"base64"));all[s.name]=s.meta}
fs.writeFileSync(f,JSON.stringify(all));console.log(Object.keys(all).join());
