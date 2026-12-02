import {useEffect, useRef, useState} from 'react';
import {ExternalTelemetry} from './ExternalTelemetry';

const endpoints = [
  ['fleet', 'Fleet positions', 'GET'], ['nearby', 'Nearby vehicles', 'GET'],
  ['history', 'Vehicle history', 'GET'], ['latest', 'Latest vehicle record', 'GET'],
  ['trajectory', 'Vehicle trajectory', 'GET'], ['route', 'A* route', 'GET'],
  ['record', 'Saved record', 'GET'], ['decode', 'Decode an ID', 'GET'],
  ['export', 'Vehicle JSONL export', 'GET'], ['generate', 'Generate IDs and save records', 'POST'],
  ['ready', 'Service readiness', 'GET'], ['live', 'Service liveness', 'GET'],
  ['stats', 'Service statistics', 'GET'], ['metrics', 'Prometheus metrics', 'GET'],
  ['logs', 'Operator request logs', 'GET'], ['points', 'Operator request points', 'GET'],
] as const;
type Endpoint = typeof endpoints[number][0];
type Fields = Record<string, string>;
type Result = {status:number; text:string; data:any; elapsed:number; requestId:string|null; replayed:string|null;
  path:string; method:string; type:string};
const defaults:Fields = {vehicle:'VEH-1024',id:'',latitude:'12.9716',longitude:'77.5946',radius_m:'1000',
  stale_after_ms:'60000',limit:'100',cursor:'',after:'',from_ms:'',to_ms:'',start_id:'',end_id:'',
  window:'latest',max_gap_ms:'300000',max_speed_mps:'100',max_distance_m:'50000',request_id:'',status:''};
const initialBody = JSON.stringify({vehicle_id:'VEH-1024',latitude:12.9716,longitude:77.5946,
  altitude_m:120.4,altitude_reference:'unknown',speed_mps:0,vehicle_class:0,count:1}, null, 2);
function newKey(){return Array.from(crypto.getRandomValues(new Uint8Array(16)), b=>b.toString(16).padStart(2,'0')).join('');}
function origin(value:string){
  const url = new URL(value);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash||url.pathname!=='/')
    throw Error('Enter an HTTP or HTTPS service origin, such as https://api.example.com, without credentials or a path.');
  return url.origin;
}
function save(name:string,text:string,type:string){
  const url=URL.createObjectURL(new Blob([text],{type}));const link=document.createElement('a');
  link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function pathFor(endpoint:Endpoint,fields:Fields){
  const required=(key:string)=>{if(!fields[key].trim())throw Error(`Enter ${key.replaceAll('_',' ')}.`);return encodeURIComponent(fields[key].trim())};
  const query=new URLSearchParams();
  const add=(...keys:string[])=>keys.forEach(key=>{if(fields[key])query.set(key,fields[key])});
  let path='';
  switch(endpoint){
    case 'fleet':path='/v1/fleet';add('limit','after','stale_after_ms');break;
    case 'nearby':path='/v1/fleet/nearby';add('latitude','longitude','radius_m','stale_after_ms','limit');break;
    case 'history':path=`/v1/vehicles/${required('vehicle')}/records`;add('limit','cursor','from_ms','to_ms');break;
    case 'latest':path=`/v1/vehicles/${required('vehicle')}/latest`;break;
    case 'trajectory':case 'route':
      path=`/v1/vehicles/${required('vehicle')}/${endpoint}`;
      add('limit','from_ms','to_ms','max_gap_ms','max_speed_mps','max_distance_m');
      if(endpoint==='trajectory')add('window');else add('start_id','end_id');break;
    case 'export':path=`/v1/vehicles/${required('vehicle')}/export`;break;
    case 'record':case 'decode':path=`/v1/${endpoint==='record'?'records':'ids'}/${required('id')}`;break;
    case 'generate':path='/v1/ids';break;
    case 'ready':path='/readyz';break;
    case 'live':path='/livez';break;
    case 'stats':path='/stats';break;
    case 'metrics':path='/metrics';break;
    case 'logs':path='/v1/operator/request-logs';add('limit','status','request_id','from_ms','to_ms','cursor');
      if(fields.vehicle)query.set('vehicle_id',fields.vehicle);break;
    case 'points':path=`/v1/operator/request-logs/${required('request_id')}/points`;break;
  }
  return path+(query.size?`?${query}`:'');
}

export function ApiConnections({initialToken=''}:{initialToken?:string}){
  const [draftBase,setDraftBase]=useState(window.location.origin),[draftToken,setDraftToken]=useState(initialToken);
  const [connection,setConnection]=useState({base:window.location.origin,token:initialToken});
  const [operator,setOperator]=useState(''),[endpoint,setEndpoint]=useState<Endpoint>('fleet');
  const [fields,setFields]=useState<Fields>(defaults),[body,setBody]=useState(initialBody),[key,setKey]=useState(newKey);
  const [result,setResult]=useState<Result>(),[history,setHistory]=useState<Pick<Result,'path'|'method'|'status'|'elapsed'>[]>([]);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [externalBusy,setExternalBusy]=useState(false),[revision,setRevision]=useState(0);
  const [view,setView]=useState<'console'|'external'>('console');
  const controller=useRef<AbortController|undefined>(undefined);
  const scope=useRef(0);
  useEffect(()=>()=>{scope.current++;controller.current?.abort()},[]);
  const isOperator=endpoint==='logs'||endpoint==='points';
  const method=endpoints.find(e=>e[0]===endpoint)![2];
  let preview='';try{preview=pathFor(endpoint,fields)}catch{preview='Complete the required request fields.'}

  async function read(path:string,signal:AbortSignal,post=false):Promise<Result>{
    const start=performance.now();
    const token=path.startsWith('/v1/operator/')?operator:connection.token;
    const response=await fetch(connection.base+path,{
      method:post?'POST':'GET',credentials:'omit',redirect:'error',cache:'no-store',
      signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),
      headers:{...(token?{Authorization:`Bearer ${token}`} : {}),...(post?{'Content-Type':'application/json','Idempotency-Key':key}: {})},
      ...(post?{body}:{}),
    });
    const reader=response.body?.getReader();let text='',bytes=0;const decoder=new TextDecoder();
    try {
      if(reader)while(true){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;
        if(bytes>2*1024*1024)throw Error('Response exceeds the 2 MiB preview limit. Use paginated history to retrieve a smaller page.');
        text+=decoder.decode(part.value,{stream:true});}
      text+=decoder.decode();
    } finally {await reader?.cancel().catch(()=>{})}
    let data:any;try{data=JSON.parse(text)}catch{data=undefined}
    if(response.ok&&data===undefined&&!['metrics','export'].includes(endpoint))
      throw Error('The service returned a non-JSON response. Check the API origin and gateway routing.');
    return {status:response.status,text,data,elapsed:performance.now()-start,
      requestId:response.headers.get('X-Request-ID'),replayed:response.headers.get('Idempotency-Replayed'),
      path,method:post?'POST':'GET',type:response.headers.get('Content-Type')||'text/plain'};
  }
  async function run(action:(signal:AbortSignal)=>Promise<void>){
    if(busy)return;
    const active=new AbortController();controller.current=active;const version=scope.current;
    setBusy(true);setError('');setNotice('');
    try{await action(active.signal)}catch(e){if(version===scope.current)setError(active.signal.aborted?
      'Request cancelled. A submitted generation may already have committed; retry the same payload and key to resolve it.':
      e instanceof Error?e.message:'Connection failed.');}
    finally{if(version===scope.current)setBusy(false)}
  }
  function present(value:Result,signal:AbortSignal){
    if(signal.aborted)return;
    setResult(value);setHistory(previous=>[{path:value.path,method:value.method,status:value.status,elapsed:value.elapsed},...previous].slice(0,10));
  }
  function configure(){
    try{const base=origin(draftBase);controller.current?.abort();scope.current++;
      setConnection({base,token:draftToken});setRevision(value=>value+1);setBusy(false);setResult(undefined);setHistory([]);setError('');
      setNotice('Connection settings applied to this console. Credentials stay in memory until you leave this page.');
    }catch(e){setError(e instanceof Error?e.message:'Invalid API origin')}
  }
  async function send(signal:AbortSignal){
    const path=pathFor(endpoint,fields);
    if(method==='POST'){const parsed=JSON.parse(body);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error('Generation body must be a JSON object.')}
    if(isOperator&&!operator)throw Error('Enter the separate operator token for this endpoint.');
    const value=await read(path,signal,method==='POST');present(value,signal);
  }
  async function testConnection(signal:AbortSignal){
    for(const path of ['/v1/config','/livez','/readyz','/v1/fleet?limit=1']){
      const value=await read(path,signal);present(value,signal);
      if(value.status>=400)throw Error(`Connection check stopped at ${path}: HTTP ${value.status}. ${value.data?.error?.message||'Review the response.'}`);
      if(signal.aborted)return;
    }
    setNotice('Connected: configuration, liveness, database readiness, and vehicle API access verified.');
  }
  async function allHistory(signal:AbortSignal){
    const started=performance.now();const items:any[]=[];const seen=new Set<string>();let cursor=fields.cursor;
    let bytes=0;let last:Result|undefined;
    for(let page=0;page<10;page++){
      const path=pathFor('history',{...fields,limit:'1000',cursor});
      const value=await read(path,signal);last=value;
      if(signal.aborted)return;
      if(value.status>=400){present(value,signal);return}
      if(!Array.isArray(value.data?.items))throw Error('Unexpected history response: missing items.');
      bytes+=new TextEncoder().encode(value.text).byteLength;
      if(bytes>8*1024*1024)throw Error('History exceeds the 8 MiB collection limit. Narrow the capture-time filters.');
      items.push(...value.data.items);cursor=value.data.next_cursor||'';
      if(!cursor)break;
      if(seen.has(cursor))throw Error('Service repeated a pagination cursor; collection stopped.');
      seen.add(cursor);
    }
    if(last){const data={items,next_cursor:cursor||null,complete:!cursor,collected_count:items.length,
      note:cursor?'Reached the 10-page limit; use next_cursor to continue.':'Collected all matching history pages. History may change during collection.'};
      present({...last,data,text:JSON.stringify(data,null,2),elapsed:performance.now()-started,path:'Paginated vehicle history'},signal);
      if(cursor)setNotice('Partial collection: more history remains. Continue using the returned cursor.');}
  }
  async function copyRequest(){
    try{const path=pathFor(endpoint,fields);
      const quote=(v:string)=>"'"+v.replaceAll("'","'\\''")+"'";
      const parts=['curl', '-X',method,quote(connection.base+path)];
      if(connection.token||isOperator)parts.push('-H',quote('Authorization: Bearer '+(isOperator?'YOUR_OPERATOR_TOKEN':'YOUR_API_TOKEN')));
      if(method==='POST')parts.push('-H',quote('Content-Type: application/json'),'-H',quote('Idempotency-Key: '+key),'--data-raw',quote(body));
      await navigator.clipboard.writeText(parts.join(' '));setNotice('cURL request copied. Token values are replaced with placeholders.');
    }catch(e){setError(e instanceof Error?e.message:'Copy unavailable')}
  }
  const fieldNames:string[]=(['history','latest','trajectory','route','export'].includes(endpoint)?['vehicle']:[])
    .concat(['record','decode'].includes(endpoint)?['id']:[])
    .concat(endpoint==='nearby'?['latitude','longitude','radius_m','stale_after_ms','limit']:[])
    .concat(endpoint==='fleet'?['limit','after','stale_after_ms']:[])
    .concat(endpoint==='history'?['limit','cursor','from_ms','to_ms']:[])
    .concat(['trajectory','route'].includes(endpoint)?['limit','from_ms','to_ms','max_gap_ms','max_speed_mps','max_distance_m']:[])
    .concat(endpoint==='trajectory'?['window']:[]).concat(endpoint==='route'?['start_id','end_id']:[])
    .concat(endpoint==='logs'?['vehicle','limit','status','request_id','from_ms','to_ms','cursor']:[])
    .concat(endpoint==='points'?['request_id']:[]);
  const labels:Fields={vehicle:'Vehicle ID',id:'Spatial ID',latitude:'Latitude',longitude:'Longitude',radius_m:'Radius (m)',
    stale_after_ms:'Fresh within (ms)',limit:'Page limit',after:'After vehicle cursor',cursor:'History/log cursor',
    from_ms:'From time (epoch ms)',to_ms:'To time (epoch ms)',start_id:'Start ID (optional)',end_id:'End ID (optional)',
    window:'Trajectory window',max_gap_ms:'Maximum gap (ms)',max_speed_mps:'Maximum speed (m/s)',max_distance_m:'Maximum segment distance (m)',
    request_id:'Request ID',status:'HTTP status filter'};

  return <div className="api-connections">
    <section className="panel"><h2>Service connection</h2>
      <form onSubmit={e=>{e.preventDefault();if(!externalBusy)configure()}}><fieldset className="generation-fields" disabled={externalBusy}><div className="fields">
        <label>API origin<input aria-label="API origin" type="url" required value={draftBase} disabled={busy} onChange={e=>setDraftBase(e.target.value)}/></label>
        <label>Connection token (optional)<input aria-label="Connection token" type="password" autoComplete="off" value={draftToken} disabled={busy} onChange={e=>setDraftToken(e.target.value)}/></label>
      </div><div className="actions"><button disabled={busy}>Apply connection</button>
        <button type="button" disabled={busy} onClick={()=>void run(testConnection)}>Test connection</button>
        <button type="button" disabled={busy} onClick={()=>{setDraftBase(window.location.origin);setDraftToken('')}}>Use this dashboard address</button></div></fieldset></form>
      <p className="muted connection-origin">Active connection <code>{connection.base}</code><span>Credentials stay in this page session.</span></p>
      <details className="connection-notes"><summary>Connection notes</summary><p>Apply edited settings before testing. These settings affect this console; other dashboard pages keep their existing connection. Remote services need browser CORS access, and an HTTPS dashboard needs HTTPS endpoints. Tokens are kept in memory and masked in copied commands.</p></details>
    </section>
    {error&&<div className="message error" role="alert">{error} {error==='Failed to fetch'&&'Check connectivity, CORS, and HTTPS settings.'}</div>}
    {notice&&<div className="message success" role="status">{notice}</div>}
    <div className="path-modes" aria-label="API connection tools"><button disabled={busy||externalBusy} aria-pressed={view==='console'} onClick={()=>setView('console')}>Call data APIs</button>
      <button disabled={busy||externalBusy} aria-pressed={view==='external'} onClick={()=>setView('external')}>Import external telemetry</button></div>
    <div hidden={view!=='console'}><div className="two-column"><section className="panel"><h2>Call a data API</h2>
      <label>Endpoint<select aria-label="API endpoint" disabled={busy} value={endpoint} onChange={e=>{setEndpoint(e.target.value as Endpoint);setResult(undefined);setError('');setNotice('')}}>
        {endpoints.map(([value,label,verb])=><option key={value} value={value}>{verb} · {label}</option>)}</select></label>
      <form onSubmit={e=>{e.preventDefault();void run(send)}}>
        <div className="fields">{fieldNames.map(name=><label key={name}>{labels[name]}
          {name==='window'?<select aria-label={labels[name]} value={fields[name]} disabled={busy} onChange={e=>setFields({...fields,[name]:e.target.value})}>
            <option value="latest">Latest records</option><option value="earliest">Earliest records</option></select>:
            <input aria-label={labels[name]} value={fields[name]} disabled={busy} onChange={e=>setFields({...fields,[name]:e.target.value})}/>}
        </label>)}</div>
        {isOperator&&<label>Operator access token<input type="password" autoComplete="off" aria-label="Console operator token" disabled={busy} value={operator} onChange={e=>setOperator(e.target.value)}/></label>}
        {endpoint==='generate'&&<><p>This request saves new records. Identical retries retain the same idempotency key; editing the JSON starts a new request.</p>
          <label>Generation JSON<textarea aria-label="Generation JSON" rows={14} disabled={busy} value={body} onChange={e=>{setBody(e.target.value);setKey(newKey())}}/></label>
          <label>Idempotency key<input aria-label="Console idempotency key" readOnly value={key}/></label>
          <button type="button" disabled={busy} onClick={()=>setKey(newKey())}>Start a new generation request</button></>}
        <pre className="api-request-path" aria-label="Request path">{method} {preview}</pre>
        <div className="actions"><button className="primary" disabled={busy}>{method==='POST'?'Send generation request':'Send API request'}</button>
          <button type="button" disabled={busy} onClick={()=>void copyRequest()}>Copy cURL</button>
          {busy&&<button type="button" onClick={()=>controller.current?.abort()}>Cancel request</button>}</div>
        {endpoint==='history'&&<><button type="button" disabled={busy} onClick={()=>void run(allHistory)}>Collect history pages</button><p className="muted">Up to 10 pages / 10,000 records / 8 MiB. Partial collections return a continuation cursor.</p></>}
        {endpoint==='export'&&<p className="muted">JSONL preview is limited to 2 MiB. Use history pages for larger datasets.</p>}
      </form>
    </section>
    <section className="panel api-response"><div className="panel-title"><h2>API response</h2>{result&&<span className={`badge ${result.status<400?'ready':'danger'}`}>HTTP {result.status}</span>}</div>
      {busy&&<p role="status">Calling the API…</p>}
      {result?<><p><code>{result.method} {result.path}</code></p><dl className="live-metrics"><div><dt>Duration</dt><dd>{result.elapsed.toFixed(1)} ms</dd></div>
        <div><dt>Request ID</dt><dd>{result.requestId||'Not returned'}</dd></div>
        <div><dt>Idempotency replay</dt><dd>{result.replayed||'Not applicable'}</dd></div></dl>
        <pre tabIndex={0} aria-label="API response body">{result.data!==undefined?JSON.stringify(result.data,null,2):result.text}</pre>
        <div className="actions"><button onClick={()=>save(endpoint==='export'?'api-export.jsonl':endpoint==='metrics'?'api-metrics.txt':'api-response.json',result.text,result.type)}>Download response</button>
          {result.data?.next_cursor&&<button disabled={busy} onClick={()=>setFields({...fields,[endpoint==='fleet'?'after':'cursor']:result.data.next_cursor})}>Use next cursor</button>}
          {result.data?.ids?.[0]&&<button disabled={busy} onClick={()=>{setFields({...fields,id:result.data.ids[0]});setEndpoint('record');setResult(undefined)}}>Retrieve first saved record</button>}</div>
      </>:<div className="empty compact">Select an endpoint and send a request to inspect its status, headers, and response data.</div>}
    </section></div></div>
    <div hidden={view!=='external'}><ExternalTelemetry key={revision} destination={connection.base} token={connection.token} onBusy={setExternalBusy}/></div>
    <section className="panel"><h2>Recent calls</h2><p className="muted">Last 10 completed calls in this page session. Request headers and tokens are excluded.</p>
      {history.length?<div className="table-scroll"><table><thead><tr><th>Method</th><th>Path</th><th>Status</th><th>Duration</th></tr></thead><tbody>{history.map((value,i)=><tr key={i}><td>{value.method}</td><td><code>{value.path}</code></td><td>{value.status}</td><td>{value.elapsed.toFixed(1)} ms</td></tr>)}</tbody></table></div>:<p>No completed calls yet.</p>}
    </section>
  </div>;
}
