import {Icon} from './Icons';

type Props={latitude:string;longitude:string;altitude:string;speed:string;vehicle:string};
export function ObservationPreview({latitude,longitude,altitude,speed,vehicle}:Props){
  const lat=Number(latitude),lon=Number(longitude),alt=Number(altitude);
  const valid=latitude!==''&&longitude!==''&&Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=-90&&lat<=90&&lon>=-180&&lon<180;
  const latCell=valid?Math.min(524287,Math.floor((lat+90)/180*524288)):null;
  const lonCell=valid?Math.floor((lon+180)/360*1048576):null;
  const coordinate=(value:number,positive:string,negative:string)=>`${Math.abs(value).toFixed(5)}° ${value>=0?positive:negative}`;
  return <div className="observation-preview">
    <div className="preview-topline"><span><Icon name="location" size={15}/> Observation preview</span><span className="preview-state">Input only</span></div>
    <div className="coordinate-canvas">
      <svg viewBox="0 0 540 270" role="img" aria-label="Unsaved coordinate preview">
        <defs><pattern id="observation-grid" width="36" height="36" patternUnits="userSpaceOnUse"><path d="M36 0H0V36" fill="none" stroke="#c7d8d1" strokeWidth=".65"/></pattern></defs>
        <rect width="540" height="270" fill="url(#observation-grid)"/>
        <path d="M270 0v270M0 135h540" stroke="#789b8b" strokeWidth=".8" strokeDasharray="3 5"/>
        <circle cx="270" cy="135" r="72" fill="none" stroke="#a6bfb2" strokeWidth=".8"/>
        <circle cx="270" cy="135" r="40" fill="#c8dacf" fillOpacity=".4" stroke="#719b82" strokeWidth=".8"/>
        <path d="M260 135h20m-10-10v20" stroke="#265c48" strokeWidth="1.2"/>
        {valid&&<><circle cx="270" cy="135" r="7" fill="#245e49" stroke="#f5faf6" strokeWidth="3"/>
          <path d="m281 123 25-26h139" stroke="#527b65" fill="none"/>
          <text x="314" y="87" className="preview-vehicle">{vehicle?vehicle.slice(0,20):'Unnamed observation'}</text>
          <text x="314" y="113">INPUT POSITION</text></>}
        <text x="14" y="23">{valid?coordinate(lat,'N','S'):'LATITUDE REQUIRED'}</text>
        <text x="14" y="252">{valid?coordinate(lon,'E','W'):'LONGITUDE REQUIRED'}</text>
        <text x="510" y="23" textAnchor="end">N</text><path d="M504 50V30m-4 6 4-6 4 6" stroke="#416c57" fill="none"/>
        <text x="510" y="252" textAnchor="end">SCHEMATIC / NOT A MAP</text>
      </svg>
    </div>
    <div className="preview-reading"><div><span>Latitude</span><strong>{valid?coordinate(lat,'N','S'):'—'}</strong></div><div><span>Longitude</span><strong>{valid?coordinate(lon,'E','W'):'—'}</strong></div></div>
    <div className="preview-telemetry"><span>ALT <strong>{Number.isFinite(alt)&&altitude!==''?`${alt} m`:'—'}</strong></span><span>SPD <strong>{speed!==''&&Number.isFinite(Number(speed))?`${Number(speed)} m/s`:'—'}</strong></span></div>
    <div className="cell-note"><Icon name="layers" size={16}/><p>Quantized cells <code>{latCell??'—'} / {lonCell??'—'}</code><small>Original input values are saved with the generated ID.</small></p></div>
  </div>;
}
