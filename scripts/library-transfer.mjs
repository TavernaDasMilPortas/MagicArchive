import {readFileSync,existsSync,readdirSync,lstatSync,realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {inspectLibraryImportRecovery,recoverLibraryImport} from './library-import-recovery.mjs';
import {digest} from '../packages/domain/commands.mjs';
import {exportLibraryBundle,importLibraryBundle,inspectLibraryReconciliation,stageLibraryReconciliation} from '../packages/project-kit/portability/library-bundle.mjs';

// The supported CLI deliberately imports to a fresh data directory only.
// Existing production libraries must never be merged or implicitly replaced.
function args(argv){
 const [action,...rest]=argv;
 if(!['export','preview','import','recover-preview','recover','reconcile-preview','reconcile-stage'].includes(action)||rest.length%2!==0)throw Error('Usage: library-transfer.mjs export|preview|import --data PATH --bundle PATH [--roots MAP.json] [--expected-preview-hash SHA256]');
 const out={action};
 for(let i=0;i<rest.length;i+=2){
  const k=rest[i],v=rest[i+1];
  if(!['--data','--bundle','--roots','--expected-preview-hash'].includes(k)||Object.hasOwn(out,k)||!v||v.startsWith('--'))throw Error('Invalid or duplicate option: '+k);
  out[k]=v;
 }
 if(!out['--data']||(!['recover-preview','recover'].includes(action)&&!out['--bundle']))throw Error('Explicit --data and --bundle paths required');
 return out;
}
function fresh(path){
 if(existsSync(path)){
  const st=lstatSync(path);
  if(!st.isDirectory()||st.isSymbolicLink()||readdirSync(path).length)throw Error('Transfer destination must be a new or empty data directory; existing libraries are preserved');
 }
}
function rootMap(file){
 if(!file)return {};
 const st=lstatSync(file);
 if(!st.isFile()||st.isSymbolicLink()||st.size>1024*1024)throw Error('Invalid roots map');
 return validateRootMap(JSON.parse(readFileSync(file,'utf8')));
}
function validateRootMap(value){
 if(!value||Array.isArray(value)||typeof value!=='object')throw Error('Roots map must be a JSON object');
 for(const [k,v] of Object.entries(value))if(!/^project-[a-f0-9]{16}$/.test(k)||typeof v!=='string'||!v.trim())throw Error('Invalid project/root mapping');
 return value;
}
export function runLibraryTransfer(argv,{rootOverrides:explicitRoots,reviewDir,selection}={}){
 const a=args(argv),dataDir=resolve(a['--data']);
 if(a.action==='recover-preview')return {action:a.action,...inspectLibraryImportRecovery(dataDir)};
 if(a.action==='recover')return {action:a.action,...recoverLibraryImport(dataDir,{confirm:true,expectedPreviewHash:a['--expected-preview-hash']})};
 const bundleDir=resolve(a['--bundle']);
 if(a.action==='reconcile-preview')return inspectLibraryReconciliation({dataDir,bundleDir});
 if(a.action==='reconcile-stage')return stageLibraryReconciliation({dataDir,bundleDir,reviewDir,selection,confirm:true,expectedPreviewHash:a['--expected-preview-hash']});
 if(a.action==='export')return {action:'export',...exportLibraryBundle({dataDir,targetDir:bundleDir})};
 fresh(dataDir);
 if(explicitRoots!==undefined&&a['--roots'])throw Error('Choose one root map source');
 const rootOverrides=explicitRoots===undefined?rootMap(a['--roots']):validateRootMap(explicitRoots);
 const opts={bundleDir,dataDir,rootOverrides,allowOverwrite:false,rotateTokens:true,requireEmptyDestination:true};
 const preview=importLibraryBundle(opts);
 const ids=new Set(preview.projectBindings.map(x=>x.projectId));
 if(Object.keys(rootOverrides).some(k=>!ids.has(k)))throw Error('Roots map contains a project absent from the bundle');
 const fullyBound=preview.rebinds.length===ids.size;
 const previewHash=digest({bundleDir:realpathSync(bundleDir),dataDir,preview,fullyBound,bundleManifest:readFileSync(resolve(bundleDir,'bundle-manifest.json'),'utf8')});
 if(a.action==='preview')return {action:'preview',...preview,ready:preview.ready&&fullyBound,fullyBound,previewHash,imported:false};
 if(!preview.ready||!fullyBound)throw Error('Resolve all conflicts and supply explicit roots for every project before importing');
 if(a['--expected-preview-hash']!==previewHash)throw Error('Preview changed or not confirmed; run preview again and pass its exact hash');
 fresh(dataDir);
 const result=importLibraryBundle({...opts,confirm:true,expectedManifestHash:preview.bundleManifestHash});
 // Output contains no credential returned by rebindProjectRoot.
 return {action:'import',imported:result.imported,transferReceipt:result.transferReceipt,projectFilesRestored:false,warnings:result.warnings};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))try{
 const result=runLibraryTransfer(process.argv.slice(2));
 console.log(JSON.stringify(result,null,2));
}catch(e){console.error(JSON.stringify({error:e.code??'TRANSFER_REJECTED',message:e.message}));process.exitCode=1;}
