import type {CSSProperties, ReactNode} from 'react';

export type IconName = 'generate'|'operations'|'connections'|'decode'|'history'|'paths'|'health'|'help'|'lab'|'search'|'close'|'layers'|'globe'|'check'|'location'|'copy'|'moon'|'sun';
const paths:Record<IconName,ReactNode> = {
  generate:<><path d="M12 3v5m0 8v5M3 12h5m8 0h5"/><circle cx="12" cy="12" r="4"/></>,
  operations:<><rect x="3" y="3" width="7" height="7" rx="1.5"/><path d="M14 3h7v7h-7zM3 14h7v7H3z"/><circle cx="17.5" cy="17.5" r="3.5"/></>,
  connections:<><path d="M8 8H6a4 4 0 0 0 0 8h3m7-8h2a4 4 0 0 1 0 8h-3M8 12h8"/><path d="m10 6 4 12"/></>,
  decode:<><path d="m8 5-5 7 5 7m8-14 5 7-5 7m-3-15-2 16"/></>,
  history:<><path d="M3 11a9 9 0 1 1 2.5 7M3 4v7h7"/><path d="M12 7v5l3 2"/></>,
  paths:<><circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M5 16v-5a3 3 0 0 1 3-3h6a3 3 0 0 1 0 6h-3a3 3 0 0 0 0 6h5a3 3 0 0 0 3-3V8"/></>,
  health:<><path d="M2 12h5l3-8 4 16 3-8h5"/></>,
  help:<><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 .5c0 1.5-2.5 2-2.5 4M12 17h.01"/></>,
  lab:<><path d="M9 3h6m-5 0v6L4.5 18a2 2 0 0 0 1.7 3h11.6a2 2 0 0 0 1.7-3L14 9V3M8 14h8"/></>,
  search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
  close:<path d="m6 6 12 12M6 18 18 6"/>,
  layers:<><path d="m12 3 10 6-10 6L2 9l10-6Zm-9 11 9 5 9-5m-18 5 9 5 9-5"/></>,
  globe:<><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5 6.5h14M5 17.5h14"/></>,
  check:<path d="m5 12 4 4L19 6"/>,
  location:<><path d="M18 10c0 5-6 11-6 11S6 15 6 10a6 6 0 1 1 12 0Z"/><circle cx="12" cy="10" r="2"/></>,
  copy:<><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M15 8V4H4v11h4"/></>,
  moon:<path d="M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z"/>,
  sun:<><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></>,
};

export function Icon({name,size=20,style}:{name:IconName;size?:number;style?:CSSProperties}){
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" style={style}>{paths[name]}</svg>;
}

export function SpatialMark(){
  return <svg viewBox="0 0 40 40" width="38" height="38" fill="none" aria-hidden="true"><rect width="40" height="40" rx="10" fill="currentColor"/>
    <path d="m20 8 11 7-11 7-11-7 11-7Z" stroke="var(--accent-ink, #e8f3ed)" strokeWidth="1.5"/><path d="m9 21 11 7 11-7M9 27l11 7 11-7" stroke="var(--accent-ink, #c5e8a4)" strokeWidth="1.5" strokeLinecap="round"/>
  </svg>;
}
