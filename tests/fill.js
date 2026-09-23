const { chromium } = require('playwright'); const fs=require('fs'); const path=require('path');
(async()=>{const html='<!doctype html><html><head><meta charset="utf-8"></head><body>'+fs.readFileSync('dist/gabarits-vitrail.html','utf8')+'</body></html>';
fs.writeFileSync('tests/page.html',html);const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1440,height:900},acceptDownloads:true}); const p=await ctx.newPage();
const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+path.resolve('tests/page.html')); await p.waitForTimeout(600);
await p.setInputFiles('#dxfInput','tests/fixtures/une_piece.dxf'); await p.waitForTimeout(500);
await p.selectOption('#mode','fill'); await p.waitForTimeout(200);
console.log('btn',await p.textContent('#runNest'));
await p.click('#runNest'); await p.waitForFunction(()=>!document.getElementById('runNest').disabled,{timeout:60000}); await p.waitForTimeout(300);
console.log(await p.textContent('#nestMsgs')); await p.screenshot({path:'tests/out/f1.png'});
const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#expZip')]); await dl.saveAs('tests/out/fill.zip');
// sample panel: select 3 pieces then fill
await p.goto('file://'+path.resolve('tests/page.html')); await p.waitForTimeout(600);
await p.selectOption('#mode','fill'); await p.evaluate(()=>{document.querySelectorAll('#pieceRows tr')[0].click();});
await p.click('#runNest'); await p.waitForFunction(()=>!document.getElementById('runNest').disabled); await p.waitForTimeout(300);
console.log(await p.textContent('#nestMsgs')); console.log('errors',errs); await b.close();})();
