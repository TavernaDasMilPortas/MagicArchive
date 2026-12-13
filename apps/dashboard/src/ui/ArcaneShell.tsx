import {ProjectCollection} from './ProjectCollection';
import {GuildSetup} from './GuildSetup';
import {Study} from './Study';
import React,{useCallback,useEffect,useId,useRef,useState} from 'react';
import {mountNativeArcanePortal,type PortalPayload,type PortalUiState,type PortalSurface} from '../portal/portalApp';
import {LocalHttpTransport,McpAppTransport,type PortalTransport} from '../transport/index';
import {decodeDesk,groups,pages,pageForSurface,pageForItem,label,type Desk,type Item,type PageId,type Section} from './model';
import {ExpeditionPanel} from './ExpeditionPanel';
import {FoundationWorkbench} from './FoundationWorkbench';
import {LearningWorkbench} from './LearningWorkbench';
import {ExtrasWorkbench} from './ExtrasWorkbench';
import {MaintenanceWorkbench} from './MaintenanceWorkbench';
import {SettingsWorkbench} from './SettingsWorkbench';
import {DiagnosticsWorkbench} from './DiagnosticsWorkbench';
import {ObservatoryWorkbench} from './ObservatoryWorkbench';
import {ChronicleWorkbench} from './ChronicleWorkbench';
import {LibraryWorkbench} from './LibraryWorkbench';
import {DomainDecision} from './DomainDecision';
import {Button,Panel,Notice,Metric,Status,ItemList,Dialog} from './components';
type Theme='arcane'|'light'|'host'|'contrast';
type Location={page:PageId;missionId?:string;detail?:boolean;libraryQuery?:string};
type Props={baseUrl?:string;token?:string;projectId?:string;transport?:PortalTransport;onLegacy?:(page:string)=>void};
const interruptions:Record<string,string>={
 offline:'O serviço local está parado. Tente conectar novamente.',
 timeout:'A resposta demorou mais que o esperado.',
 unreachable:'A comunicação com a biblioteca foi interrompida.',
 projection:'A conexão está ativa, mas esta sala não carregou.',
 identity:'Não reconhecemos o serviço local. Verifique a instalação em Diagnóstico antes de continuar.',
 probe:'Não foi possível verificar a instalação local. Consulte Diagnóstico.',
 auth:'O serviço recusou o acesso. Verifique o projeto selecionado e a autorização local.'
};
const ready=(s:PortalUiState)=>['project_active_not_started','foundation_in_progress','library_ready'].includes(s);
const defaultLocation:Location={page:'home'};
const themes:Theme[]=['arcane','light','host','contrast'];
function cleanTheme(v:Record<string,string>){const map:Record<string,string>={bg:'--aa-bg',panel:'--aa-panel',ink:'--aa-text',muted:'--aa-muted',gold:'--aa-accent','--color-background-primary':'--aa-bg','--color-background-secondary':'--aa-panel','--color-text-primary':'--aa-text','--color-text-secondary':'--aa-muted','--color-border-primary':'--aa-border'};const out:Record<string,string>={};for(const [k,target] of Object.entries(map)){const value=v[k];if(typeof value==='string'&&/^(#[a-fA-F0-9]{3,8}|rgba?\([0-9., %]+\)|hsla?\([0-9., %]+\))$/.test(value)&&CSS.supports('color',value))out[target]=value}return out}
export function ArcaneShell({baseUrl,token,projectId,transport:provided,onLegacy}:Props){
 const room=useRef<HTMLDivElement>(null),engine=useRef<ReturnType<typeof mountNativeArcanePortal>|null>(null),transport=useRef<PortalTransport|null>(null),generation=useRef(0),searchEpoch=useRef(0),pickerEpoch=useRef(0),pickerLock=useRef(false),locationRef=useRef<Location>(defaultLocation),contextRef=useRef<PortalPayload|null>(null),heading=useRef<HTMLHeadingElement>(null),navHistory=useRef<Location[]>([]);
 const [ctx,setCtx]=useState<PortalPayload|null>(null),[uiState,setUiState]=useState<PortalUiState>('no_project'),[loc,setLoc]=useState<Location>(defaultLocation),[desk,setDesk]=useState<Desk|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[stamp,setStamp]=useState(0),[cursor,setCursor]=useState<string|null>(null),[cursors,setCursors]=useState<(string|null)[]>([]),[theme,setTheme]=useState<Theme>('arcane'),[hostTheme,setHostTheme]=useState<Record<string,string>>({}),[navOpen,setNavOpen]=useState(false),[searchOpen,setSearchOpen]=useState(false),[query,setQuery]=useState(''),[search,setSearch]=useState<Desk['search']>(null),[searchError,setSearchError]=useState(''),[searchBusy,setSearchBusy]=useState(false),[selected,setSelected]=useState<Item|null>(null),[filter,setFilter]=useState('all');
 const loadedCursor=useRef<string|null>(null);
 const [updatedAt,setUpdatedAt]=useState<Date|null>(null);
 const [connection,setConnection]=useState('connecting');
 const [projectPicker,setProjectPicker]=useState(false),[authorizedProjects,setAuthorizedProjects]=useState<{projectId:string;label:string}[]>([]),[projectError,setProjectError]=useState(''),[projectBusy,setProjectBusy]=useState(false),[projectTruncated,setProjectTruncated]=useState(false);
 const navId=useId(),mainId=useId(),menuButton=useRef<HTMLButtonElement>(null),sidebar=useRef<HTMLElement>(null);
 const pin=ctx?.projectId??null,active=Boolean(pin&&ready(uiState)&&ctx?.activation?.coreOnline!==false);
 const issue=ctx?.activation?.issue??(ctx?.activation?.coreOnline===false?'offline':'');
 const attempts=useRef(0);
 const [exhausted,setExhausted]=useState(false);
 useEffect(()=>{
   if(loading)return;
   if(!issue&&!error){attempts.current=0;setExhausted(false);return;}
   if(!pin||loading||['identity','probe','auth'].includes(issue))return;
   if(attempts.current>=3){setExhausted(true);return;}
   const timer=setTimeout(()=>{
     attempts.current++;
     if(issue)void engine.current?.openSurface(ctx?.surface??'open_arcane_desk',locationRef.current.missionId??null);
     else setStamp(n=>n+1);
   },[1500,3500,8000][attempts.current]);
   return ()=>clearTimeout(timer);
 },[ctx,pin,issue,error,loading]);
 const go=useCallback((next:Location,back=false)=>{
  if(!back)navHistory.current.push(locationRef.current);
  locationRef.current=next;setLoc(next);setNavOpen(false);setSelected(null);setSearchOpen(false);
  const surface=pages.find(x=>x.id===next.page)?.surface;
  if(surface&&next.page!=='library'&&(next.detail||next.page==='foundation'))void engine.current?.openSurface(surface,next.missionId??null);
  requestAnimationFrame(()=>heading.current?.focus());
 },[]);
 useEffect(()=>{
  if(!room.current)return;
  const t=provided??(baseUrl&&token&&projectId?new LocalHttpTransport({baseUrl,token,projectId}):new McpAppTransport());
  transport.current=t;
  const unsub=t.onStateChange(s=>setConnection(s));
  const h=mountNativeArcanePortal(room.current,{transport:t,projectId,initialSurface:'open_arcane_desk',onTheme:v=>setHostTheme(cleanTheme(v)),onContext:(data,state,external)=>{
    const old=contextRef.current;
    if(old?.projectId!==data?.projectId){attempts.current=0;setExhausted(false);setError('');setUpdatedAt(null)}
    if(old?.projectId!==data?.projectId||(!ready(state)&&state!=='connection_interrupted')){generation.current++;searchEpoch.current++;setDesk(null);setSelected(null);setSearch(null);setSearchOpen(false);setQuery('');setSearchError('');setFilter('all');setNavOpen(false);pickerEpoch.current++;pickerLock.current=false;setProjectPicker(false);setAuthorizedProjects([]);setProjectError('');setProjectBusy(false);setProjectTruncated(false);setTheme('arcane');setCursor(null);setCursors([]);navHistory.current=[];locationRef.current=defaultLocation;setLoc(defaultLocation);}
    contextRef.current=data;setCtx(data);setUiState(state);
    if(external&&data?.surface&&ready(state)){const page=pageForSurface(data.surface);const next={page,missionId:data.selectedMission?.id,detail:page!=='home'};locationRef.current=next;setLoc(next);}
    setStamp(n=>n+1);
  }});
  engine.current=h;
  return()=>{generation.current++;searchEpoch.current++;pickerEpoch.current++;pickerLock.current=false;unsub();h.destroy();engine.current=null;transport.current=null;contextRef.current=null;};
 },[baseUrl,token,projectId,provided]);
 useEffect(()=>{if(!active||!pin||!transport.current){setTheme('arcane');return}let live=true;const t=transport.current;void t.callTool('portal_get_operational_settings',{expectedProjectId:pin}).then(raw=>{const v=raw as {structuredContent?:{projectId?:string;settings?:{theme?:Theme}},content?:{text?:string}[],isError?:boolean};const data=v.structuredContent??JSON.parse(v.content?.[0]?.text??'null');if(live&&!v.isError&&data?.projectId===pin&&data.settings?.theme&&themes.includes(data.settings.theme))setTheme(data.settings.theme)}).catch(()=>{});return()=>{live=false}},[active,pin]);
 useEffect(()=>{
  if(!active||!pin||!transport.current){setLoading(false);setDesk(null);setError('');return;}
  const epoch=++generation.current,t=transport.current;if(loadedCursor.current!==cursor)setDesk(null);setLoading(true);setError('');
  void t.callTool('portal_get_desk',{expectedProjectId:pin,...(cursor?{cursor}:{})}).then(raw=>{if(epoch===generation.current){setDesk(decodeDesk(raw,pin));loadedCursor.current=cursor;setUpdatedAt(new Date());setLoading(false)}}).catch(e=>{if(epoch===generation.current){setError(String(e));setLoading(false)}});
  return()=>{generation.current++};
 },[active,pin,cursor,stamp]);
 useEffect(()=>{
  const handle=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&active&&(!document.querySelector('dialog[open]')||document.querySelector('dialog[open] #aa-search')) ){e.preventDefault();setSearchOpen(v=>!v)}};
  document.addEventListener('keydown',handle);return()=>document.removeEventListener('keydown',handle);
 },[active]);
 useEffect(()=>{
  const epoch=++searchEpoch.current;setSearch(null);setSearchError('');
  if(!searchOpen||!active||!pin||!query.trim()||!transport.current){setSearchBusy(false);return}
  setSearchBusy(true);
  const t=transport.current,timer=setTimeout(()=>{void t.callTool('portal_get_desk',{expectedProjectId:pin,query:query.trim(),...(cursor?{cursor}:{})}).then(raw=>{if(epoch===searchEpoch.current){setSearch(decodeDesk(raw,pin).search??null);setSearchBusy(false)}}).catch(e=>{if(epoch===searchEpoch.current){setSearchError(String(e));setSearchBusy(false)}})},300);
  return()=>{clearTimeout(timer);searchEpoch.current++};
 },[query,searchOpen,active,pin,cursor]);
 function closePicker(){pickerEpoch.current++;pickerLock.current=false;setProjectPicker(false);setAuthorizedProjects([]);setProjectError('');setProjectBusy(false);setProjectTruncated(false);}
 async function pickProject(){const t=transport.current;if(!t||t.mode!=='mcp_app'||pickerLock.current)return;pickerLock.current=true;const n=++pickerEpoch.current;setProjectPicker(true);setProjectBusy(true);setProjectError('');setAuthorizedProjects([]);setProjectTruncated(false);try{const raw=await t.callTool('portal_list_projects',{});if(n!==pickerEpoch.current||transport.current!==t)return;const v=raw as {structuredContent?:{items?:{projectId:string;label:string}[];truncated?:boolean};isError?:boolean};if(v.isError||!Array.isArray(v.structuredContent?.items))throw Error('Lista indisponível');setAuthorizedProjects(v.structuredContent.items.filter(x=>/^project-[a-f0-9]{16}$/.test(x.projectId)&&typeof x.label==='string'));setProjectTruncated(v.structuredContent.truncated===true);}catch(e){if(n===pickerEpoch.current)setProjectError(String(e));}finally{if(n===pickerEpoch.current){pickerLock.current=false;setProjectBusy(false);}}}
 useEffect(()=>{if(!navOpen)return;const node=sidebar.current;const handle=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')){e.preventDefault();setNavOpen(false);menuButton.current?.focus()}};document.addEventListener('keydown',handle);const frame=requestAnimationFrame(()=>{(node?.querySelector('button[aria-current="page"]:not(:disabled)')??node?.querySelector('button:not(:disabled)')) instanceof HTMLElement&&((node?.querySelector('button[aria-current="page"]:not(:disabled)')??node?.querySelector('button:not(:disabled)')) as HTMLElement).focus()});return()=>{document.removeEventListener('keydown',handle);cancelAnimationFrame(frame)}},[navOpen]);
 function inspect(item:Item){setSelected(item);setSearchOpen(false)}
 function openItem(item:Item){const page=pageForItem(item);if(page==='library'){go({page,libraryQuery:item.id});return;}go({page,missionId:item.missionId??undefined,detail:['mission','question','intent','foundation','tool'].includes(item.kind)})}
 const refresh=()=>{attempts.current=0;setExhausted(false);if(issue){void engine.current?.openSurface(ctx?.surface??'open_arcane_desk',loc.missionId??null);return}if(active){setStamp(n=>n+1);if(loc.page!=='library'&&(loc.detail||loc.page==='foundation')){const surface=pages.find(p=>p.id===loc.page)?.surface;if(surface)void engine.current?.openSurface(surface,loc.missionId??null)}}else if(engine.current){void engine.current.openSurface('open_arcane_desk')}};
 const current=pages.find(x=>x.id===loc.page)??pages[0];
 const learningPage=['academy','evolution','tools'].includes(loc.page);
 const detail=loc.page!=='library'&&!learningPage&&loc.page!=='foundation'&&Boolean(loc.detail&&current.surface);
 const pageItems:Partial<Record<PageId,Section>>={missions:desk?.missions,guild:desk?.guild,council:desk?.council,academy:desk?.learning,evolution:desk?.learning,tools:desk?.tools,guardians:desk?.guardians};
 const mission=desk?.missions.items.find(m=>m.id===desk.focus?.missionId&&!['archived','cancelled'].includes(m.state??''));
 const filtered=desk?.attention?{...desk.attention,items:desk.attention.items.filter(x=>filter==='all'||x.kind===filter)}:undefined;
 return <div className="arcane-shell" data-aa-theme={theme} data-page={loc.page} data-presentation={ctx?.presentation==='inline'?'inline':'full'} data-room={!issue&&(detail||!active)?'visible':'summary'} style={theme==='host'?hostTheme:undefined}>
  <a className="aa-skip" href={'#'+mainId} onClick={e=>{e.preventDefault();heading.current?.focus()}}>Ir ao conteúdo</a>
  <aside ref={sidebar} id={navId} className={'aa-sidebar '+(navOpen?'open':'')} aria-label="Navegação principal">
   <div className="aa-brand"><span className="aa-logo" aria-hidden="true">✧</span><div><strong>MagicArchive</strong><small>Biblioteca Arcana</small></div></div>
   <div className="aa-project"><span aria-hidden="true">✦</span><div><strong>{ctx?.activation?.rootPath?.split(/[\\/]/).filter(Boolean).at(-1)??(pin?'Projeto selecionado':'Sem projeto vinculado')}</strong>{pin&&<details><summary>Identificação</summary><small>{pin}</small></details>}<small>{issue?'Atualização interrompida':active?'Projeto autorizado':'Escolha um projeto'}</small>{!token&&<Button onClick={()=>void pickProject()} disabled={projectBusy}>Selecionar projeto</Button>}</div></div>
   {groups.map(g=><nav aria-label={g.title} key={g.title}><p className="aa-nav-label">{g.title}</p>{g.pages.map(p=><button key={p.id} data-page-target={p.id} type="button" aria-current={p.id===loc.page?'page':undefined} disabled={!active&&p.id!=='home'&&p.id!=='settings'&&p.id!=='diagnostics'} onClick={()=>go({page:p.id})}><span aria-hidden="true">{p.symbol}</span><span>{p.label}</span>{p.id==='inbox'&&desk&&<small>{desk.attention.items.length}{desk.attention.truncated?'+':''}</small>}</button>)}</nav>)}
   <p className="aa-foot">{(provided?.mode??(token?'local_http':'mcp_app'))==='mcp_app'?'Antigravity':'Acesso local'}</p>
  </aside>
  <main id={mainId} className="aa-main" aria-label="Mesa do Arquimago">
   <header className="aa-top"><div className="aa-actions"><button type="button" ref={menuButton} className="aa-menu" aria-label={navOpen?'Fechar navegação':'Abrir navegação'} aria-controls={navId} aria-expanded={navOpen} onClick={()=>setNavOpen(v=>!v)}>☰</button><button type="button" disabled={!navHistory.current.length} aria-label="Voltar" onClick={()=>{const prev=navHistory.current.pop();if(prev)go(prev,true)}}>←</button><span className="aa-crumb">MagicArchive / <strong>{current.label}</strong></span></div><div className="aa-actions"><Button onClick={()=>setSearchOpen(true)} disabled={!active}>Buscar <kbd>Ctrl K</kbd></Button><Button onClick={refresh}>Atualizar</Button>{ctx?.presentation==='inline'&&<Button onClick={()=>go({page:'missions',missionId:loc.missionId,detail:true})}>Abrir missão completa</Button>}<span className="aa-connection" role="status">{error?'Resumo desatualizado':connection==='ready'&&active?'Conectado':connection==='busy'?'Consultando…':active?'Conexão degradada':'Sem confirmação de conexão'}</span></div></header>
   <div className="aa-content" role="region" aria-label={current.label} aria-busy={loading}>
    <div className="aa-page-head"><p className="aa-eyebrow">{groups.find(g=>g.pages.some(p=>p.id===loc.page))?.title}</p><h1 ref={heading} tabIndex={-1}>{current.label}</h1><p className="aa-muted">{ctx?.activation?.rootPath?.split(/[\\/]/).filter(Boolean).at(-1)??(pin?'Projeto selecionado':'Selecione um projeto')}</p></div>
    {issue&&<Notice kind="warn"><strong>{interruptions[issue]??'Atualização interrompida.'}</strong>
     <p>{['identity','auth','probe'].includes(issue)?'As ações estão pausadas por segurança.':exhausted?'As tentativas automáticas terminaram.':'Vamos tentar novamente em instantes.'}</p>
     <Button onClick={refresh}>Tentar novamente</Button> <Button onClick={()=>go({page:'diagnostics'})}>Diagnóstico</Button></Notice>}
    {!active&&!issue&&<Notice>Escolha um projeto para abrir sua biblioteca.</Notice>}
    {active&&!!ctx?.missingSources?.length&&<Notice kind="warn">Alguns dados desta sala não carregaram. Os demais continuam disponíveis. <Button onClick={()=>void engine.current?.openSurface(ctx.surface??'open_arcane_desk',loc.missionId??null)}>Atualizar sala</Button></Notice>}
    {active&&loading&&<Notice>Consultando dados reais do Core…</Notice>}
    {error&&!issue&&<Notice kind="error">Não foi possível atualizar o resumo. {desk&&updatedAt&&<p>Dados desatualizados. Última leitura às {updatedAt.toLocaleTimeString('pt-BR')}. Atualize antes de decidir.</p>}<details><summary>Detalhes técnicos</summary>{error}</details> <Button onClick={refresh}>Tentar novamente</Button></Notice>}
    {active&&desk&&!detail&&loc.page==='home'&&<>
     <div className="aa-study-grid"><Panel className="aa-hero aa-next"><Study open={page=>go({page})}/><p className="aa-eyebrow">Próximo passo</p><h2>{mission?.title??(desk.memory?.recognized?'Acervo do projeto reconhecido':desk.foundation.stage==='not_started'?'Iniciar a Fundação':'Sua biblioteca, pronta para consulta')}</h2><p className="aa-muted">{(mission&&desk.focus?.nextAction)??(desk.memory?.recognized?'A guilda já está disponível. Confira os especialistas ou abra uma missão.':desk.foundation.stage==='not_started'?'Abra a Fundação para preparar a proposta com o Arquimago.':'Consulte as pendências e os registros atuais.')}</p>{desk.focus?.baselineChanged&&<Notice kind="warn">Confira os arquivos do projeto antes de continuar. A versão atual ainda não foi confirmada.</Notice>}<div className="aa-actions"><Button primary onClick={()=>go(mission?{page:'missions',missionId:mission.id,detail:true}:(desk.memory?.recognized||desk.foundation.stage==='completed')?{page:'missions'}:{page:'foundation'})}>{mission?'Abrir missão':(desk.memory?.recognized||desk.foundation.stage==='completed')?'Criar missão':'Abrir Fundação'}</Button>{mission&&<Button onClick={()=>go({page:'missions',missionId:mission.id})}>Grande Expedição</Button>}<Button onClick={()=>go({page:'inbox'})}>Minha atenção</Button></div></Panel><Panel title="Minha atenção">{desk.attention.partial&&<Notice kind="warn">Uma ou mais fontes não responderam.</Notice>}<ItemList section={{...desk.attention,available:true,items:desk.attention.items.slice(0,3)}} empty="Tudo em dia por aqui." onInspect={inspect}/><Button onClick={()=>go({page:'inbox'})}>Ver central de atenção</Button></Panel>
     <Panel title="Equipe da missão"><ItemList section={{...desk.guild,items:desk.guild.items.filter(i=>!!mission&&i.missionId===mission.id).slice(0,4)}} onInspect={inspect} empty="Nenhuma atividade registrada para esta missão."/><Button onClick={()=>go({page:'guild'})}>Ver Guilda</Button></Panel><Panel title="Conselho"><ItemList section={{...desk.council,items:desk.council.items.filter(i=>!['resolved','closed','archived'].includes(i.state??'')).slice(0,3)}} onInspect={inspect} empty="Nenhuma questão aberta nesta consulta."/><Button onClick={()=>go({page:'council'})}>Abrir Conselho</Button></Panel></div>
     <details><summary>Resumo do projeto</summary><div className="aa-grid aa-four"><Metric name="Missões na página" value={desk.missions.available?desk.missions.items.length:null} detail={desk.missions.truncated?'Há outras páginas':undefined}/><Metric name="Tarefas aceitas" value={desk.focus?.available?desk.focus.acceptedTaskIds.length:null} detail={desk.focus?.taskCount!=null?'Tarefas no plano: '+desk.focus.taskCount:'Missão focal'}/><Metric name="Bloqueios da missão" value={desk.focus?.available?new Set([...desk.focus.blockedTaskIds,...desk.focus.authorityBlockedTaskIds]).size:null}/><Metric name="Definições da Guilda" value={desk.guild.available?desk.guild.items.length:null} detail="Não representa agentes executando"/></div>
     <div className="aa-grid aa-two"><Panel title="Fundação e Unity"><p>Fundação: {desk.foundation.available?label(desk.foundation.stage):'Indisponível'}</p><p>Unity: {desk.unity.available?label(desk.unity.status):'Indisponível'}</p><p className="aa-muted">{desk.unity.detail}</p><Button onClick={()=>go({page:'foundation'})}>Inspecionar Fundação</Button></Panel><Panel title="Atalhos de operação"><div className="aa-actions">{['missions','guild','academy','tools','library'].map(id=><Button key={id} onClick={()=>go({page:id as PageId})}>{pages.find(p=>p.id===id)?.label}</Button>)}</div></Panel></div>
     <p className="aa-muted">Dados consultados em {new Date(desk.generatedAt).toLocaleString('pt-BR')}</p>
    </details></>}
    {active&&desk&&loc.page==='inbox'&&<Panel title="Decisões e pendências"><div className="aa-spread"><p className="aa-muted">Ordenação por bloqueio e prioridade. A página atual não representa todo o acervo.</p><label>Filtrar <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todas</option>{['intent','question','council','mission','learning','foundation','entity'].map(k=><option key={k} value={k}>{k}</option>)}</select></label></div>{desk.attention.partial&&<Notice kind="warn">Visão parcial: fontes indisponíveis.</Notice>}<ItemList section={{...filtered!,available:true}} onInspect={inspect}/></Panel>}
    {active&&pin&&transport.current&&desk&&(loc.page==='guild'||loc.page==='foundation'&&desk.foundation.stage==='completed')&&<GuildSetup key={pin} items={desk.guild.items} projectId={pin} transport={transport.current} refresh={refresh}/>}
    {active&&desk&&!detail&&!learningPage&&pageItems[loc.page]&&<Panel title={current.label}>{pageItems[loc.page]?.partial&&<Notice kind="warn">Visão parcial: uma fonte de registros não respondeu.</Notice>}<ItemList section={pageItems[loc.page]} onInspect={inspect}/>{current.surface&&<Button onClick={()=>go({...loc,detail:true})}>Abrir inspeção detalhada</Button>}{loc.page==='tools'&&<p className="aa-muted">Unity: {desk.unity.available?label(desk.unity.status):'Indisponível'}. Execução não autorizada por esta consulta.</p>}</Panel>}
    {active&&desk&&loc.page==='tools'&&<Notice>Unity: {desk.unity.available?label(desk.unity.status):'Indisponível'}. Consultar a Forja não autoriza execução no Editor.</Notice>}
    {active&&pin&&transport.current&&loc.page==='guardians'&&<ExtrasWorkbench key={pin+':guardians'} projectId={pin} transport={transport.current} initial="checkers" refreshToken={stamp}/>}
    {active&&pin&&transport.current&&loc.page==='guild'&&<ExtrasWorkbench key={pin+':guild'} projectId={pin} transport={transport.current} initial="genealogy" refreshToken={stamp}/>}
    {active&&pin&&transport.current&&loc.page==='extras'&&<ExtrasWorkbench key={pin} projectId={pin} transport={transport.current} refreshToken={stamp}/>}
    {active&&pin&&transport.current&&loc.page==='chronicle'&&<ChronicleWorkbench key={pin} projectId={pin} transport={transport.current}/>}

    {desk?.memory&&['library','guild','academy'].includes(loc.page)&&<ProjectCollection memory={desk.memory} page={loc.page}/>}
    {pin&&transport.current&&loc.page==='library'&&<MaintenanceWorkbench key={pin+':transfer'} projectId={pin} transport={transport.current} section="transfer"/>}
    {active&&pin&&transport.current&&loc.page==='library'&&<LibraryWorkbench key={pin} projectId={pin} transport={transport.current} refreshToken={stamp} initialQuery={loc.libraryQuery??''}/>}
    {active&&pin&&transport.current&&learningPage&&<LearningWorkbench missions={desk?.missions.items} key={pin+':'+loc.page} projectId={pin} transport={transport.current} section={loc.page==='tools'?'forge':'academy'} initialTab={loc.page==='evolution'?'curation':undefined} onChanged={()=>setStamp(n=>n+1)}/>}
    {active&&pin&&transport.current&&loc.page==='foundation'&&<FoundationWorkbench key={pin} projectId={pin} transport={transport.current}/>}
    {active&&pin&&transport.current&&loc.page==='missions'&&!detail&&<ExpeditionPanel mages={desk?.guild.items} key={pin+':'+(loc.missionId??'new')} projectId={pin} missionId={loc.missionId} transport={transport.current} onChanged={()=>setStamp(n=>n+1)} onSelect={id=>go({page:'missions',missionId:id})}/>}
    {active&&desk&&(cursors.length>0||desk.missions.nextCursor)&&(loc.page==='home'||loc.page==='inbox'||loc.page==='missions')&&<div className="aa-actions"><Button disabled={!cursors.length} onClick={()=>{const prev=cursors.at(-1)??null;setCursors(x=>x.slice(0,-1));setCursor(prev)}}>Página anterior</Button><Button disabled={!desk.missions.nextCursor||loading} onClick={()=>{setCursors(x=>[...x,cursor]);setCursor(desk.missions.nextCursor??null)}}>Próxima página de missões</Button></div>}
    {pin&&transport.current&&(loc.page==='settings'||loc.page==='diagnostics')&&<MaintenanceWorkbench key={pin+':'+loc.page} projectId={pin} transport={transport.current}/>}
    {active&&pin&&transport.current&&loc.page==='settings'&&<SettingsWorkbench key={pin} projectId={pin} transport={transport.current} onTheme={setTheme} onChanged={()=>setStamp(n=>n+1)}/>}
    {!active&&loc.page==='settings'&&<Panel title="Aparência local"><label>Tema <select aria-label="Tema" value={theme} onChange={e=>setTheme(e.target.value as Theme)}>{themes.map(t=><option key={t} value={t}>{{arcane:'Arcano escuro',light:'Claro',host:'Host (quando fornecido)',contrast:'Alto contraste'}[t]}</option>)}</select></label><p className="aa-muted">O tema do host é usado somente quando fornece cores válidas; alto contraste e redução de movimento do sistema são respeitados. Vincule um projeto para carregar e salvar preferências operacionais.</p></Panel>}
    {loc.page==='diagnostics'&&<Panel title="Diagnóstico"><p>Transporte: {provided?.mode??(token?'HTTP local':'MCP Apps')}</p><p>Estado: {uiState} · {connection}</p><p>Core: {ctx?.activation?.coreOnline===false?'Offline':active?'Consulta autorizada':'Não verificado'}</p><p className="aa-muted">Nenhuma credencial é exibida. Se o Core não estiver consultável, use o Setup local; não inicie outra instância.</p><Button onClick={refresh}>Consultar conexão</Button></Panel>}
    {pin&&transport.current&&loc.page==='diagnostics'&&<DiagnosticsWorkbench key={pin} projectId={pin} transport={transport.current} active={active} onNavigate={(page,missionId)=>go({page,missionId,detail:!!missionId})} onChanged={()=>setStamp(n=>n+1)}/>}
    {active&&pin&&transport.current&&loc.page==='observatory'&&<ObservatoryWorkbench missions={desk?.missions.items} key={pin} projectId={pin} transport={transport.current}/>}

    {onLegacy&&loc.page==='diagnostics'&&<Button onClick={()=>onLegacy(loc.page)}>Abrir painel legado (contingência)</Button>}
    <div className="aa-room-host" hidden={!!issue||active&&!detail} ref={room}/>
   </div>
  </main>
  {projectPicker&&<Dialog title="Projetos autorizados" onClose={closePicker}>{projectBusy&&<Notice>Verificando autorizações locais…</Notice>}{projectError&&<Notice kind="error">{projectError}</Notice>}{authorizedProjects.map(x=><Panel key={x.projectId}><strong>{x.label}</strong><small>{x.projectId}</small><Button disabled={projectBusy} onClick={()=>{closePicker();void engine.current?.selectAuthorizedProject(x.projectId).catch(e=>setError(String(e)))}}>Vincular este projeto</Button></Panel>)}{projectTruncated&&<Notice kind="warn">Lista limitada. Use a pasta absoluta para outros projetos.</Notice>}<Button onClick={()=>{closePicker();engine.current?.resetWorkspace()}}>Informar pasta do projeto</Button></Dialog>}
  {searchOpen&&<Dialog title="Buscar no projeto" onClose={()=>setSearchOpen(false)}><label htmlFor="aa-search">Missões, entidades, decisões e conhecimento</label><input autoFocus id="aa-search" maxLength={160} value={query} onChange={e=>setQuery(e.target.value)}/>{searchBusy&&<p role="status">Buscando no Core…</p>}{searchError&&<Notice kind="error">{searchError}</Notice>}{search&&<><ItemList section={{available:true,items:search.items,truncated:search.truncated}} onInspect={inspect}/>{!search.knowledgeAvailable&&<Notice kind="warn">Índice de conhecimento indisponível.</Notice>}</>}</Dialog>}
  {selected&&<Dialog title={selected.title} onClose={()=>setSelected(null)}><p><Status value={selected.state}/></p><p>{selected.detail}</p><details><summary>Informações técnicas</summary><dl><dt>Registro</dt><dd>{selected.id}</dd>{selected.facts?.map((f,i)=><React.Fragment key={i}><dt>{f.label}</dt><dd>{f.value}</dd></React.Fragment>)}{selected.missionId&&<><dt>Missão</dt><dd>{selected.missionId}</dd></>}{selected.taskId&&<><dt>Tarefa</dt><dd>{selected.taskId}</dd></>}</dl></details>{pin&&transport.current&&(selected.decisionAction||selected.domainIntent)&&<DomainDecision key={pin+':'+selected.id+':'+(selected.decisionAction?.targetRevision??'intent')} item={selected} projectId={pin} transport={transport.current} onChanged={()=>setStamp(n=>n+1)}/>}{pin&&transport.current&&selected.reviewAction&&<DomainDecision key={pin+':review:'+selected.id+':'+selected.reviewAction.targetRevision} item={{...selected,decisionAction:selected.reviewAction}} projectId={pin} transport={transport.current} onChanged={()=>{setSelected(null);setStamp(n=>n+1)}}/>}{selected.kind==='mission'&&<Button primary onClick={()=>go({page:'missions',missionId:selected.missionId??selected.id})}>Abrir Grande Expedição</Button>}<Button onClick={()=>openItem(selected)}>Abrir ambiente</Button>{selected.kind==='intent'&&!selected.domainIntent&&<p className="aa-muted">A confirmação só pode ser solicitada na tarefa e decidida pela janela local confiável.</p>}</Dialog>}
 </div>
}
