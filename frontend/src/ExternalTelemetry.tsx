import {useEffect, useRef, useState} from 'react';

type Mapping = Record<'vehicle_id'|'latitude'|'longitude'|'altitude_m'|'speed_mps'|'captured_at_ms'|'vehicle_class', string>;
type Observation = {vehicle_id:string;latitude:number;longitude:number;altitude_m:number;speed_mps:number;
  captured_at_ms:number;vehicle_class:number;altitude_reference:'unknown'|'msl';count:1};
type Row = {payload:Observation;key:string};
type Report = {vehicle_id:string;key:string;status:string;id?:string;message?:string};
const fields:Mapping={vehicle_id:'vehicle_id',latitude:'latitude',longitude:'longitude',altitude_m:'altitude_m',
  speed_mps:'speed_mps',captured_at_ms:'captured_at_ms',vehicle_class:'vehicle_class'};
const example=JSON.stringify({vehicles:[{vehicle_id:'GPS-DEMO-1',latitude:12.9716,longitude:77.5946,
  altitude_m:120,speed_mps:10,captured_at_ms:Date.UTC(2026,11,2),vehicle_class:0}]},null,2);
function at(value:any,path:string):any {
  if(!path)return value;
  for(const key of path.split('.')){
    if(['__proto__','prototype','constructor'].includes(key)||value==null||!Object.prototype.hasOwnProperty.call(value,key))return undefined;
    value=value[key];
  }
  return value;
}
async function boundedText(response:Response){
  const reader=response.body?.getReader();let text='',size=0;const decoder=new TextDecoder();
  try{if(reader)while(true){const value=await reader.read();if(value.done)break;size+=value.value.byteLength;
    if(size>2*1024*1024)throw Error('Source response exceeds 2 MiB. Request a smaller source page.');
    text+=decoder.decode(value.value,{stream:true});}text+=decoder.decode();return text;
  }finally{await reader?.cancel().catch(()=>{})}
}

export function ExternalTelemetry({destination,token,onBusy}:{destination:string;token:string;onBusy:(busy:boolean)=>void}){
  const [source,setSource]=useState(''),[auth,setAuth]=useState('none'),[secret,setSecret]=useState('');
  const [json,setJson]=useState(''),[arrayPath,setArrayPath]=useState('vehicles'),[mapping,setMapping]=useState<Mapping>(fields);
  const [timeFormat,setTimeFormat]=useState('milliseconds'),[speedUnit,setSpeedUnit]=useState('mps');
  const [reference,setReference]=useState<'unknown'|'msl'>('unknown');
  const [rows,setRows]=useState<Row[]>([]),[report,setReport]=useState<Report[]>([]);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const controller=useRef<AbortController|undefined>(undefined);
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;controller.current?.abort()}},[]);
  function invalidate(){setRows([]);setReport([]);setError('');setNotice('')}
  async function action(fn:(signal:AbortSignal)=>Promise<void>){
    if(busy)return;
    const active=new AbortController();controller.current=active;setBusy(true);onBusy(true);setError('');setNotice('');
    try{await fn(active.signal)}catch(e){if(alive.current)setError(active.signal.aborted?
      'Cancelled. A submitted observation may have committed. Retry the same preview to resolve its original idempotency keys.':
      e instanceof Error?e.message:'Import failed.');}finally{onBusy(false);if(alive.current)setBusy(false)}
  }
  async function fetchSource(signal:AbortSignal){
    const url=new URL(source);
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.hash)throw Error('Use an HTTP or HTTPS source URL without embedded credentials or a fragment.');
    if(auth!=='none'&&!secret)throw Error('Enter the source API credential.');
    const response=await fetch(url,{credentials:'omit',redirect:'error',cache:'no-store',
      headers:auth==='bearer'?{Authorization:`Bearer ${secret}`}:auth==='api-key'?{'X-API-Key':secret}:{},
      signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])});
    if(!response.ok)throw Error(`Source API returned HTTP ${response.status}.`);
    const text=await boundedText(response);JSON.parse(text);
    if(!signal.aborted&&alive.current){setJson(text);invalidate();setNotice('Source data loaded. Review the mapping and preview before importing.');}
  }
  async function preview(signal:AbortSignal){
    if(!crypto.subtle)throw Error('Use HTTPS or localhost to validate telemetry with stable retry keys.');
    if(new TextEncoder().encode(json).byteLength>2*1024*1024)throw Error('Source JSON exceeds 2 MiB. Use a smaller page.');
    const input=at(JSON.parse(json),arrayPath.trim());
    if(!Array.isArray(input))throw Error('The records path must point to a JSON array. Leave it empty for a root array.');
    if(!input.length)throw Error('The source contains no observations.');
    if(input.length>100)throw Error('Import is limited to 100 observations per run. Request a smaller source page; no rows were imported.');
    const ready:Row[]=[];
    for(const [index,item] of input.entries()){
      try{
        const number=(name:keyof Mapping,optional=false)=>{
          if(optional&&!mapping[name].trim())return 0;
          const value=at(item,mapping[name].trim());
          if(optional&&(value===undefined||value===null||value===''))return 0;
          if((typeof value!=='number'&&typeof value!=='string')||String(value).trim()===''||!Number.isFinite(Number(value)))
            throw Error(`${name} must map to a finite number`);
          return Number(value);
        };
        const vehicle=at(item,mapping.vehicle_id.trim());
        if(typeof vehicle!=='string'||!/^[A-Za-z0-9._:-]{1,128}$/.test(vehicle))throw Error('vehicle_id must map to a valid, stable vehicle name');
        let stamp:number;
        if(timeFormat==='iso'){
          const value=at(item,mapping.captured_at_ms.trim());
          if(typeof value!=='string'||!/(Z|[+-]\d{2}:\d{2})$/i.test(value))throw Error('ISO capture time must include Z or a timezone offset');
          stamp=Date.parse(value);
        }else stamp=number('captured_at_ms')*(timeFormat==='seconds'?1000:1);
        if(!Number.isSafeInteger(stamp)||stamp<0||stamp>253402300799999)throw Error('capture time must resolve to a valid integer Unix millisecond timestamp');
        const payload:Observation={vehicle_id:vehicle,latitude:number('latitude'),longitude:number('longitude'),
          altitude_m:number('altitude_m'),speed_mps:number('speed_mps')/(speedUnit==='kmh'?3.6:1),
          captured_at_ms:stamp,vehicle_class:number('vehicle_class',true),altitude_reference:reference,count:1};
        if(payload.latitude < -90||payload.latitude > 90||payload.longitude < -180||payload.longitude >=180)throw Error('coordinates are outside the supported bounds');
        if(payload.altitude_m < -1024||payload.altitude_m >=3072)throw Error('altitude must be metres in [-1024, 3072)');
        if(payload.speed_mps<0||payload.speed_mps>=256)throw Error('speed must be in [0, 256) m/s');
        if(!Number.isInteger(payload.vehicle_class)||payload.vehicle_class<0||payload.vehicle_class>15)throw Error('vehicle_class must be an integer in [0, 15]');
        const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(payload)));
        ready.push({payload,key:'external-'+Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')});
      }catch(e){throw Error(`Observation ${index+1}: ${e instanceof Error?e.message:'invalid source values'}. No observations imported.`)}
    }
    if(!signal.aborted&&alive.current){setRows(ready);setReport([]);setNotice(`${ready.length} observations validated. Preview complete; nothing has been saved yet.`)}
  }
  async function importRows(signal:AbortSignal){
    if(!rows.length)throw Error('Preview and validate the source first.');
    const deadline=AbortSignal.any([signal,AbortSignal.timeout(60000)]);const results:Report[]=[];
    for(const row of rows){
      if(deadline.aborted)throw Error('Import stopped at its 60-second deadline. Retry the unchanged preview to resolve remaining observations.');
      const entry:Report={vehicle_id:row.payload.vehicle_id,key:row.key,status:'uncertain'};
      try{
        const response=await fetch(destination+'/v1/ids',{method:'POST',credentials:'omit',redirect:'error',
          signal:AbortSignal.any([deadline,AbortSignal.timeout(12000)]),
          headers:{'Content-Type':'application/json','Idempotency-Key':row.key,...(token?{Authorization:`Bearer ${token}`}:{})},
          body:JSON.stringify(row.payload)});
        const data=JSON.parse(await boundedText(response));
        if(!response.ok){entry.status='rejected';entry.message=data.error?.message||`HTTP ${response.status}`;throw Error(entry.message)}
        if(!Array.isArray(data.ids)||data.ids.length!==1||typeof data.ids[0]!=='string')throw Error('Unexpected import response; retry the same observation key.');
        entry.status=response.headers.get('Idempotency-Replayed')==='true'?'replayed':'committed';entry.id=data.ids[0];
      }catch(e){entry.message=e instanceof Error?e.message:'Request failed';results.push(entry);
        if(alive.current)setReport([...results]);throw e;}
      results.push(entry);if(alive.current)setReport([...results]);
    }
    if(alive.current)setNotice(`Import complete: ${results.filter(r=>r.status==='committed').length} new observations, ${results.filter(r=>r.status==='replayed').length} original results replayed.`);
  }
  function downloadReport(){const url=URL.createObjectURL(new Blob([JSON.stringify({results:report,attempted:report.length,total:rows.length},null,2)],{type:'application/json'}));
    const link=document.createElement('a');link.href=url;link.download='telemetry-import-report.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  return <section className="panel external-telemetry"><h2>Import external GPS / fleet data</h2>
    <p className="import-destination">Destination <code>{destination}</code><span>Preview first. Import when the observations are ready.</span></p>
    <fieldset disabled={busy} className="generation-fields"><div className="import-grid"><div className="import-source"><h3>Source feed</h3><div className="fields">
      <label>Source API URL<input aria-label="Source API URL" type="url" placeholder="https://fleet.example.com/positions" value={source} onChange={e=>{setSource(e.target.value);invalidate()}}/></label>
      <label>Source authentication<select aria-label="Source authentication" value={auth} onChange={e=>{setAuth(e.target.value);setSecret('');invalidate()}}><option value="none">None</option><option value="bearer">Bearer token</option><option value="api-key">X-API-Key</option></select></label>
      {auth!=='none'&&<label>Source credential<input aria-label="Source credential" type="password" autoComplete="off" value={secret} onChange={e=>{setSecret(e.target.value);invalidate()}}/></label>}
    </div><div className="actions"><button disabled={!source} onClick={()=>void action(fetchSource)}>Fetch external data</button>
      <button onClick={()=>{setJson(example);setArrayPath('vehicles');setMapping(fields);setTimeFormat('milliseconds');setSpeedUnit('mps');setReference('unknown');invalidate()}}>Load sample JSON</button></div>
    <p className="muted">Fetching reads the source without saving. If the provider blocks browser access, paste its JSON response below.</p>
    <label>Source JSON<textarea aria-label="Source JSON" rows={10} value={json} placeholder="Paste a JSON API response" onChange={e=>{setJson(e.target.value);invalidate()}}/></label>
    </div><div className="import-mapping"><h3>Observation mapping</h3><div className="fields"><label>Records array path<input aria-label="Records array path" value={arrayPath} onChange={e=>{setArrayPath(e.target.value);invalidate()}} placeholder="vehicles or data.positions; empty for root array"/></label>
      <label>Capture time format<select aria-label="Capture time format" value={timeFormat} onChange={e=>{setTimeFormat(e.target.value);invalidate()}}><option value="milliseconds">Unix milliseconds</option><option value="seconds">Unix seconds</option><option value="iso">ISO 8601 with timezone</option></select></label>
      <label>Source speed unit<select aria-label="Source speed unit" value={speedUnit} onChange={e=>{setSpeedUnit(e.target.value);invalidate()}}><option value="mps">Metres per second</option><option value="kmh">Kilometres per hour</option></select></label>
      <label>Source altitude reference<select aria-label="Source altitude reference" value={reference} onChange={e=>{setReference(e.target.value as 'unknown'|'msl');invalidate()}}><option value="unknown">Unknown</option><option value="msl">Mean sea level</option></select></label>
      {Object.keys(mapping).map(name=><label key={name}>Map {name}<input aria-label={`Map ${name}`} value={mapping[name as keyof Mapping]} onChange={e=>{setMapping({...mapping,[name]:e.target.value});invalidate()}}/></label>)}
    </div><p className="muted">Use dot paths, such as position.latitude. Altitude is in metres; vehicle_class defaults to 0. Other mapped fields are required.</p></div></div>
    <div className="actions"><button disabled={!json} onClick={()=>void action(preview)}>Preview mapped observations</button>
      <button className="primary" disabled={!rows.length} onClick={()=>void action(importRows)}>Import {rows.length||''} observations</button></div></fieldset>
    {busy&&<div className="actions"><p role="status">Processing telemetry…</p><button onClick={()=>controller.current?.abort()}>Cancel telemetry operation</button></div>}
    {error&&<p role="alert" className="message error">{error}{error==='Failed to fetch'&&' Check source connectivity, CORS, and HTTPS settings.'}</p>}
    {notice&&<p role="status">{notice}</p>}
    {rows.length>0&&<><h3>Validated preview</h3><p>{rows.length} observations · destination {destination}. Import saves each observation in its own transaction; a run can partially complete.</p>
      <pre aria-label="Mapped telemetry preview" tabIndex={0}>{JSON.stringify(rows.map(r=>r.payload),null,2)}</pre></>}
    {report.length>0&&<><h3>Import results</h3><pre aria-label="Telemetry import results" tabIndex={0}>{JSON.stringify(report,null,2)}</pre><button onClick={downloadReport}>Download import report</button></>}
    <details><summary>Import limits and retry behavior</summary><p>Each run accepts up to 2 MiB and 100 observations, with a 60-second deadline. Unchanged observations reuse their idempotency keys across retries and reloads. Resolve unknown outcomes by retrying the original preview before editing it. Each observation commits separately. Source credentials go only to the source; destination credentials go only to the destination, and redirects are rejected. Feed pagination and unattended synchronization require a source-specific integration.</p></details>
  </section>;
}
