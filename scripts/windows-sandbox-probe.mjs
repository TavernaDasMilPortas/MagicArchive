import {prepareWindowsSandboxProbe} from '../packages/tool-forge/windows-sandbox-probe.mjs';
try{const [parent,flag]=process.argv.slice(2);console.log(JSON.stringify(prepareWindowsSandboxProbe({parent,confirm:flag==='--confirm'}),null,2))}catch(e){console.error(e.message);process.exitCode=1}
