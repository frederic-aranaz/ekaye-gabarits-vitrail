const VC=require('../src/core.js'); const fs=require('fs');
VC.font=JSON.parse(fs.readFileSync(__dirname+'/../src/font.json'));
const r=VC.loadPieces(fs.readFileSync(__dirname+'/fixtures/panneau_mm.dxf','utf8'),{});
const P=r.pieces; VC.numberPieces(P,{zones:3});
const glasses=['V1','V2','V3','B12'];
P.forEach((p,i)=>{p.glass=glasses[i%4]; p.grain= i%2? 0 : (i%4? 90:null);});
const ann=P.map(p=>VC.annotate(p,{textH:10,minH:4,glassCode:p=>p.glass,grainDeg:p=>p.grain}));
console.log('fits',ann.filter(a=>a.fits).length,'/',ann.length, 'sizes',ann.map(a=>a.h.toFixed(1)).join(' '));
function svg(w,h,groups,scale){ let s=`<svg xmlns="http://www.w3.org/2000/svg" width="${w*scale}" height="${h*scale}" viewBox="0 ${-h} ${w} ${h}"><rect x="0" y="${-h}" width="${w}" height="${h}" fill="white"/><g transform="scale(1,-1)">`;
 for(const g of groups) for(const p of g.paths) s+=`<path d="M${p.pts.map(q=>q[0].toFixed(2)+' '+q[1].toFixed(2)).join('L')}${p.closed?'Z':''}" fill="none" stroke="${g.color}" stroke-width="${g.sw}"/>`;
 return s+'</g></svg>';}
const cut=[],pen=[];
P.forEach((p,i)=>{ [p.outer,...p.holes].forEach(rg=>cut.push({pts:rg,closed:true})); ann[i].paths.forEach(pl=>pen.push({pts:pl,closed:false}));});
fs.writeFileSync(__dirname+'/out/panel.svg',svg(640,2520,[{paths:cut,color:'#c00',sw:1},{paths:pen,color:'#00c',sw:0.8}],0.4));
// nesting
const t0=Date.now();
const items=P.map((p,i)=>({id:i,rings:[p.outer,...p.holes]}));
const nres=VC.nest(items,{W:600,L:1420,margin:10,spacing:3,res:2,rotations:[0,90,180,270]});
console.log('nest ms',Date.now()-t0,'sheets',nres.sheets.length,nres.sheets.map(s=>s.placements.length+' pcs '+s.usedLength.toFixed(0)+'mm'),'tooBig',nres.tooBig);
nres.sheets.forEach((s,k)=>{
  const c=[],pn=[];
  for(const pl of s.placements){const p=P[pl.id]; [p.outer,...p.holes].forEach(rg=>c.push({pts:VC.xform(rg,pl),closed:true})); ann[pl.id].paths.forEach(q=>pn.push({pts:VC.xform(q,pl),closed:false}));}
  fs.writeFileSync(__dirname+`/out/sheet${k+1}.svg`,svg(600,1420,[{paths:[{pts:[[0,0],[600,0],[600,1420],[0,1420]],closed:true}],color:'#999',sw:1},{paths:c,color:'#c00',sw:1},{paths:pn,color:'#00c',sw:0.8}],0.6));
  fs.writeFileSync(__dirname+`/out/sheet${k+1}.dxf`,VC.writeDXF([{name:'DECOUPE',color:1,paths:c},{name:'STYLO',color:5,paths:pn}]));
  // overlap check using raster at 0.5mm
});
module.exports={P,nres};
