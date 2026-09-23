const { chromium } = require('playwright'); const fs=require('fs'); const path=require('path');
(async()=>{
  const html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>'+fs.readFileSync('dist/gabarits-vitrail.html','utf8')+'</body></html>';
  fs.writeFileSync('tests/page.html',html);
  const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1440,height:900},acceptDownloads:true}); const p=await ctx.newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
  await p.goto('file://'+path.resolve('tests/page.html')); await p.waitForTimeout(1200);
  await p.screenshot({path:'tests/out/s1.png'});
  // run nest on sample
  await p.click('#runNest'); await p.waitForFunction(()=>!document.getElementById('runNest').disabled,{timeout:30000}); await p.waitForTimeout(400);
  await p.screenshot({path:'tests/out/s2.png'});
  // load big panel
  await p.setInputFiles('#dxfInput','tests/fixtures/panneau_cm.dxf'); await p.waitForTimeout(800);
  console.log('dims',await p.textContent('#dims'),'pieces',await p.textContent('#pieceCount'));
  await p.selectOption('#zones','3'); await p.waitForTimeout(300);
  await p.click('#addGlass'); await p.click('#addGlass'); await p.waitForTimeout(200);
  // select all -> glass V1 grain vertical
  await p.click('#selAll'); await p.selectOption('#selGlass','V1'); await p.selectOption('#selGrain','0'); await p.click('#applySel'); await p.waitForTimeout(300);
  // click a piece in the viewport to select
  const box=await p.locator('#viewport').boundingBox(); await p.mouse.click(box.x+box.width/2,box.y+box.height/2); await p.waitForTimeout(200);
  console.log('sel after click',await p.textContent('#selCount'));
  await p.click('#runNest'); await p.waitForFunction(()=>!document.getElementById('runNest').disabled,{timeout:60000}); await p.waitForTimeout(400);
  console.log('nest msg',await p.textContent('#nestMsgs'));
  await p.screenshot({path:'tests/out/s3.png'});
  const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#expZip')]); await dl.saveAs('tests/out/out.zip');
  const [dl2]=await Promise.all([p.waitForEvent('download'),p.click('#expPdf')]); await dl2.saveAs('tests/out/out.pdf');
  const [dl3]=await Promise.all([p.waitForEvent('download'),p.click('#saveProject')]); await dl3.saveAs('tests/out/out.json');
  // reload project
  await p.setInputFiles('#projInput','tests/out/out.json'); await p.waitForTimeout(800);
  console.log('after project reload pieces',await p.textContent('#pieceCount'),'summary',(await p.textContent('#glassSummary')).slice(0,80));
  // mobile
  await p.setViewportSize({width:400,height:850}); await p.waitForTimeout(400); await p.screenshot({path:'tests/out/s4.png'});
  // dark
  await p.emulateMedia({colorScheme:'dark'}); await p.setViewportSize({width:1440,height:900}); await p.click('#tabPanel'); await p.waitForTimeout(300); await p.screenshot({path:'tests/out/s5.png'});
  console.log('errors',errs); await b.close();
})();
