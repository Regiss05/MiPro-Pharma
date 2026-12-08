// Illustration de la page de connexion : pharmacie, gélules, comprimés, plaquette et flacon.
// Dessinée en SVG (aucune image externe) ; les couleurs suivent le thème choisi (variables CSS).
const Capsule=({x,y,len=96,r=19,rot=0,a="au-ac",b="au-wh",d=0})=>
  <g transform={`translate(${x} ${y}) rotate(${rot})`}><g className="au-float" style={{animationDelay:d+"s"}}>
    <rect x={-len/2} y={-r} width={len/2+1} height={2*r} rx={r} className={a}/><rect x={-1} y={-r} width={len/2+1} height={2*r} rx={r} className={b}/>
    <rect x={-len/2+8} y={-r+6} width={len-16} height={5} rx={2.5} fill="#fff" opacity=".35"/></g></g>;
const Tablet=({x,y,r=26,rot=0,d=0,cls="au-wh"})=>
  <g transform={`translate(${x} ${y}) rotate(${rot})`}><g className="au-float" style={{animationDelay:d+"s"}}>
    <circle r={r} className={cls}/><circle r={r} fill="none" stroke="#000" strokeOpacity=".08" strokeWidth="3"/><rect x={-r+5} y={-1.5} width={2*r-10} height={3} rx={1.5} fill="#000" opacity=".14"/><path d={`M${-r*.55} ${-r*.55}a${r*.8} ${r*.8} 0 0 1 ${r*.5} ${-r*.2}`} stroke="#fff" strokeWidth="3" fill="none" opacity=".6" strokeLinecap="round"/></g></g>;
const Blister=({x,y,rot=0,d=0})=>
  <g transform={`translate(${x} ${y}) rotate(${rot})`}><g className="au-float" style={{animationDelay:d+"s"}}>
    <rect x="-70" y="-44" width="140" height="88" rx="12" fill="#f6f8f8"/><rect x="-70" y="-44" width="140" height="88" rx="12" fill="none" stroke="#000" strokeOpacity=".07"/>
    {[0,1].map(r=>[0,1,2,3].map(c=><g key={r+"-"+c}><circle cx={-45+c*30} cy={-20+r*40} r="12" fill="#e4eaea"/><circle cx={-45+c*30} cy={-21+r*40} r="9" className="au-ac"/><circle cx={-48+c*30} cy={-25+r*40} r="3" fill="#fff" opacity=".6"/></g>))}</g></g>;
const MedBottle=({x,y,rot=0,d=0})=>
  <g transform={`translate(${x} ${y}) rotate(${rot})`}><g className="au-float" style={{animationDelay:d+"s"}}>
    <rect x="-36" y="-62" width="72" height="128" rx="14" fill="#e48a2b"/><rect x="-36" y="-62" width="22" height="128" rx="11" fill="#fff" opacity=".18"/>
    <rect x="-30" y="-86" width="60" height="30" rx="8" fill="#f6f8f8"/><rect x="-30" y="-70" width="60" height="5" fill="#000" opacity=".08"/>
    <rect x="-28" y="-30" width="56" height="62" rx="6" fill="#fff"/><rect x="-20" y="-22" width="14" height="14" rx="3" className="au-ac"/><path d="M-13-19v8M-17-15h8" stroke="#fff" strokeWidth="2.4" strokeLinecap="round"/>
    <rect x="-1" y="-20" width="20" height="4" rx="2" fill="#9aa5a8"/><rect x="-20" y="2" width="40" height="4" rx="2" fill="#c3cccd"/><rect x="-20" y="12" width="28" height="4" rx="2" fill="#c3cccd"/></g></g>;
const Dropper=({x,y,rot=0,d=0})=>
  <g transform={`translate(${x} ${y}) rotate(${rot})`}><g className="au-float" style={{animationDelay:d+"s"}}>
    <rect x="-24" y="-30" width="48" height="76" rx="12" fill="#2b8f87" opacity=".95" className="au-acd"/><rect x="-14" y="-44" width="28" height="18" rx="5" fill="#f6f8f8"/>
    <path d="M-9-44v-22a9 9 0 0 1 18 0v22z" fill="#1d2025"/><rect x="-16" y="-10" width="32" height="30" rx="4" fill="#fff"/><path d="M-3-4h6v6h6v6h-6v6h-6v-6h-6v-6h6z" className="au-ac"/></g></g>;
const Plus=({x,y,s=10,o=.5})=><path d={`M${x-s} ${y}h${2*s}M${x} ${y-s}v${2*s}`} stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity={o}/>;
const Bot=({x,y,h,c})=><g><rect x={x} y={y-h} width="16" height={h} rx="4" fill={c}/><rect x={x+4} y={y-h-6} width="8" height="7" rx="2" fill="#fff" opacity=".9"/><rect x={x+2} y={y-h/2-6} width="12" height="12" rx="2" fill="#fff" opacity=".85"/></g>;
export function AuthArt(){
  return <svg className="au-svg" viewBox="-20 255 680 585" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">
    <circle cx="500" cy="380" r="150" className="au-ac" opacity=".16"/><circle cx="60" cy="560" r="110" className="au-ac" opacity=".12"/>
    <path className="au-ecg" d="M-300 372H150l16-34 22 70 20-96 18 60h60l16-24 14 24H940" fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>
    <Plus x={70} y={250} o={.45}/><Plus x={580} y={410} s={8}/><Plus x={300} y={300} s={7} o={.35}/><Plus x={600} y={600} s={9} o={.3}/>
    {/* objets flottants */}
    <Capsule x={118} y={430} rot={-28} a="au-ac" b="au-wh" d={0}/><Capsule x={540} y={300} rot={32} a="au-wh" b="au-acd" d={1.4} len={88} r={17}/>
    <Capsule x={470} y={470} rot={-12} a="au-acd" b="au-wh" d={.7} len={70} r={14}/><Tablet x={70} y={360} r={22} rot={20} d={.4}/><Tablet x={590} y={480} r={28} rot={-15} d={1.1} cls="au-ac"/>
    <Tablet x={250} y={420} r={17} rot={10} d={2}/><Blister x={500} y={375} rot={-9} d={.9}/><MedBottle x={130} y={340} rot={-8} d={.2}/><Dropper x={590} y={335} rot={14} d={1.7}/>
    {/* pharmacie */}
    <g transform="translate(100 470)">
      <ellipse cx="220" cy="332" rx="270" ry="14" fill="#000" opacity=".25"/>
      <rect x="0" y="96" width="440" height="236" rx="14" fill="#dfe8e7"/><rect x="0" y="96" width="440" height="236" rx="14" fill="none" stroke="#000" strokeOpacity=".06"/>
      <rect x="-12" y="24" width="464" height="64" rx="14" fill="#fff"/><rect x="-12" y="78" width="464" height="10" fill="#000" opacity=".06"/>
      <circle cx="40" cy="56" r="22" className="au-ac"/><path d="M40 44v24M28 56h24" stroke="#fff" strokeWidth="7" strokeLinecap="round"/>
      <text x="76" y="68" className="au-sign">PHARMACIE</text><text x="338" y="63" className="au-sign2">24H · 7J</text>
      {Array.from({length:8}).map((_,i)=><g key={i}><rect x={i*55} y="88" width="55" height="30" className={i%2?"au-wh":"au-ac"}/><path d={`M${i*55} 118a27.5 22 0 0 0 55 0z`} className={i%2?"au-wh":"au-ac"}/></g>)}
      <rect x="0" y="118" width="440" height="14" fill="#000" opacity=".07"/>
      <g><rect x="26" y="156" width="150" height="132" rx="10" fill="#dcecea"/><rect x="26" y="156" width="150" height="132" rx="10" fill="none" stroke="#fff" strokeWidth="5"/>
        <rect x="32" y="204" width="138" height="4" fill="#fff"/><rect x="32" y="250" width="138" height="4" fill="#fff"/>
        <Bot x={42} y={204} h={32} c="#e48a2b"/><Bot x={64} y={204} h={26} c="#2b8f87"/><Bot x={86} y={204} h={34} c="#7a8fe0"/><Bot x={108} y={204} h={24} c="#e48a2b"/><Bot x={130} y={204} h={30} c="#2b8f87"/>
        <Bot x={46} y={250} h={34} c="#2b8f87"/><Bot x={70} y={250} h={28} c="#e48a2b"/><Bot x={94} y={250} h={36} c="#7a8fe0"/><Bot x={118} y={250} h={26} c="#2b8f87"/><Bot x={140} y={250} h={32} c="#e48a2b"/>
        <rect x="34" y="164" width="36" height="6" rx="3" fill="#fff" opacity=".7"/></g>
      <g><rect x="264" y="156" width="150" height="132" rx="10" fill="#dcecea"/><rect x="264" y="156" width="150" height="132" rx="10" fill="none" stroke="#fff" strokeWidth="5"/>
        <rect x="270" y="204" width="138" height="4" fill="#fff"/><rect x="270" y="250" width="138" height="4" fill="#fff"/>
        <Bot x={280} y={204} h={30} c="#7a8fe0"/><Bot x={304} y={204} h={34} c="#e48a2b"/><Bot x={328} y={204} h={26} c="#2b8f87"/><Bot x={352} y={204} h={32} c="#7a8fe0"/><Bot x={376} y={204} h={24} c="#e48a2b"/>
        <Bot x={284} y={250} h={28} c="#2b8f87"/><Bot x={308} y={250} h={36} c="#7a8fe0"/><Bot x={332} y={250} h={30} c="#e48a2b"/><Bot x={356} y={250} h={34} c="#2b8f87"/><Bot x={380} y={250} h={26} c="#7a8fe0"/>
        <rect x="372" y="164" width="36" height="6" rx="3" fill="#fff" opacity=".7"/></g>
      <rect x="190" y="150" width="60" height="182" rx="8" className="au-acd"/><rect x="196" y="156" width="48" height="176" rx="5" fill="#cfe6e3"/><rect x="219" y="156" width="2" height="176" fill="#fff" opacity=".8"/>
      <circle cx="212" cy="246" r="3.4" className="au-acd"/><circle cx="228" cy="246" r="3.4" className="au-acd"/><rect x="204" y="166" width="32" height="12" rx="6" fill="#fff"/><text x="220" y="175.4" textAnchor="middle" className="au-open">OUVERT</text>
      <rect x="-40" y="332" width="520" height="16" rx="4" fill="#fff" opacity=".14"/><rect x="180" y="332" width="80" height="9" fill="#fff" opacity=".18"/>
      <g><ellipse cx="-14" cy="318" rx="10" ry="26" fill="#2b8f87" transform="rotate(-18 -14 318)"/><ellipse cx="2" cy="320" rx="9" ry="24" fill="#3aa89d" transform="rotate(14 2 320)"/><rect x="-22" y="324" width="34" height="22" rx="5" fill="#e48a2b"/></g>
      <g><ellipse cx="454" cy="318" rx="10" ry="26" fill="#2b8f87" transform="rotate(18 454 318)"/><ellipse cx="438" cy="320" rx="9" ry="24" fill="#3aa89d" transform="rotate(-14 438 320)"/><rect x="430" y="324" width="34" height="22" rx="5" fill="#e48a2b"/></g>
    </g>
    {/* croix de pharmacie */}
    <g transform="translate(548 468)"><g className="au-float" style={{animationDelay:"1s"}}><rect x="-8" y="30" width="16" height="70" rx="4" fill="#cfd6d6"/><rect x="-34" y="-34" width="68" height="68" rx="14" fill="#fff"/><path d="M0-22v44M-22 0h44" className="au-acs" strokeWidth="16" strokeLinecap="round"/></g></g>
  </svg>}