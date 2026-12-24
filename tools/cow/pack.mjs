// node tools/cow/pack.mjs <pets folder> <sheets folder>: adds the cow to the pets that come with the app. Run it again after import-cats.mjs.
import fs from "node:fs"; const [pets,from]=process.argv.slice(2); const anims=JSON.parse(fs.readFileSync(from+"/anims.json")); delete anims.Pat;
fs.mkdirSync(pets+"/cow-1",{recursive:true}); for(const f of [...Object.keys(anims),"Pat"]) fs.copyFileSync(`${from}/${f}.png`,`${pets}/cow-1/${f}.png`);
const list=JSON.parse(fs.readFileSync(pets+"/index.json")).filter(p=>p.id!=="cow-1");
list.push({id:"cow-1",name:"Clover the cow",group:"Farm",kind:"cow",zoom:.8,smooth:true,faces:"right",body:{l:-15,t:-35,r:18,b:2},anims}); fs.writeFileSync(pets+"/index.json",JSON.stringify(list)+"\n");
