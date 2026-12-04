import {useEffect, useRef, useState} from 'react';
import {Icon} from './Icons';

type Appearance={mode:'dark'|'light';accent:'lime'|'violet'|'cyan';motion:boolean};
const storageKey='spatial-id.appearance';
function defaults():Appearance{return {mode:'dark',accent:'lime',motion:!window.matchMedia('(prefers-reduced-motion: reduce)').matches}}
function initial():Appearance{
  const fallback=defaults();
  try{
    const stored=JSON.parse(localStorage.getItem(storageKey)||'null');
    return {mode:stored?.mode==='light'?'light':'dark',accent:['lime','violet','cyan'].includes(stored?.accent)?stored.accent:'lime',
      motion:typeof stored?.motion==='boolean'?stored.motion:fallback.motion};
  }catch{return fallback}
}

export function AppearanceSettings(){
  const [settings,setSettings]=useState<Appearance>(initial),[open,setOpen]=useState(false),[persisted,setPersisted]=useState(true);
  const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const root=document.documentElement;root.dataset.theme=settings.mode;root.dataset.accent=settings.accent;
    root.dataset.motion=settings.motion?'full':'reduced';root.style.colorScheme=settings.mode;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',settings.mode==='dark'?'#0b0d12':'#f4f3fa');
    try{localStorage.setItem(storageKey,JSON.stringify(settings));setPersisted(true)}catch{setPersisted(false)}
  },[settings]);
  useEffect(()=>{if(open)dialog.current?.showModal();else dialog.current?.close()},[open]);
  function close(){setOpen(false);dialog.current?.close();trigger.current?.focus()}
  return <>
    <button ref={trigger} className="appearance-trigger" aria-label="Appearance settings" title="Appearance settings" onClick={()=>setOpen(true)}>
      <Icon name={settings.mode==='dark'?'moon':'sun'} size={17}/><span>{settings.mode==='dark'?'Midnight':'Daylight'}</span>
    </button>
    <dialog ref={dialog} className="appearance-dialog" aria-label="Appearance" onCancel={e=>{e.preventDefault();close()}}
      onClick={e=>{if(e.target===dialog.current)close()}} onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();e.stopPropagation()}}}>
      <div className="appearance-heading"><div><span className="eyebrow">YOUR WORKSPACE, REMIXED</span><h2>Appearance</h2></div>
        <button className="icon-button" aria-label="Close appearance settings" onClick={close}><Icon name="close" size={19}/></button></div>
      <div className="appearance-body">
        <fieldset className="appearance-section"><legend>Choose your mode</legend><div className="mode-options">
          {(['dark','light'] as const).map(mode=><button key={mode} aria-pressed={settings.mode===mode} onClick={()=>setSettings({...settings,mode})} className="mode-option">
            <span className={`mode-thumbnail thumbnail-${mode}`} aria-hidden="true"><i/><span><b/><b/><b/></span></span>
            <span className="mode-label"><Icon name={mode==='dark'?'moon':'sun'} size={16}/>{mode==='dark'?'Midnight':'Daylight'}{settings.mode===mode&&<Icon name="check" size={16}/>}</span>
          </button>)}
        </div></fieldset>
        <fieldset className="appearance-section"><legend>Accent color</legend><div className="accent-options">
          {(['lime','violet','cyan'] as const).map(accent=><button key={accent} aria-pressed={settings.accent===accent} onClick={()=>setSettings({...settings,accent})} className="accent-option">
            <span className={`accent-swatch swatch-${accent}`} aria-hidden="true"/>{accent[0].toUpperCase()+accent.slice(1)}
          </button>)}
        </div></fieldset>
        <div className="appearance-motion"><div><label htmlFor="ambient-motion">Ambient motion</label><p>Subtle orbit and background effects.</p></div>
          <input id="ambient-motion" type="checkbox" role="switch" checked={settings.motion} onChange={e=>setSettings({...settings,motion:e.target.checked})}/></div>
        <p className="appearance-note">System reduced-motion preferences always take priority.</p>
      </div>
      <div className="appearance-footer"><span role="status">{persisted?'Saved on this device':'Applied for this session; browser storage is unavailable.'}</span>
        <button onClick={()=>setSettings(defaults())}>Reset</button></div>
    </dialog>
  </>;
}
