import {portalSnapshotAsync} from '../../../../packages/mcp-server/portal-projection.mjs';
export type PortalSessionState =
  | 'booting'
  | 'connecting'
  | 'awaiting_consent'
  | 'ready'
  | 'busy'
  | 'degraded'
  | 'error';

export interface HostThemeVariables {
  bg?: string;
  panel?: string;
  ink?: string;
  muted?: string;
  gold?: string;
  fontFamily?: string;
}

export interface PortalTransport {
  readonly mode: 'mcp_app' | 'local_http';
  readonly state: PortalSessionState;
  getInFlightCount(): number;
  initialize(): Promise<{ hostInfo?: unknown; variables?: HostThemeVariables }>;
  callTool<T = unknown>(name: string, args?: Record<string, unknown>): Promise<T>;
  openLink(url: string): Promise<void>;
  onNotification(handler: (method: string, params: unknown) => void): () => void;
  onStateChange(handler: (state: PortalSessionState, detail?: string) => void): () => void;
  dispose(): void;
}

const MAX_IN_FLIGHT = 4;

/**
 * SEP-1865 MCP App postMessage JSON-RPC transport with strict <=4 concurrent call throttling,
 * request timeout, stale-epoch safety and host theme variable propagation.
 */
export class McpAppTransport implements PortalTransport {
  readonly mode = 'mcp_app' as const;
  private _state: PortalSessionState = 'booting';
  private nextId = 0;
  private inFlight = 0;
  private readonly maxConcurrent: number;
  private readonly timeoutMs: number;
  private readonly pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private readonly waitQueue: Array<() => void> = [];
  private disposed=false;
  private readonly notifHandlers = new Set<(method: string, params: unknown) => void>();
  private readonly stateHandlers = new Set<(state: PortalSessionState, detail?: string) => void>();
  private readonly targetWindow: Window;
  private readonly messageListener: (e: MessageEvent) => void;

  constructor(options: { targetWindow?: Window; maxConcurrent?: number; timeoutMs?: number } = {}) {
    this.targetWindow = options.targetWindow ?? window;
    this.maxConcurrent = Math.min(MAX_IN_FLIGHT, Math.max(1, options.maxConcurrent ?? MAX_IN_FLIGHT));
    this.timeoutMs = options.timeoutMs ?? 20000;
    this.messageListener = (e: MessageEvent) => this.handleMessage(e);
    this.targetWindow.addEventListener('message', this.messageListener);
  }

  get state(): PortalSessionState {
    return this._state;
  }

  getInFlightCount(): number {
    return this.inFlight;
  }

  private setState(next: PortalSessionState, detail?: string) {
    this._state = next;
    for (const h of this.stateHandlers) h(next, detail);
  }

  onStateChange(handler: (state: PortalSessionState, detail?: string) => void): () => void {
    this.stateHandlers.add(handler);
    return () => this.stateHandlers.delete(handler);
  }

  onNotification(handler: (method: string, params: unknown) => void): () => void {
    this.notifHandlers.add(handler);
    return () => this.notifHandlers.delete(handler);
  }

  private sendRaw(payload: Record<string, unknown>) {
    const parentWin = this.targetWindow.parent;
    if (parentWin && parentWin !== this.targetWindow) {
      parentWin.postMessage({ jsonrpc: '2.0', ...payload }, '*');
    } else {
      this.targetWindow.postMessage({ jsonrpc: '2.0', ...payload }, '*');
    }
  }

  private handleMessage(e: MessageEvent) {
    const parentWin = this.targetWindow.parent;
    if (this.disposed||!parentWin||parentWin===this.targetWindow||e.source!==parentWin)return;
    const msg = e.data;
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') return;
    if (msg.id !== undefined && this.pending.has(msg.id) && !msg.method) {
      const entry = this.pending.get(msg.id)!;
      this.pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.error) {
        entry.reject(new Error(msg.error?.message || 'Host recusou a solicitação MCP'));
      } else {
        entry.resolve(msg.result);
      }
      return;
    }
    if (typeof msg.method === 'string') {
      if (msg.method === 'ping' && msg.id !== undefined) {
        this.sendRaw({ id: msg.id, result: {} });
        return;
      }
      for (const h of this.notifHandlers) h(msg.method, msg.params);
    }
  }

  private sendRequest<T>(method: string, params?: Record<string, unknown>, timeoutMs=this.timeoutMs): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if(this.disposed)return reject(new Error('Transport encerrado'));
      const id = ++this.nextId;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Tempo esgotado aguardando ${method}`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: v => resolve(v as T),
        reject,
        timer
      });
      this.sendRaw({ id, method, params });
    });
  }

  private acquireSlot(): Promise<void> {
    if (this.inFlight < this.maxConcurrent) {
      this.inFlight += 1;
      return Promise.resolve();
    }
    return new Promise<void>(resolve => {
      this.waitQueue.push(() => {
        this.inFlight += 1;
        resolve();
      });
    });
  }

  private releaseSlot() {
    this.inFlight = Math.max(0, this.inFlight - 1);
    const next = this.waitQueue.shift();
    if (next) next();
  }

  private connecting?:Promise<{hostInfo?:unknown;variables?:HostThemeVariables}>;
  initialize(){
    return this.connecting??=this.handshake().finally(()=>{this.connecting=undefined});
  }

  private async handshake(): Promise<{ hostInfo?: unknown; variables?: HostThemeVariables }> {
    this.setState('connecting', 'Conectando ao host MCP Apps...');
    try {
      const result = await this.sendRequest<{ hostInfo?: unknown; styles?: { variables?: HostThemeVariables };hostContext?:{styles?:{variables?:HostThemeVariables}} }>('ui/initialize', {
        protocolVersion: '2026-01-26',
        appInfo: { name: 'MagicArchive', version: '0.9.0' },
        appCapabilities: {}
      });
      this.sendRaw({ method: 'ui/notifications/initialized' });
      this.setState('ready', 'Conectado via MCP Apps');
      return { hostInfo: result?.hostInfo, variables: result?.hostContext?.styles?.variables??result?.styles?.variables };
    } catch (err) {
      this.setState('degraded', err instanceof Error ? err.message : 'Host MCP Apps indisponível');
      throw err;
    }
  }

  async callTool<T = unknown>(name: string, args: Record<string, unknown> = {}): Promise<T> {
    await this.acquireSlot();
    if(this.disposed){this.releaseSlot();throw Error('Transport encerrado');}
    try {
      if(this._state==='degraded'||this.connecting)await this.initialize();
      if(this.disposed)throw Error('Transport encerrado');
      if(this.state==='ready')this.setState('busy',name);
      const res = await this.sendRequest<T>('tools/call', { name, arguments: args },name==='portal_extras_action'&&args.action==='checkerRun'?Math.max(this.timeoutMs,200000):name==='portal_diagnostic_action'&&args.action!=='report'?Math.max(this.timeoutMs,65000):this.timeoutMs);
      if (this._state === 'busy') this.setState('ready');
      return res;
    } catch (err) {
      if (this._state === 'busy') this.setState('degraded', err instanceof Error ? err.message : 'Falha na chamada');
      throw err;
    } finally {
      this.releaseSlot();
    }
  }

  async openLink(url: string): Promise<void> {
    const target=new URL(url);
    if(target.protocol!=='http:'||target.hostname!=='127.0.0.1'||!target.port||target.username||target.password||target.pathname!=='/'||target.search||target.hash) {
      throw new Error('Somente fallback loopback 127.0.0.1 é permitido');
    }
    await this.sendRequest('ui/open-link', { url });
  }

  dispose() {
    this.disposed=true;
    this.targetWindow.removeEventListener('message', this.messageListener);
    for (const [, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(new Error('Transport encerrado'));
    }
    this.pending.clear();
    for(const wake of this.waitQueue.splice(0))wake();
    this.notifHandlers.clear();this.stateHandlers.clear();
  }
}

/**
 * Local loopback HTTP fallback transport for browser admin/recovery mode without duplicating UI.
 */
export class LocalHttpTransport implements PortalTransport {
  readonly mode = 'local_http' as const;
  private _state: PortalSessionState = 'ready';
  private inFlight = 0;
  private disposed=false;
  private readonly abort=new AbortController();
  private setState(s:PortalSessionState){if(this.disposed)return;this._state=s;for(const h of this.stateHandlers)h(s);}
  private fetch(url:string,init:RequestInit={}){if(this.disposed)throw Error('Transport encerrado');return fetch(url,{...init,redirect:'error',signal:init.signal?AbortSignal.any([init.signal,this.abort.signal]):this.abort.signal});}
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly projectId: string;
  private readonly stateHandlers = new Set<(state: PortalSessionState, detail?: string) => void>();

  constructor(opts: { baseUrl: string; token: string; projectId: string }) {
    const url=new URL(opts.baseUrl);
    if(url.protocol!=='http:'||!['127.0.0.1','localhost'].includes(url.hostname)||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('HTTP fallback must be local loopback');
    this.baseUrl = opts.baseUrl.replace(/\/$/, '');
    this.token = opts.token;
    this.projectId = opts.projectId;
  }

  get state(): PortalSessionState {
    return this._state;
  }

  getInFlightCount(): number {
    return this.inFlight;
  }

  onStateChange(handler: (state: PortalSessionState, detail?: string) => void): () => void {
    this.stateHandlers.add(handler);
    return () => this.stateHandlers.delete(handler);
  }

  onNotification(): () => void {
    return () => {};
  }

  async initialize() {
    if(this.disposed)throw Error('Transport encerrado');this.setState('ready');
    return { hostInfo: { mode: 'local_http' } };
  }

  async callTool<T = unknown>(name: string, args: Record<string, unknown> = {}): Promise<T> {
    if(this.disposed)throw Error('Transport encerrado');this.inFlight += 1;this.setState('busy');
    let failed=false;
    try {
      if(args.expectedProjectId!==undefined&&args.expectedProjectId!==this.projectId)throw Error('PORTAL_PROJECT_MISMATCH');
      const q = `?project=${encodeURIComponent(this.projectId)}`;
      const headers = { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' };
      // Same read/request contract as MCP; local browser never decides an
      // intent or supplies a command/path/token to the trusted desktop launcher.
      const wrapped=(v:unknown,ok=true)=>({isError:!ok,structuredContent:v,content:[{type:'text',text:JSON.stringify(v)}]} as T);
      const localRequest=async(path:string,body?:Record<string,unknown>,key?:string,timeout=30000)=>{
        const res=await this.fetch(this.baseUrl+path,{headers:{...headers,...(key?{'Idempotency-Key':key}:{})},method:body===undefined?'GET':'POST',...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',signal:AbortSignal.timeout(timeout)});
        const v=await res.json();if(!res.ok)throw Error(v.error?.message??String(v.error??v.code??res.status));return v;
      };
      const launch=async(input:Record<string,unknown>)=>localRequest('/api/v1/portal/local-window'+q,input);
      if(name==='portal_list_projects')return wrapped({items:[{projectId:this.projectId,label:this.projectId}],truncated:false});
      if(name==='portal_open_maintenance'){
        if(args.expectedProjectId!==this.projectId||!['maintenance','transfer','advanced'].includes(String(args.section??'maintenance')))throw Error('INVALID_LOCAL_WINDOW');
        return wrapped(await launch({section:args.section??'maintenance'}));
      }
      if(name==='portal_open_human_intent'){
        if(args.expectedProjectId!==this.projectId||typeof args.intentId!=='string')throw Error('INVALID_INTENT_BINDING');
        const v=await localRequest('/api/v1/human-intents'+q+'&intentId='+encodeURIComponent(args.intentId));
        if(v.projectId!==this.projectId||v.intentId!==args.intentId)throw Error('PORTAL_PROJECT_MISMATCH');
        const dialog=v.state==='pending'?await launch({section:'intent',intentId:args.intentId}):{launched:false,reason:'status_only'};
        return wrapped({...v,dialog,confirmationSurface:'trusted_local_gui',humanAuthorityVerified:false});
      }
      if(name==='portal_request_local_consent'){
        if(args.expectedProjectId!==this.projectId||!['activate_project','approve_foundation','materialize_foundation','open_repair','revoke_project'].includes(String(args.action)))throw Error('INVALID_CONSENT_BINDING');
        if(args.workspaceRoot!==undefined){const activation=await localRequest('/api/activation/status'+q);if(!activation.rootPath||activation.rootPath!==args.workspaceRoot)throw Error('PORTAL_PROJECT_MISMATCH');}
        const gui=await launch({section:'consent',action:args.action,...(args.proposalHash?{proposalHash:args.proposalHash}:{})});
        return wrapped({accepted:false,consentRequired:true,status:'awaiting_local_consent',action:args.action,projectId:this.projectId,proposalHash:args.proposalHash??null,launchedConsentUi:gui.launched,setupUiAvailable:gui.reason!=='setup_unavailable',instruction:gui.launched?'Janela local solicitada; conclua a confirmação nela.':'Abra o Setup local para confirmação.'});
      }
      if(name==='portal_read_extras'){
        if(args.expectedProjectId!==this.projectId||!['codex','research','operations','checkers','genealogy','incidents'].includes(String(args.section)))throw Error('INVALID_EXTRAS_SCOPE');
        return wrapped(await localRequest('/api/v1/portal/extras'+q+'&section='+encodeURIComponent(String(args.section))+(args.cursor?'&cursor='+encodeURIComponent(String(args.cursor)):'')));
      }
      if(name==='portal_extras_action'){
        if(args.expectedProjectId!==this.projectId||!args.payload||typeof args.payload!=='object'||Array.isArray(args.payload))throw Error('INVALID_EXTRAS_ACTION');
        return wrapped(await localRequest('/api/v1/portal/extras-action'+q,{action:args.action,payload:args.payload},undefined,190000));
      }
      if(name==='portal_get_entity_detail'){
        if(args.expectedProjectId!==this.projectId||typeof args.entityId!=='string')throw Error('INVALID_ENTITY_BINDING');
        return wrapped(await localRequest('/api/foundation/entity'+q+'&entityId='+encodeURIComponent(args.entityId)+(args.entityKind?'&entityKind='+encodeURIComponent(String(args.entityKind)):'')));
      }
      if(name==='portal_get_job_status'){
        if(args.expectedProjectId!==this.projectId||typeof args.jobId!=='string')throw Error('INVALID_JOB_BINDING');
        return wrapped(await localRequest('/api/foundation/jobs'+q+'&jobId='+encodeURIComponent(args.jobId)+'&includeResult='+(args.includeResult===true)));
      }
      if(name==='portal_get_room_data'&&!(args.room==='foundation'&&args.section)){
        if(args.expectedProjectId!==this.projectId)throw Error('PORTAL_PROJECT_MISMATCH');
        const surfaces:Record<string,string>={library:'open_arcane_library',foundation:'open_arcane_foundation',missions:'open_arcane_missions',academy:'open_arcane_academy',forge:'open_arcane_forge'};
        if(!Object.hasOwn(surfaces,String(args.room)))throw Error('INVALID_ROOM');
        return this.callTool<T>(surfaces[String(args.room)],{expectedProjectId:this.projectId,...(args.room==='missions'&&args.missionId?{missionId:args.missionId}:{})});
      }
      if(name==='portal_check_activation'){
        if(args.expectedProjectId!==undefined&&args.expectedProjectId!==this.projectId)throw Error('PORTAL_PROJECT_MISMATCH');
        const activation=await localRequest('/api/activation/status'+q);
        if(activation.projectId!==this.projectId||(args.workspaceRoot!==undefined&&activation.rootPath!==args.workspaceRoot))throw Error('PORTAL_PROJECT_MISMATCH');
        if(activation.status!=='consented_active')return wrapped({projectId:this.projectId,surface:'open_arcane_desk',activation,stage:'not_started'});
        const snapshot=await this.callTool<{structuredContent?:Record<string,unknown>;isError?:boolean}>('open_arcane_desk',{expectedProjectId:this.projectId});
        if(snapshot.isError||!snapshot.structuredContent)throw Error('PORTAL_PROJECTION_UNAVAILABLE');
        return wrapped({...snapshot.structuredContent,activation});
      }
      if(name==='portal_get_summary'){
        if(args.expectedProjectId!==this.projectId)throw Error('PORTAL_PROJECT_MISMATCH');
        const [summary,catalog]=await Promise.all([localRequest('/api/foundation/status'+q+'&view=compact'),localRequest('/api/catalog'+q)]);
        return wrapped({...summary,catalogCount:Array.isArray(catalog.agents)?catalog.agents.length:0,localDashboard:{url:this.baseUrl+'/',authentication:'local_contingency'}});
      }
      if(['portal_get_current_task_intent','portal_get_human_intent','portal_request_task_authority','portal_request_domain_decision'].includes(name)){
        if(args.expectedProjectId!==this.projectId)throw new Error('PORTAL_PROJECT_MISMATCH');
        const post=name==='portal_request_task_authority'||name==='portal_request_domain_decision';
        const {expectedProjectId,deferWindow,...domainArgs}=args;
        const query=post?'':name==='portal_get_current_task_intent'?'&missionId='+encodeURIComponent(String(args.missionId??''))+'&taskId='+encodeURIComponent(String(args.taskId??'')):'&intentId='+encodeURIComponent(String(args.intentId??''));
        const res=await this.fetch(this.baseUrl+'/api/v1/human-intents'+q+query,{headers,method:post?'POST':'GET',...(post?{body:JSON.stringify(name==='portal_request_domain_decision'?domainArgs:{operationKind:'task.authorize',missionId:args.missionId,taskId:args.taskId,reason:args.reason,idempotencyKey:args.idempotencyKey})}:{}),signal:AbortSignal.timeout(15000),redirect:'error'});
        const v=await res.json();
        if(!res.ok)return {isError:true,structuredContent:{error:{code:v.error?.code??v.code??'HTTP_ERROR',message:v.error?.message??String(v.error??res.status),retryable:v.error?.retryable===true,correlationId:v.requestId??null}},content:[{type:'text',text:v.error?.message??String(v.error??res.status)}]} as T;
        if(post&&v.projectId!==this.projectId)throw Error('PORTAL_PROJECT_MISMATCH');
        let dialog={launched:false,reason:'status_only'};
        if(!(deferWindow===true&&domainArgs.operationKind==='mage.projection.install')&&post&&v.state==='pending'&&typeof v.intentId==='string'){try{dialog=await launch({section:'intent',intentId:v.intentId})}catch{dialog={launched:false,reason:'local_window_unavailable'}}}
        const payload=post?{...v,dialog,confirmationSurface:'trusted_local_gui',humanAuthorityVerified:false}:v;
        return {structuredContent:payload,content:[{type:'text',text:JSON.stringify(payload)}]} as T;
      }
      if(name==='portal_diagnostic_action'){
        if(args.expectedProjectId!==this.projectId||!['report','host','database'].includes(String(args.action)))throw Error('INVALID_DIAGNOSTIC_ACTION');
        const report=args.action==='report',res=await this.fetch(this.baseUrl+'/api/v1/diagnostics/'+(report?'report':'probe')+q,{headers,method:report?'GET':'POST',...(report?{}:{body:JSON.stringify({kind:args.action})}),redirect:'error',signal:AbortSignal.timeout(60000)});
        const result=await res.json();return {isError:!res.ok,content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result} as T;
      }
      if(name==='portal_get_operational_settings'){
        if(args.expectedProjectId!==this.projectId)throw Error('PORTAL_PROJECT_MISMATCH');
        const res=await this.fetch(this.baseUrl+'/api/v1/settings/operational'+q,{headers,redirect:'error',signal:AbortSignal.timeout(30000)});
        const result=await res.json();return {isError:!res.ok,content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result} as T;
      }
      if(name==='portal_observatory_report'){
        if(args.expectedProjectId!==this.projectId)throw Error('PORTAL_PROJECT_MISMATCH');
        const res=await this.fetch(this.baseUrl+'/api/v1/observatory/report'+q,{headers,method:'POST',body:JSON.stringify(args.missionId?{missionId:args.missionId}:{}),redirect:'error',signal:AbortSignal.timeout(30000)});
        const result=await res.json();return {isError:!res.ok,content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result} as T;
      }
      if(name==='portal_chronicle_action'){
        if(args.expectedProjectId!==this.projectId)throw Error('PORTAL_PROJECT_MISMATCH');
        const action=String(args.action);if(!['list','replay','records'].includes(action))throw Error('INVALID_CHRONICLE_ACTION');
        const res=await this.fetch(this.baseUrl+'/api/v1/chronicle/'+action+q,{headers,method:'POST',body:JSON.stringify(args.payload??{}),redirect:'error',signal:AbortSignal.timeout(30000)});
        const result=await res.json();return {isError:!res.ok,content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result} as T;
      }
      if(name==='portal_library_action'){
        if(args.expectedProjectId!==this.projectId)throw Error('PORTAL_PROJECT_MISMATCH');
        const action=String(args.action),routes:Record<string,string>={catalog:'/api/v1/library/catalog',detail:'/api/v1/library/detail',search:'/api/v1/library/search',document:'/api/v1/library/document',context:'/api/v1/library/context'};
        if(!Object.hasOwn(routes,action)||!args.payload||typeof args.payload!=='object'||Array.isArray(args.payload))throw Error('INVALID_LIBRARY_ACTION');
        const res=await this.fetch(this.baseUrl+routes[action]+q,{headers,method:'POST',body:JSON.stringify(args.payload),redirect:'error',signal:AbortSignal.timeout(30000)});
        const result=await res.json();return {isError:!res.ok,content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result} as T;
      }
      if(name==='portal_learning_action'){
        if(args.expectedProjectId!==this.projectId)throw Error('PORTAL_PROJECT_MISMATCH');
        const a=(args.payload??{}) as Record<string,unknown>,action=String(args.action),routes:Record<string,string>={read:'/api/v1/learning-workbench',detail:'/api/v1/learning-workbench/detail',stage:'/api/v1/tool-forge',proposeUse:'/api/v1/tool-forge/use'};
        if(!Object.hasOwn(routes,action)||action==='stage'&&!a.reuseReview)throw Error('INVALID_LEARNING_ACTION');
        const read=action==='read',query=read?Object.entries(a).map(([k,v])=>'&'+encodeURIComponent(k)+'='+encodeURIComponent(String(v))).join(''):'';
        const res=await this.fetch(this.baseUrl+routes[action]+q+query,{headers,method:read?'GET':'POST',...(read?{}:{body:JSON.stringify(a)}),redirect:'error',signal:AbortSignal.timeout(30000)});
        const result=await res.json();return {isError:!res.ok,content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result} as T;
      }
      if(name==='portal_foundation_action'){
        if(args.expectedProjectId!==this.projectId)throw Error('PORTAL_PROJECT_MISMATCH');const a=(args.payload??{}) as Record<string,unknown>,action=String(args.action);const routes:Record<string,string>={read:'/api/foundation/workbench',begin:'/api/foundation/guidance',scope:'/api/foundation/guidance/plan',guildPrepare:'/api/foundation/guidance/guild/prepare',guildSubmit:'/api/foundation/guidance/guild/submit',queue:'/api/foundation/jobs',job:'/api/foundation/jobs',cancel:'/api/foundation/jobs/cancel',preview:'/api/foundation/preview',previewSelection:'/api/foundation/preview',quality:'/api/foundation/quality',reconcile:'/api/foundation/previous-review',artifact:'/api/foundation/preview/artifact',evolutionList:'/api/foundation/evolution/list',evolutionPropose:'/api/foundation/evolution/propose',evolutionPreview:'/api/foundation/evolution/preview'};if(!Object.hasOwn(routes,action))throw Error('INVALID_FOUNDATION_ACTION');const read=['read','job','preview','quality','artifact','evolutionList'].includes(action),query=read?Object.entries(a).map(([k,v])=>'&'+encodeURIComponent(k)+'='+encodeURIComponent(String(v))).join(''):'';const res=await this.fetch(this.baseUrl+routes[action]+q+query,{headers,method:read?'GET':'POST',...(read?{}:{body:JSON.stringify(a)}),redirect:'error',signal:AbortSignal.timeout(30000)});const result=await res.json();return {isError:!res.ok,content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result} as T;
      }
      if(name==='portal_get_expedition'||name==='portal_expedition_action'){
        if(args.expectedProjectId!==this.projectId)throw Error('PORTAL_PROJECT_MISMATCH');
        let path='/api/v1/expedition/desk'+q+'&missionId='+encodeURIComponent(String(args.missionId??'')),method='GET',body:Record<string,unknown>|undefined,key:unknown;
        if(name==='portal_expedition_action'){
          const a=args.payload as Record<string,unknown>;if(!a||typeof a!=='object'||Array.isArray(a))throw Error('INVALID_ACTION');
          const {missionId,idempotencyKey,...rest}=a;key=idempotencyKey;const m='/api/v1/missions/'+encodeURIComponent(String(missionId??''));
          const action=String(args.action);method='POST';
          if(action==='create'){path='/api/v1/missions'+q;body=rest}
          else if(action==='plan'){path=m+'/plans'+q;body=rest}
          else if(action==='start'){path=m+'/transitions'+q;body={...rest,targetState:'executing'}}
          else if(action==='check'){path=m+'/criteria'+q;body=rest}
          else if(action==='reserve'){path='/api/v1/expedition/advance'+q;body={...a}}
          else if(action==='escalate'){path='/api/v1/expedition/escalate'+q;body={...a}}
          else if(action==='roslyn'){path='/api/v1/expedition/roslyn'+q;body={...a}}
          else if(action==='compare'){path='/api/v1/expedition/compare'+q;body={...a}}
          else if(action==='pause'||action==='review'){path='/api/v1/expedition/checkpoint'+q;body={missionId,...rest,action}}
          else throw Error('INVALID_ACTION');
        }
        const res=await this.fetch(this.baseUrl+path,{method,headers:{...headers,...(typeof key==='string'?{'Idempotency-Key':key}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(30000)});
        const v=await res.json();if(!res.ok)throw Error(v.error?.message??v.error??('Core HTTP '+res.status));return {structuredContent:v,content:[{type:'text',text:JSON.stringify(v)}]} as T;
      }
      if(name==='portal_get_desk'){
        if(args.expectedProjectId!==this.projectId)throw Error('PORTAL_PROJECT_MISMATCH');
        const res=await this.fetch(this.baseUrl+'/api/v1/portal/desk'+q+(args.cursor?'&cursor='+encodeURIComponent(String(args.cursor)):'')+(args.query?'&q='+encodeURIComponent(String(args.query)):''),{headers,redirect:'error',signal:AbortSignal.timeout(15000)});
        if(!res.ok)throw Error('Core HTTP '+res.status);const v=await res.json();return {structuredContent:v,content:[{type:'text',text:JSON.stringify(v)}]} as T;
      }
      const mapGet: Record<string, string> = {
        get_foundation_status: `/api/foundation/status${q}&view=compact`,
        portal_get_summary: `/api/foundation/status${q}&view=compact`,
        get_foundation_preview: `/api/foundation/preview${q}`,
        get_catalog: `/api/catalog${q}`,
        get_project_activation: `/api/activation/status${q}`,
        portal_check_activation: `/api/activation/status${q}`
      };
      if (mapGet[name]) {
        return wrapped(await localRequest(mapGet[name]));
      }
      if (name === 'get_foundation_section' || name === 'portal_get_room_data') {
        const section = String(args.section || 'specialists');
        const cursor = encodeURIComponent(String(args.cursor ?? 0));
        const limit = encodeURIComponent(String(args.limit ?? 20));
        return wrapped(await localRequest('/api/foundation/section'+q+'&section='+encodeURIComponent(section)+'&cursor='+cursor+'&limit='+limit));
      }
      if (name === 'read_foundation_preview_artifact' || name === 'portal_get_preview_artifact') {
        const p = encodeURIComponent(String(args.path ?? ''));
        const ph = encodeURIComponent(String(args.expectedProposalHash ?? ''));
        const prh = encodeURIComponent(String(args.expectedPreviewHash ?? ''));
        const off = encodeURIComponent(String(args.offset ?? 0));
        const lim = encodeURIComponent(String(args.limit ?? 8000));
        return wrapped(await localRequest('/api/foundation/preview/artifact'+q+'&path='+p+'&expectedProposalHash='+ph+'&expectedPreviewHash='+prh+'&offset='+off+'&limit='+lim));
      }

      if (name.startsWith('open_arcane_')) {
        if(args.expectedProjectId!==this.projectId)throw Error('PORTAL_PROJECT_MISMATCH');
        const mid=encodeURIComponent(String(args.missionId??''));
        const urls:Record<string,string>={get_catalog:'/api/catalog'+q,get_foundation_status:'/api/foundation/status'+q+'&view=compact',get_mission:'/api/snapshot'+q,get_arcane_world_layout:'/api/world/layout'+q,list_missions:'/api/v1/missions'+q+'&limit=30',list_open_questions:'/api/snapshot'+q,resume_mission:'/api/v1/missions/'+mid+'/resume'+q,list_mission_results:'/api/v1/missions/'+mid+'/results'+q,list_mission_answers:'/api/v1/questions'+q+'&missionId='+mid+'&limit=30',list_learning_curation:'/api/v1/learning/curation'+q+'&limit=30',get_entity_genealogy:'/api/v1/entity-history/genealogy'+q,list_engineering_tools:'/api/v1/tool-forge'+q};
        const result=await portalSnapshotAsync(args,this.projectId,async(tool,params)=>{
          const url=tool==='get_foundation_section'?'/api/foundation/section'+q+'&section='+encodeURIComponent(String(params.section))+'&limit='+encodeURIComponent(String(params.limit??20)):urls[tool];
          if(!url)throw Error('HTTP_PROJECTION_UNAVAILABLE');
          const res=await this.fetch(this.baseUrl+url,{headers,redirect:'error',signal:AbortSignal.timeout(15000)});if(!res.ok)throw Error('Core HTTP '+res.status);
          const v=await res.json();return {content:[{type:'text',text:JSON.stringify(tool==='list_open_questions'?(v.questions??[]).filter((x:{state:string})=>['open','deferred'].includes(x.state)):v)}]};
        },name,{port:Number(new URL(this.baseUrl).port)});
        return result as T;
      }
      throw new Error(`Ação ${name} indisponível no transporte local HTTP`);
    } catch(e){failed=true;throw e;} finally {
      this.inFlight = Math.max(0, this.inFlight - 1);this.setState(this.inFlight?'busy':failed?'degraded':'ready');
    }
  }

  async openLink(url: string): Promise<void> {
    const target=new URL(url);if(target.origin!==new URL(this.baseUrl).origin||target.username||target.password||target.pathname!=='/'||target.search||target.hash)throw Error('Somente fallback local autorizado');
    window.open(target.href, '_blank', 'noopener');
  }

  dispose(){this.disposed=true;this.abort.abort();this.stateHandlers.clear();}
}
