const VC=require('../src/core.js'); const fs=require('fs');
VC.font=JSON.parse(fs.readFileSync(__dirname+'/../src/font.json'));
for (const f of ['panneau_mm.dxf','panneau_cm.dxf','courbes.dxf','courbes2.dxf']){
  const t0=Date.now();
  const r=VC.loadPieces(fs.readFileSync(__dirname+'/fixtures/'+f,'utf8'),{});
  VC.numberPieces(r.pieces,{zones: f.startsWith('panneau')?3:1});
  const bb=VC.bbox(r.pieces.flatMap(p=>p.outer));
  console.log(f,'pieces',r.pieces.length,'open',r.openChains.length,'skipped',JSON.stringify(r.skipped),'frame',r.frameDetected,'bbox',(bb.x1-bb.x0).toFixed(1),(bb.y1-bb.y0).toFixed(1),'holes',r.pieces.filter(p=>p.holes.length).length, Date.now()-t0,'ms');
  if(!f.startsWith('panneau')) r.pieces.forEach(p=>console.log('  ',p.num,p.area.toFixed(1),p.outer.length));
}
