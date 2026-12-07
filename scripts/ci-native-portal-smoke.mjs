
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {portalRead,portalSnapshot,PORTAL_URI,PORTAL_TOOL_NAMES} from '../packages/mcp-server/native-portal.mjs';
// A browser sandbox emulates the documented transport, not Antigravity.
// The tool payloads come from the real fixture Core/MCP, not canned summaries.
export async function exerciseNativePortal(context,{projectId,port,mcp,screenshotDir}){
 const page=await context.newPage(),errors=[],calls=[];
 page.on('pageerror',e=>errors.push(e.message));
 const origin='https://magicarchive-fixture.invalid',resource=portalRead(PORTAL_URI).contents[0].text;
 const bridge=(name,args)=>{
  if(args.expectedProjectId!==projectId)throw Error('Wrong project');
  calls.push(name);
  if(PORTAL_TOOL_NAMES.includes(name))return portalSnapshot(args,projectId,(tool,parameters)=>{const {expectedProjectId,...rest}=parameters;assert.equal(expectedProjectId,projectId);return {content:[{type:'text',text:JSON.stringify(mcp(tool,rest))}]};},name,{port});
  if(!['get_foundation_preview','read_foundation_preview_artifact'].includes(name))throw Error('Fixture refuses non-read tools');
  const {expectedProjectId,...rest}=args;return {content:[{type:'text',text:JSON.stringify(mcp(name,rest))}]};
 };
 const shell=`<!doctype html><html><body style="margin:0"><iframe title="Native fixture" id="native" sandbox="allow-scripts" style="width:100%;height:98vh;border:0"></iframe><script>
 const f=document.getElementById('native');
 const send=m=>f.contentWindow.postMessage({jsonrpc:'2.0',...m},'*');
 window.fixtureNotify=d=>send({method:'ui/notifications/tool-result',params:d});
 addEventListener('message',async e=>{if(e.source!==f.contentWindow||e.data?.jsonrpc!=='2.0')return;const m=e.data;
  if(m.method==='ui/initialize')send({id:m.id,result:{}});
  if(m.method==='ui/open-link'){window.openedDashboard=m.params.url;send({id:m.id,result:{}});}
  if(m.method==='ui/notifications/initialized'){try{window.fixtureNotify(await window.fixtureCall('open_arcane_library',{expectedProjectId:'${projectId}'}));}catch{send({method:'ui/notifications/tool-cancelled'});}}
  if(m.method==='tools/call'){try{send({id:m.id,result:await window.fixtureCall(m.params.name,m.params.arguments)});}catch{send({id:m.id,error:{code:-32603,message:'Fixture call denied'}});}}
 });
 f.src='/portal';
 </script></body></html>`;
 try{
  await page.exposeFunction('fixtureCall',bridge);
  await page.route(origin+'/**',route=>route.fulfill({contentType:'text/html',body:route.request().url()===origin+'/portal'?resource:shell}));
  await page.goto(origin+'/host');
  const frame=page.frameLocator('#native');
  await frame.getByText('Conectado · somente leitura',{exact:true}).waitFor({timeout:30000});
  await frame.getByRole('button',{name:'Abrir dashboard local'}).click();await frame.locator('#dashboard-status').filter({hasText:'Solicitação enviada'}).waitFor();assert.equal(await page.evaluate(()=>window.openedDashboard),'http://127.0.0.1:'+port+'/');
  await frame.getByRole('button',{name:'Fundação',exact:true}).click();
  await frame.getByRole('heading',{name:'Inspeção de artefatos propostos'}).waitFor();
  await frame.getByRole('button',{name:'Carregar lista de artefatos'}).click();
  await frame.getByRole('button',{name:'Ler',exact:true}).waitFor({state:'visible'});
  await frame.locator('#artifact-select option').first().waitFor({state:'attached'});
  await frame.getByRole('button',{name:'Ler',exact:true}).click();
  await frame.locator('#artifact-body').filter({hasText:/\S/}).waitFor();
  assert(calls.includes('read_foundation_preview_artifact'));
  // Unsolicited data from the same host for another project cannot repin.
  await page.evaluate(()=>window.fixtureNotify({structuredContent:{projectId:'project-ffffffffffffffff',scope:'read_only',stage:'completed'}}));
  await frame.getByRole('alert').filter({hasText:'Projeto divergente'}).waitFor();
  assert((await frame.locator('#project').textContent()).includes(projectId));
  await frame.getByRole('button',{name:'Mapa',exact:true}).click();
  await frame.getByRole('heading',{name:'Mapa da Biblioteca'}).waitFor();
  if(await frame.locator('#map-controls').isVisible()){
   await frame.getByRole('button',{name:'Ampliar mapa'}).focus();await page.keyboard.press('Enter');
   await frame.locator('#zoom-level').filter({hasText:'150%'}).waitFor();
   await frame.getByRole('button',{name:'Ajustar mapa'}).click();
   await frame.locator('#zoom-level').filter({hasText:'100%'}).waitFor();
  }
  for(const label of ['Missões','Academia','Forja']){
   await frame.getByRole('button',{name:label,exact:true}).click();
   await frame.getByRole('heading',{name:label==='Missões'?'Missões e Conselho':label==='Academia'?'Academia e genealogia':'Forja Arcana',exact:true}).waitFor();
   if(label==='Missões'){const card=frame.locator('#room-items > .mage').filter({hasText:'Browser fixture mission'});await card.getByRole('button',{name:'Inspecionar missão'}).click();await frame.getByText('Missão selecionada',{exact:true}).waitFor();await frame.getByText('Exact baseline bytes',{exact:true}).waitFor();}
  }
  await page.setViewportSize({width:390,height:844});
  if(screenshotDir){mkdirSync(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,'native-portal-390.png')});}
  assert.equal(errors.length,0,errors.join('; '));assert(calls.every(n=>PORTAL_TOOL_NAMES.includes(n)||['get_foundation_preview','read_foundation_preview_artifact'].includes(n)));
  console.log('Native MCP Apps HTML + simulated host transport + real fixture Core passed; real Antigravity discovery not tested.');
 }finally{await page.close();}
}
