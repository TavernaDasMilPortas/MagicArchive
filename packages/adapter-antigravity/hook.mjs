// Compatibility entry point. The official payload adapter lives in the native plugin.
await import('../../plugins/antigravity/scripts/observe.mjs').then(async ({observe})=>{
 const {readFileSync}=await import('node:fs');const {join}=await import('node:path');const {homedir}=await import('node:os');let raw={};try{raw=JSON.parse(readFileSync(0,'utf8')||'{}');if(!raw.hookEventName)raw.hookEventName=process.argv[2];observe(raw,process.env.MAGICARCHIVE_DATA??join(process.env.LOCALAPPDATA??homedir(),'MagicArchive'))}catch{console.error('MagicArchive observer: event not collected')}process.stdout.write(JSON.stringify(raw.hookEventName==='PreToolUse'?{decision:'allow'}:{})+'\n')
});
