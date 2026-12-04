import {useEffect, useRef, useState, type ReactNode} from 'react';
import {Icon, SpatialMark, type IconName} from './Icons';
import manropeLicense from './assets/fonts/Manrope-OFL.txt?url';
import monoLicense from './assets/fonts/IBM-Plex-Mono-OFL.txt?url';
import syneLicense from './assets/fonts/Syne-OFL.txt?url';
import {AppearanceSettings} from './AppearanceSettings';

const tools = [
  {name:'Operations',icon:'operations',group:'Workspace',detail:'Fleet visibility and nearby vehicles'},
  {name:'Generate',icon:'generate',group:'Workspace',detail:'Capture a coordinate and create IDs'},
  {name:'History',icon:'history',group:'Workspace',detail:'Find and export vehicle observations'},
  {name:'Paths',icon:'paths',group:'Workspace',detail:'Explore trajectories and follow movement'},
  {name:'API Connections',icon:'connections',group:'Developer',detail:'Call APIs and import external telemetry'},
  {name:'Decode',icon:'decode',group:'Developer',detail:'Inspect the fields inside a spatial ID'},
  {name:'Test Lab',icon:'lab',group:'Developer',detail:'Run controlled load and recovery scenarios'},
  {name:'Health',icon:'health',group:'System',detail:'Readiness, storage, and service metrics'},
  {name:'Help',icon:'help',group:'System',detail:'Guides and integration examples'},
] as const;
export const pageInfo:Record<string,{title:string;description:string;kicker:string}>={
  Generate:{title:'Event generator',description:'Capture a vehicle observation. Give it a permanent place in your data.',kicker:'Capture & identify'},
  Operations:{title:'Fleet overview',description:'The latest positions, the gaps in your data, and the vehicles around you.',kicker:'Observe & monitor'},
  'API Connections':{title:'API Connections',description:'One workspace for your services, requests, and incoming telemetry.',kicker:'Connect & integrate'},
  Decode:{title:'ID inspector',description:'Read the time, location cells, and allocation fields encoded in an ID.',kicker:'Inspect & understand'},
  History:{title:'Vehicle history',description:'Every saved observation, in capture-time order.',kicker:'Find & retrieve'},
  Paths:{title:'Path explorer',description:'Connect observations, inspect discontinuities, and follow a vehicle.',kicker:'Trace & explore'},
  Health:{title:'System health',description:'Readiness and performance, directly from your running services.',kicker:'Measure & maintain'},
  Help:{title:'Field guide',description:'Start with one observation. Connect the rest when you’re ready.',kicker:'Learn & build'},
  'Test Lab':{title:'Test lab',description:'Measure generation under load. Check what happens when a connection fails.',kicker:'Test & recover'},
};

type Props={active:string;hosted:boolean;healthy:number;publicApi:boolean;apiToken:string;
  onToken:(value:string)=>void;navigate:(name:string)=>void;children:ReactNode};

export function Workspace({active,hosted,healthy,publicApi,apiToken,onToken,navigate,children}:Props){
  const [commandOpen,setCommandOpen]=useState(false),[query,setQuery]=useState(''),[selected,setSelected]=useState(0);
  const [now,setNow]=useState(()=>new Date());
  const dialog=useRef<HTMLDialogElement>(null),search=useRef<HTMLButtonElement>(null);
  const available=tools.filter(t=>!hosted||t.name!=='Test Lab');
  const filtered=available.filter(t=>(t.name+' '+t.detail).toLowerCase().includes(query.toLowerCase()));
  function close(){setCommandOpen(false);dialog.current?.close();search.current?.focus()}
  function jump(name:string){navigate(name);close()}
  useEffect(()=>{const timer=window.setInterval(()=>setNow(new Date()),30000);return()=>window.clearInterval(timer)},[]);
  useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setQuery('');setSelected(0);setCommandOpen(value=>!value)}};
    window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey)},[]);
  useEffect(()=>{if(commandOpen)dialog.current?.showModal();else dialog.current?.close()},[commandOpen]);
  const group=tools.find(t=>t.name===active)?.group||'Workspace';
  return <div className="shell">
    <a className="skip-link" href="#workspace-main">Skip to workspace</a>
    <aside className="sidebar">
      <a className="brand" href="#" aria-label="Spatial ID home" onClick={e=>{e.preventDefault();navigate('Generate')}}><SpatialMark/><span>spatial<span className="brand-id">id</span><small>SPATIAL STUDIO</small></span></a>
      <div className="workspace-switcher"><span className="workspace-avatar"><Icon name="globe" size={18}/></span><span><strong>{hosted?'Connected workspace':'Local workspace'}</strong><small>{hosted?'Hosted service':'Development'}</small></span></div>
      <nav aria-label="Main navigation">{['Workspace','Developer','System'].map(section=><div className="nav-group" key={section}><span className="nav-label">{section}</span>
        {available.filter(t=>t.group===section).map(tool=><button key={tool.name} className={active===tool.name?'active':''} aria-current={active===tool.name?'page':undefined} onClick={()=>navigate(tool.name)}><Icon name={tool.icon as IconName} size={19}/><span>{tool.name}</span>{active===tool.name&&<span className="active-indicator"/>}</button>)}
      </div>)}</nav>
      <div className="sidebar-bottom"><div className="connection-card"><span className="small-label">SERVICE CONNECTION</span><p><span className={healthy?'dot':'dot offline'}/>{healthy?`${healthy} backend${healthy>1?'s':''} ready`:'Waiting for backend'}</p><small>Readiness checked every 5 seconds</small></div>
        {!publicApi&&<label className="sidebar-token">API token<input type="password" autoComplete="off" placeholder={hosted?'Enter your API token':'Optional for local mode'} value={apiToken} onChange={e=>onToken(e.target.value)}/></label>}
        <div className="version"><span>Spatial ID</span><span>v0.3</span></div>
      </div>
    </aside>
    <div className="workspace">
      <div className="topbar"><div className="breadcrumb"><Icon name="layers" size={16}/><span>{group}</span><span className="breadcrumb-divider">/</span><strong>{active}</strong></div>
        <button className="workspace-search" ref={search} onClick={()=>{setQuery('');setSelected(0);setCommandOpen(true)}}><Icon name="search" size={17}/><span>Jump to a tool</span><kbd>Ctrl K</kbd></button>
        <AppearanceSettings/>
        <div className="topbar-meta"><time dateTime={now.toISOString()}>{now.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'UTC'})}<span> UTC</span></time><span className="environment">{hosted?'Hosted':'Local'}</span></div>
      </div>
      <main id="workspace-main" tabIndex={-1}>{children}</main>
      <footer className="workspace-footer"><span><SpatialMark/> Spatial ID <span className="footer-divider">/</span> Spatial Studio</span><span>Capture time and generation time are stored separately.</span><span className="font-credits">Type: <a href={syneLicense} target="_blank" rel="noreferrer">Syne</a> / <a href={manropeLicense} target="_blank" rel="noreferrer">Manrope</a> / <a href={monoLicense} target="_blank" rel="noreferrer">Plex</a></span></footer>
    </div>
    <dialog ref={dialog} className="command-dialog" aria-label="Jump to a tool" onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===dialog.current)close()}}>
      <div className="command-search"><Icon name="search"/><input aria-label="Find a tool" autoFocus placeholder="Where would you like to go?" value={query}
        onChange={e=>{setQuery(e.target.value);setSelected(0)}} onKeyDown={e=>{
          if(e.key==='ArrowDown'){e.preventDefault();setSelected(i=>Math.min(filtered.length-1,i+1))}
          if(e.key==='ArrowUp'){e.preventDefault();setSelected(i=>Math.max(0,i-1))}
          if(e.key==='Enter'&&filtered[selected]){e.preventDefault();jump(filtered[selected].name)}
        }}/><button className="icon-button" aria-label="Close tool search" onClick={close}><Icon name="close" size={18}/></button></div>
      <div className="command-results">{filtered.map((tool,i)=><button className={i===selected?'selected':''} key={tool.name} onClick={()=>jump(tool.name)}><Icon name={tool.icon}/><span><strong>{tool.name}</strong><small>{tool.detail}</small></span><span className="command-group">{tool.group}</span></button>)}
        {!filtered.length&&<p>No tools match “{query}”.</p>}</div>
      <div className="command-footer"><span><kbd>↑</kbd> <kbd>↓</kbd> to move · <kbd>Enter</kbd> to open</span><span><kbd>Esc</kbd> to close</span></div>
    </dialog>
  </div>;
}
