import {createServer} from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {isAbsolute,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runLibraryTransfer} from './library-transfer.mjs';

const ACTIONS=new Set(['export','preview','import','recover-preview','recover']);
const MAX_BODY=128*1024;
function json(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value))}
function validPath(p){return typeof p==='string'&&p.length>0&&p.length<=4096&&!p.includes('\0')&&isAbsolute(p)}
function argumentsFor(input){
 if(!input||Array.isArray(input)||typeof input!=='object'||Object.keys(input).some(k=>!['action','data','bundle','roots','confirm','previewHash'].includes(k))||!ACTIONS.has(input.action)||!validPath(input.data))throw Error('Ação e caminho absoluto da Biblioteca são obrigatórios');
 const {action}=input,recovery=action.startsWith('recover'),mutating=['export','import','recover'].includes(action);
 if(mutating&&input.confirm!==true)throw Error('Confirmação explícita obrigatória');
 if(!recovery&&!validPath(input.bundle))throw Error('Informe um caminho absoluto para o pacote');
 if(['import','recover'].includes(action)&&! /^[a-f0-9]{64}$/.test(input.previewHash??''))throw Error('Prévia válida obrigatória');
 const roots=input.roots??{};
 if(!roots||Array.isArray(roots)||typeof roots!=='object'||Object.keys(roots).length>200||Object.entries(roots).some(([id,path])=>!/^project-[a-f0-9]{16}$/.test(id)||!validPath(path)))throw Error('Mapeamento de projetos inválido');
 return {argv:[action,'--data',input.data,...(recovery?[]:['--bundle',input.bundle]),...(['import','recover'].includes(action)?['--expected-preview-hash',input.previewHash]:[])],rootOverrides:roots};
}
const UI=String.raw`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Portal de Transferência · MagicArchive</title><style nonce="__NONCE__">
:root{color-scheme:dark;font-family:system-ui,sans-serif;background:#10151d;color:#e4eaf3}body{max-width:880px;margin:0 auto;padding:24px}h1{font-size:1.8rem}section{background:#19222e;border:1px solid #435164;border-radius:12px;padding:18px;margin:16px 0}label{display:block;margin:12px 0 4px}input{box-sizing:border-box;width:100%;padding:10px;border:1px solid #708095;border-radius:6px;background:#10151d;color:inherit}input[type=checkbox]{width:auto}button{padding:10px 16px;margin:6px 4px 0 0;border:1px solid #9db4da;border-radius:6px;background:#304769;color:inherit;font-weight:bold;cursor:pointer}button:disabled{opacity:.5;cursor:default}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#10151d;padding:12px;max-height:460px;overflow:auto}#status{font-weight:bold}small{color:#b7c4d5}
</style></head><body><h1>Portal de Transferência</h1><p>Exporte sua Biblioteca, vincule os projetos clonados em outro computador e restaure apenas em um destino novo. Esta ferramenta é separada do Core e não instala nada no projeto.</p><section><strong>Antes de começar</strong><p>Feche MagicArchive, inclusive a demonstração. Preserve a origem. O pacote pode conter dados do projeto: não compartilhe sem revisar. Credenciais locais conhecidas não são exportadas; isso não é uma auditoria completa de segredos.</p><label for="data">Diretório de dados (origem para exportar; destino para importar ou recuperar)</label><input id="data" placeholder="C:\\dados-teste"><label for="bundle">Diretório do pacote</label><input id="bundle" placeholder="D:\\biblioteca-exportada"><div id="roots"></div><label><input id="confirm" type="checkbox"> Confirmo o destino/origem informado e a operação de escrita selecionada.</label><button id="export">Exportar pacote</button><button id="preview">Ver prévia da importação</button><button id="import" disabled>Importar prévia confirmada</button><button id="recover-preview">Ver prévia de recuperação</button><button id="recover" disabled>Recuperar prévia confirmada</button></section><section><div id="status" role="status" aria-live="polite">Nenhuma ação executada.</div><pre id="result">Os recibos e conflitos aparecerão aqui.</pre></section>
<script nonce="__NONCE__">
const token=location.hash.slice(1);history.replaceState(null,'',location.pathname);const by=id=>document.getElementById(id);let preview=null,busy=false;
const ids=['export','preview','import','recover-preview','recover'];
function refresh(){for(const id of ids){by(id).disabled=busy||(id==='import'&&(!preview||preview.action!=='preview'||preview.ready!==true||!by('confirm').checked))||(id==='recover'&&(!preview||preview.action!=='recover-preview'||preview.canRecover!==true||!by('confirm').checked))||(id==='export'&&!by('confirm').checked)}}
function rootMap(){return Object.fromEntries([...by('roots').querySelectorAll('input')].filter(x=>x.value.trim()).map(x=>[x.dataset.project,x.value.trim()]))}
function addRoots(bindings){const prior=rootMap();by('roots').replaceChildren();for(const b of bindings??[]){const l=document.createElement('label'),i=document.createElement('input');i.id='root-'+b.projectId;i.dataset.project=b.projectId;l.htmlFor=i.id;l.textContent='Nova raiz do projeto '+b.projectId;i.value=prior[b.projectId]??'';i.placeholder='C:\\Projetos\\SeuJogo';i.addEventListener('input',invalidate);by('roots').append(l,i)}}
function invalidate(){preview=null;by('status').textContent='Dados alterados. Gere uma nova prévia.';refresh()}
by('data').addEventListener('input',invalidate);by('bundle').addEventListener('input',invalidate);by('confirm').addEventListener('change',refresh);
async function run(action){if(busy)return;const payload={action,data:by('data').value.trim(),bundle:by('bundle').value.trim(),roots:rootMap(),confirm:by('confirm').checked};if(action==='import'||action==='recover')payload.previewHash=preview?.previewHash;busy=true;refresh();by('status').textContent='Executando '+action+'…';
try{const response=await fetch('/api/transfer',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify(payload)});const value=await response.json();by('result').textContent=JSON.stringify(value,null,2);if(!response.ok){preview=null;by('status').textContent='Operação recusada. Confira os detalhes.';return}if(action==='preview'){addRoots(value.projectBindings);preview=value;by('status').textContent=value.ready?'Prévia pronta para confirmação.':'Preencha os vínculos ou resolva os conflitos e gere outra prévia.'}else if(action==='recover-preview'){preview=value;by('status').textContent=value.canRecover?'Recuperação disponível mediante confirmação.':'Nenhuma recuperação disponível.'}else{preview=null;by('confirm').checked=false;by('status').textContent='Operação concluída. Confira o recibo.'}}catch(e){preview=null;by('status').textContent='Resultado não confirmado. Confira o estado antes de tentar novamente.';by('result').textContent=String(e)}finally{busy=false;refresh()}}
for(const id of ids)by(id).addEventListener('click',()=>run(id));if(!token){by('status').textContent='Abra o endereço completo exibido no terminal, incluindo o identificador da sessão.';for(const id of ids)by(id).disabled=true}else refresh();
</script></body></html>`;

export async function startTransferPortal(){
 const token=randomBytes(32).toString('hex'),nonce=randomBytes(18).toString('base64');
 let origin,host;
 const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  if(req.headers.host!==host){json(res,403,{error:'HOST_REJECTED'});return}
  if(req.method==='GET'&&req.url==='/'){
   res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(UI.replaceAll('__NONCE__',nonce));return;
  }
  if(req.method!=='POST'||req.url!=='/api/transfer'){json(res,404,{error:'NOT_FOUND'});return}
  const supplied=Buffer.from(req.headers.authorization??''),expected=Buffer.from('Bearer '+token);
  if(req.headers.origin!==origin||supplied.length!==expected.length||!timingSafeEqual(supplied,expected)||req.headers['content-type']!=='application/json'){json(res,403,{error:'LOCAL_SESSION_REQUIRED'});return}
  try{
   let n=0;const chunks=[];
   for await(const chunk of req){n+=chunk.length;if(n>MAX_BODY){json(res,413,{error:'BODY_TOO_LARGE'});return}chunks.push(chunk)}
   const {argv,rootOverrides}=argumentsFor(JSON.parse(Buffer.concat(chunks).toString('utf8')));
   const result=runLibraryTransfer(argv,{rootOverrides});
   json(res,200,result);
  }catch(e){json(res,409,{error:e.code??'TRANSFER_REJECTED',message:String(e.message).slice(0,4096)})}
 });
 server.requestTimeout=30000;server.headersTimeout=10000;
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)});
 host='127.0.0.1:'+server.address().port;origin='http://'+host;
 return {origin,token,close:()=>new Promise((ok,fail)=>{server.close(e=>e?fail(e):ok());server.closeIdleConnections()})};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const portal=await startTransferPortal();
 console.log('Abra o portal local: '+portal.origin+'/#'+portal.token);
 console.log('Feche esta janela quando terminar. O Core precisa estar parado.');
}
