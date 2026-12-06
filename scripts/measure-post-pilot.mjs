import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {pathToFileURL} from 'node:url';
const {discoverProject}=await import(pathToFileURL(resolve(process.argv[2]??'packages/project-kit/foundation/discovery.mjs')).href);
const root=mkdtempSync(join(tmpdir(),'ma-budget-metric-'));
function write(path,content){const file=join(root,path);mkdirSync(join(file,'..'),{recursive:true});writeFileSync(file,content);}
try{
 const authored=['Assets/Scripts/Combat','Backend/Orders','Libraries/Simulator'];
 for(const dir of authored){write(dir+'/Core.cs','public class Core { public int Tick() { return 1; } }');write(dir+'/Other.cs','public class Other {}');}
 for(let i=0;i<4200;i++){write(`Assets/Vendor/Noise/File${i}.cs`,'// synthetic dependency\n'.repeat(30));write(`Assets/Vendor/Noise/File${i}.cs.meta`,'guid: fixture');}
 write('Assets/Vendor/Noise/package.json','{"name":"synthetic-dependency"}');write('Assets/Vendor/Noise/LICENSE','Synthetic fixture');
 const report=discoverProject(root,{useCache:false});
 const files=report.inventory.files;
 const useful=files.filter(f=>authored.some(p=>f.path.startsWith(p+'/')));
 console.log(JSON.stringify({fixture:'three-authored-roots-4200-vendor-4200-meta',budget:{maxFiles:4000,maxTotalReadBytes:512000},authoredRoots:authored.length,rootsWithEvidence:authored.filter(p=>report.evidenceIndex.evidences.some(e=>e.path.startsWith(p+'/'))).length,rootsWithSystem:authored.filter(p=>report.systems.some(s=>s.rootPath===p)).length,authoredBytesRead:useful.reduce((n,f)=>n+f.bytes,0),totalBytesRead:report.metrics.contextBytesRead,systems:report.systems.length,truncated:report.completeness.truncated,classificationCounts:report.completeness.classificationCounts??null},null,2));
}finally{rmSync(root,{recursive:true,force:true});}
