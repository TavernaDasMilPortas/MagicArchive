// Explicit local-only setup; never opens firewall rules or publishes a port.
import {spawnSync} from 'node:child_process';
import {isIP} from 'node:net';
import {existsSync,writeFileSync,chmodSync,rmSync,lstatSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolveSafeProjectPath} from '../packages/project-kit/safe-path.mjs';
export function configureSharedAuthority(data,{bind,host=bind,port=47842,confirm=false,openssl='openssl'}={}){
 if(confirm!==true)throw Error('LOCAL_CONFIRMATION_REQUIRED');
 if(!isIP(bind)||['0.0.0.0','::'].includes(bind)||!Number.isInteger(port)||port<1024||port>65535||typeof host!=='string'||!(isIP(host)||/^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,62})?\.)*[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,62})?$/.test(host)))throw Error('INVALID_SHARED_ADDRESS');
 const names=['shared-authority.json','shared-authority-cert.pem','shared-authority-key.pem'];
 const paths=names.map(n=>resolveSafeProjectPath(data,n).fullPath);
 if(paths.some(existsSync))throw Error('SHARED_CONFIG_EXISTS: preserve existing certificate and device pins; review manually');
 const endpoint='https://'+(isIP(host)===6?'['+host+']':host)+':'+port+'/v1/shared';
 // Reserve names exclusively, to prevent replacing existing local files.
 const owned=[];
 try{
  for(const p of paths){writeFileSync(p,'',{flag:'wx',mode:0o600});owned.push(p);}
  const result=spawnSync(openssl,['req','-x509','-newkey','rsa:3072','-nodes','-keyout',paths[2],'-out',paths[1],'-subj','/CN=MagicArchive shared authority','-addext','subjectAltName='+(isIP(host)?'IP:':'DNS:')+host,'-days','365'],{stdio:'ignore',windowsHide:true,timeout:30000});
  if(result.status!==0||result.error)throw Error('OPENSSL_REQUIRED: install a trusted OpenSSL or configure certificate/key manually');
  if(process.platform!=='win32')chmodSync(paths[2],0o600);
  writeFileSync(paths[0],JSON.stringify({enabled:true,bind,port,endpoint},null,2)+'\n',{mode:0o600});
  return {endpoint,bind,port,restartRequired:true,firewallChanged:false};
 }catch(e){for(const p of owned)if(lstatSync(p).isFile())rmSync(p);throw e;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const [data,bind,host,port,flag]=process.argv.slice(2);console.log(JSON.stringify(configureSharedAuthority(data,{bind,host,port:Number(port),confirm:flag==='--confirm-local'})));}
 catch(e){console.error(e.message);process.exitCode=1;}
}
