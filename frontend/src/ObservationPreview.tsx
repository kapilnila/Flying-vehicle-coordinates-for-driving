import {Icon} from './Icons';

type Props={latitude:string;longitude:string;altitude:string;speed:string;vehicle:string};
export function ObservationPreview({latitude,longitude,altitude,speed,vehicle}:Props){
  const lat=Number(latitude),lon=Number(longitude),alt=Number(altitude);
  const valid=latitude!==''&&longitude!==''&&Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=-90&&lat<=90&&lon>=-180&&lon<180;
  const latCell=valid?Math.min(524287,Math.floor((lat+90)/180*524288)):null;
  const lonCell=valid?Math.floor((lon+180)/360*1048576):null;
  const coordinate=(value:number,positive:string,negative:string)=>`${Math.abs(value).toFixed(5)}° ${value>=0?positive:negative}`;
  const project=(latitude:number,longitude:number)=>{
    const phi=latitude*Math.PI/180,lambda=longitude*Math.PI/180,tilt=-12*Math.PI/180;
    const x=104*Math.cos(phi)*Math.sin(lambda),y=-104*Math.sin(phi);
    return {x:250+x*Math.cos(tilt)-y*Math.sin(tilt),y:181+x*Math.sin(tilt)+y*Math.cos(tilt)};
  };
  const marker=project(lat,lon),farSide=valid&&Math.cos(lon*Math.PI/180)<0;
  const meridian=(angle:number)=>Array.from({length:37},(_,i)=>{const p=project(-90+i*5,angle);return `${i?'L':'M'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`}).join(' ');
  const parallel=(angle:number)=>Array.from({length:37},(_,i)=>{const p=project(angle,-90+i*5);return `${i?'L':'M'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`}).join(' ');
  return <div className="observation-preview">
    <div className="preview-topline"><span><Icon name="location" size={15}/> Observation preview</span><span className="preview-state">Input only</span></div>
    <div className="coordinate-canvas">
      <svg viewBox="0 0 620 345" role="img" aria-label="Unsaved coordinate preview">
        <defs><pattern id="observation-grid" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".75" className="orb-grid"/></pattern>
          <radialGradient id="orbital-halo"><stop stopColor="var(--accent)" stopOpacity=".13"/><stop offset=".7" stopColor="var(--secondary)" stopOpacity=".06"/><stop offset="1" stopColor="var(--canvas)" stopOpacity="0"/></radialGradient>
        </defs>
        <rect width="620" height="345" fill="url(#observation-grid)"/>
        <circle cx="250" cy="181" r="175" fill="url(#orbital-halo)"/>
        <path d="M250 35v290M40 181h510" className="orb-crosshair"/>
        <ellipse cx="250" cy="181" rx="192" ry="65" transform="rotate(-28 250 181)" className="orb-ring"/>
        <ellipse cx="250" cy="181" rx="164" ry="85" transform="rotate(35 250 181)" className="orb-ring-fine"/>
        <circle cx="250" cy="181" r="104" className="orb-wire"/>
        {[-75,-45,-15,15,45,75].map(angle=><path key={`m${angle}`} d={meridian(angle)} className="orb-wire"/>)}
        {[-60,-30,0,30,60].map(angle=><path key={`p${angle}`} d={parallel(angle)} className="orb-wire"/>)}
        {valid&&<><circle cx={marker.x} cy={marker.y} r="19" className="orb-point-halo"/>
          <circle cx={marker.x} cy={marker.y} r="6.5" className="orb-point" fillOpacity={farSide ? .4 : 1}/>
          {farSide&&<circle cx={marker.x} cy={marker.y} r="11" className="orb-callout" strokeDasharray="2 3"/>}
          <path d={`M${marker.x+10} ${marker.y-10} 417 93H571`} className="orb-callout"/>
          <text x="427" y="77" className="preview-vehicle">{vehicle?vehicle.slice(0,16):'Unnamed input'}</text>
          <text x="427" y="112">{farSide?'FAR HEMISPHERE':'INPUT POSITION'}</text></>}
        <text x="25" y="28">POSITION STUDY</text><text x="595" y="28" textAnchor="end">SPATIAL / V1</text>
        <text x="25" y="324">{valid?coordinate(lat,'N','S'):'AWAITING COORDINATES'}</text>
        <text x="595" y="324" textAnchor="end">SCHEMATIC / NO BASEMAP</text>
      </svg>
    </div>
    <div className="preview-reading"><div><span>Latitude</span><strong>{valid?coordinate(lat,'N','S'):'—'}</strong></div><div><span>Longitude</span><strong>{valid?coordinate(lon,'E','W'):'—'}</strong></div></div>
    <div className="preview-telemetry"><span>ALT <strong>{Number.isFinite(alt)&&altitude!==''?`${alt} m`:'—'}</strong></span><span>SPD <strong>{speed!==''&&Number.isFinite(Number(speed))?`${Number(speed)} m/s`:'—'}</strong></span></div>
    <div className="cell-note"><Icon name="layers" size={16}/><p>Quantized cells <code>{latCell??'—'} / {lonCell??'—'}</code><small>Original input values are saved with the generated ID.</small></p></div>
  </div>;
}
