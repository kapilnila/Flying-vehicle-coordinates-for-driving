import {useEffect, useState} from 'react';
import {LiveMap} from './LiveMap';

type Vehicle = {id:string; vehicle_id:string; latitude:number; longitude:number; altitude_m:number;
  speed_mps:number; vehicle_class:number; captured_at_ms:number; freshness:string; ground_distance_m?:number};
type Fleet = {items:Vehicle[]; next_cursor:string|null; observed_at_ms:number; counts:Record<string,number>};
type Nearby = {items:Vehicle[]; complete:boolean; scan_truncated:boolean; results_truncated:boolean;
  scanned_vehicles:number; matched_in_scan:number};
type Query = {latitude:string; longitude:string; radius_m:string; exclude_vehicle?:string};
type Props = {request:(path:string, options?:RequestInit)=>Promise<any>};

function FleetPlot({items, select}:{items:Vehicle[]; select:(item:Vehicle)=>void}) {
  if (!items.length) return <div className="empty compact">No vehicle positions on this page.</div>;
  // Unwrap around the first vehicle so nearby points across the date line stay adjacent.
  const origin = items[0].longitude;
  const longitude = (v:Vehicle) => origin + ((v.longitude-origin+540)%360)-180;
  const xs = items.map(longitude), ys = items.map(v=>v.latitude);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const width = Math.max(Math.max(...xs)-minX,.002), height = Math.max(Math.max(...ys)-minY,.002);
  return <div className="fleet-plot"><svg viewBox="0 0 640 300" role="group" aria-label="Fleet coordinate overview">
    <path d="M30 30V270H610" fill="none" stroke="#c2cfe0"/>
    {items.map((v,i)=><g key={v.vehicle_id} role="button" tabIndex={0} aria-label={`Select ${v.vehicle_id}`}
      onClick={()=>select(v)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(v)}}}>
      <title>{v.vehicle_id}: {v.latitude}, {v.longitude}</title>
      <circle cx={45+(longitude(v)-minX)/width*545} cy={250-(v.latitude-minY)/height*205} r="7" className={`fleet-dot ${v.freshness}`}/>
      {items.length<=20&&<text x={57+(longitude(v)-minX)/width*545} y={245-(v.latitude-minY)/height*205}>{i+1}</text>}
    </g>)}
  </svg><p className="muted">North up, east right · page only · not to scale. Green = fresh, amber = stale, red = future. Select a point to search nearby.</p></div>;
}

export function Operations({request}:Props) {
  const [fleet,setFleet]=useState<Fleet>();
  const [nearby,setNearby]=useState<Nearby>();
  const [draft,setDraft]=useState<Query>({latitude:'12.9716',longitude:'77.5946',radius_m:'1000'});
  const [query,setQuery]=useState<Query>();
  const [stale,setStale]=useState('60'),[threshold,setThreshold]=useState(60000);
  const [cursor,setCursor]=useState<string>(),[back,setBack]=useState<(string|undefined)[]>([]);
  const [paused,setPaused]=useState(false),[refresh,setRefresh]=useState(0),[loading,setLoading]=useState(true);
  const [error,setError]=useState(''),[filter,setFilter]=useState(''),[follow,setFollow]=useState('');
  const [updated,setUpdated]=useState<number>();

  useEffect(()=>{
    const controller=new AbortController();let timer:number|undefined;
    async function load(){
      if(controller.signal.aborted)return;
      setLoading(true);
      try {
        const params=new URLSearchParams({limit:'200',stale_after_ms:String(threshold)});
        if(cursor)params.set('after',cursor);
        const range=new URLSearchParams({...query,stale_after_ms:String(threshold),limit:'200'});
        const [page,neighbors]=await Promise.all([
          request(`/v1/fleet?${params}`,{signal:controller.signal}),
          query?request(`/v1/fleet/nearby?${range}`,{signal:controller.signal}):Promise.resolve(undefined),
        ]);
        if(controller.signal.aborted)return;
        setFleet(page);setNearby(neighbors);setError('');setUpdated(Date.now());
      } catch(e) {
        if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Fleet feed unavailable');
      } finally {
        if(!controller.signal.aborted){setLoading(false);if(!paused)timer=window.setTimeout(load,5000)}
      }
    }
    void load();
    return()=>{controller.abort();window.clearTimeout(timer)};
  },[request,cursor,query,threshold,paused,refresh]);

  function select(v:Vehicle){
    const center={latitude:String(v.latitude),longitude:String(v.longitude),radius_m:draft.radius_m,exclude_vehicle:v.vehicle_id};
    setDraft(center);setQuery(center);setNearby(undefined);
  }
  const visible=fleet?.items.filter(v=>v.vehicle_id.toLowerCase().includes(filter.toLowerCase()))||[];
  return <div className="operations">
    <section className="panel operations-toolbar">
      <div><h2>Fleet visibility</h2><p className="muted">Latest saved capture for each named vehicle · refreshes every 5 seconds</p></div>
      <div className="actions"><button aria-pressed={paused} onClick={()=>setPaused(!paused)}>{paused?'Resume updates':'Pause updates'}</button>
        <button disabled={loading} onClick={()=>setRefresh(v=>v+1)}>{loading?'Refreshing…':'Refresh now'}</button></div>
      <p role="status">{error?`Disconnected · ${fleet?'showing the last successful snapshot':'no fleet snapshot available'}`:updated?`${paused?'Paused':'Connected'} · last received ${new Date(updated).toLocaleTimeString()}`:'Loading fleet observations…'}</p>
    </section>
    {error&&<div className="message error" role="alert">{error} <button onClick={()=>setRefresh(v=>v+1)}>Retry fleet feed</button></div>}
    <section className="summary operations-summary" aria-label="Fleet snapshot counts">
      <div><span>VEHICLES ON PAGE</span><strong>{fleet?.items.length??'—'}</strong></div>
      <div><span>FRESH AT SNAPSHOT</span><strong>{fleet?.counts.fresh??'—'}</strong></div>
      <div><span>STALE / FUTURE</span><strong>{fleet?`${fleet.counts.stale} / ${fleet.counts.future}`:'—'}</strong></div>
    </section>
    <div className="two-column">
      <section className="panel"><div className="panel-title"><h2>Fleet positions</h2><span className="badge">LATEST CAPTURE</span></div>
        {fleet?<FleetPlot items={visible} select={select}/>:<div className="empty compact">{error?'Fleet positions unavailable.':'Loading vehicle positions…'}</div>}
        <p className="muted">Freshness uses capture time at the snapshot, not when the event reached the server. Unnamed events are excluded.</p>
      </section>
      <section className="panel"><h2>Nearby vehicles</h2>
        <form onSubmit={e=>{e.preventDefault();setThreshold(Number(stale)*1000);setQuery({...draft});setNearby(undefined);setRefresh(v=>v+1)}}>
          <div className="fields"><label>Center latitude<input aria-label="Nearby latitude" type="number" step="any" min="-90" max="90" required value={draft.latitude} onChange={e=>setDraft({...draft,latitude:e.target.value,exclude_vehicle:undefined})}/></label>
          <label>Center longitude<input aria-label="Nearby longitude" type="number" step="any" min="-180" max="179.999999999" required value={draft.longitude} onChange={e=>setDraft({...draft,longitude:e.target.value,exclude_vehicle:undefined})}/></label>
          <label>Radius (m)<input aria-label="Nearby radius" type="number" step="any" min="0.001" max="1000000" required value={draft.radius_m} onChange={e=>setDraft({...draft,radius_m:e.target.value})}/></label>
          <label>Fresh within (seconds)<input aria-label="Freshness seconds" type="number" min="1" max="86400" required value={stale} onChange={e=>setStale(e.target.value)}/></label></div>
          <button className="primary" disabled={loading}>Find nearby vehicles</button>
        </form>
        <p className="muted">Ground distance · stale and future-dated positions excluded. Altitude is reported separately because reference systems can differ.</p>
        {query?.exclude_vehicle&&<p>Center vehicle: {query.exclude_vehicle} (excluded from results)</p>}
        {nearby&&<><p role="status">{nearby.matched_in_scan} nearby in {nearby.scanned_vehicles} scanned vehicles</p>
          {!nearby.complete&&<p role="alert">Partial results: {nearby.scan_truncated?'search reached the 10,000-vehicle scan cap.':'showing the nearest 200 matches.'}</p>}
          {nearby.items.length?<ul className="nearby-list">{nearby.items.map(v=><li key={v.vehicle_id}><button onClick={()=>setFollow(v.vehicle_id)}>{v.vehicle_id}</button><span>{v.ground_distance_m?.toFixed(1)} m · {v.speed_mps} m/s</span></li>)}</ul>:<p>No fresh vehicles within this radius.</p>}</>}
        {!query&&<p className="empty compact">Choose a position or select a fleet vehicle to search.</p>}
      </section>
    </div>
    <section className="panel"><div className="panel-title"><h2>Vehicle observations</h2><label>Filter this page<input aria-label="Filter fleet" placeholder="Vehicle ID" value={filter} onChange={e=>setFilter(e.target.value)}/></label></div>
      {visible.length?<div className="table-scroll"><table><thead><tr><th>Vehicle</th><th>Capture time</th><th>Snapshot status</th><th>Position / altitude</th><th>Speed</th><th>Actions</th></tr></thead><tbody>{visible.map(v=><tr key={v.vehicle_id}>
        <td>{v.vehicle_id}</td><td>{new Date(v.captured_at_ms).toLocaleString()}</td><td><span className={`badge ${v.freshness==='fresh'?'ready':'danger'}`}>{v.freshness}</span></td>
        <td>{v.latitude}, {v.longitude}<br/>{v.altitude_m} m</td><td>{v.speed_mps} m/s</td><td><div className="actions"><button onClick={()=>select(v)}>Nearby</button><button onClick={()=>setFollow(v.vehicle_id)}>Follow</button></div></td>
      </tr>)}</tbody></table></div>:<div className="empty compact">{fleet?'No vehicles match this page. Generate a named vehicle event to begin.':'Waiting for fleet data.'}</div>}
      <div className="actions"><button disabled={!back.length||loading} onClick={()=>{setCursor(back.at(-1));setBack(back.slice(0,-1));setFleet(undefined)}}>Previous vehicles</button>
        <button disabled={!fleet?.next_cursor||loading} onClick={()=>{setBack([...back,cursor]);setCursor(fleet!.next_cursor!);setFleet(undefined)}}>Next vehicles</button></div>
      {fleet&&<p className="muted">Up to 200 vehicles per page. Counts and coordinate view cover this page; nearby search scans the fleet independently.</p>}
    </section>
    {follow&&<div><div className="actions"><h2>Following {follow}</h2><button onClick={()=>setFollow('')}>Close vehicle view</button></div>
      <LiveMap key={follow} vehicle={follow} rules={{max_gap_ms:300000,max_speed_mps:100,max_distance_m:50000}} request={request}/></div>}
  </div>;
}
