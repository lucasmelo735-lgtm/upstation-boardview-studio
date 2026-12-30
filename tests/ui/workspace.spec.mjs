import { test, expect } from '@playwright/test';
import { _electron as electron } from 'playwright';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { syntheticBoard, syntheticPdf, multipagePdf, syntheticNetBoard } from '../fixtures.mjs';
import { zipFixture, rar5 } from '../archive-fixtures.mjs';



const hash = createHash('sha256').update(syntheticBoard).digest('hex');
const file = (name, buffer, mimeType = 'application/octet-stream') => ({ name, buffer, mimeType });
const json = (name, data) => file(name, Buffer.from(JSON.stringify(data)), 'application/json');
async function pdfMenuAction(page,selector){
 const item=page.locator(selector);
 const summary=page.locator('#pdf-panel .pdf-extra-tools summary');
 if(!await item.isVisible())await summary.click();
 await item.click();
}
async function openPdfSearch(page){
 if(!await page.locator('#pdf-query').isVisible())await page.locator('#pdf-search-toggle').click();
 await expect(page.locator('#pdf-query')).toBeVisible();
}



async function openSettings(page){
 if(!await page.locator('#board-options').isVisible())await page.locator('#board-settings').click();
}
async function openAppearance(page){
 await openSettings(page);
 await page.getByRole('button',{name:'Aparência',exact:true}).click();
}
async function chooseInspectorMode(page,mode){
 await openSettings(page);
 await page.getByLabel('Modo do painel da placa').selectOption(mode);
 await page.locator('#close-settings').click();
}
async function chooseWorkspace(page,mode){
 await page.locator('[data-workspace-mode="'+mode+'"]').click();
}
async function openSecondaryInspector(page,label){
 await page.locator('#studio-more summary').click();
 await page.getByRole('button',{name:label,exact:true}).click();
}

async function openTechnicalSettings(page,legacy=false){
 await page.locator('#tab-diagnostic').click();
 const settings=page.locator('#technical-settings');
 if(!await settings.isVisible()){await openSettings(page);await page.getByRole('button',{name:'Gerenciar dados técnicos',exact:true}).click();}
 if(legacy&&!await settings.locator('details').filter({has:page.getByText('Registros e roteiros anteriores',{exact:true})}).evaluate(d=>d.open))await settings.getByText('Registros e roteiros anteriores',{exact:true}).click();
 return settings;
}
async function closeTechnicalSettings(page){
 const settings=page.locator('#technical-settings');if(await settings.isVisible())await settings.getByRole('button',{name:'Fechar',exact:true}).click();
}

async function bench(page) {
  await page.locator('#file').setInputFiles(file('synthetic.bdv', syntheticBoard));
  await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
  await page.locator('#search').fill('R1.1');
  await page.locator('#results button').first().click();
  await page.locator('#tab-measurements').click();
  await page.locator('#value').fill('3.3');
  await page.locator('#save').click();
  await expect(page.locator('#history')).toContainText('3.3 V');
  await page.getByLabel('Filtrar medições').selectOption('references');
  await expect(page.locator('#history')).not.toContainText('3.3 V');
  await page.getByLabel('Filtrar medições').selectOption('selection');
  await expect(page.locator('#history')).toContainText('3.3 V');
  await page.getByLabel('Filtrar medições').selectOption('all');
  await page.locator('#mapping-input').setInputFiles(json('map.json', {
    board: { sha256: hash }, components: { R1: 'Alias de bancada' },
  }));
  await page.locator('#search').fill('Alias de bancada');
  await expect(page.locator('#results')).toContainText('R1');
  await page.locator('#import').setInputFiles(json('route.json', {
    board: { sha256: hash }, requests: [{ net: 'GND', instruction: 'Conferir referência', condition: 'Standby' }],
  }));
  await expect(page.locator('#requests')).toContainText('Conferir referência');
  await chooseWorkspace(page,'pdf');
  await expect(page.locator('#viewport')).toBeHidden();
  await page.locator('#pdf-files').setInputFiles(file('synthetic.pdf', syntheticPdf(), 'application/pdf'));
  await expect(page.locator('#pdf-status')).toHaveText('synthetic.pdf');
  if(await page.locator('#pdf-associate').textContent()==='Vincular PDF à placa')await pdfMenuAction(page,'#pdf-associate');
  await expect(page.locator('#pdf-association')).toHaveText('PDF vinculado à placa atual');
  await expect.poll(() => page.locator('#pdf-pages .page canvas').first().evaluate(canvas => canvas.width)).toBeGreaterThan(100);
  await expect(page.locator('#pdf-pages .textLayer span').first()).toContainText('R1 VCC GND');
  await openPdfSearch(page);await page.locator('#pdf-query').fill('VCC');
  await page.locator('#pdf-find').click();
  await expect(page.locator('#pdf-pages .highlight.selected')).toHaveText('VCC');
  // Selection no longer has invisible buttons covering the text layer.
  await page.getByRole('button', { name: 'Localizar no boardview', exact: true }).click();
  await expect(page.locator('#selection')).toContainText('VCC');
  await pdfMenuAction(page,'#pdf-notes-toggle');
  await page.getByRole('button', { name: 'Adicionar marcador / nota nesta página' }).click();
  await page.locator('dialog[open] input').fill('Nota sintética');
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(page.locator('#pdf-notes')).toContainText('Nota sintética');
}

async function recovered(page) {
  await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
  await expect(page.locator('#history')).toContainText('3.3 V');
  await expect(page.locator('#requests')).toContainText('Conferir referência');
  await expect(page.locator('#pdf-status')).toHaveText('synthetic.pdf');
  await pdfMenuAction(page,'#pdf-notes-toggle');
  await expect(page.locator('#pdf-notes')).toContainText('Nota sintética');
}

test('Chromium offline workspace, measurements, aliases, routes, PDF search and recovery', async ({ page }) => {
  await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:8127/') ? route.continue() : route.abort());
  await page.setViewportSize({ width: 1000, height: 768 });
  await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
  await page.getByRole('button',{name:'Biblioteca',exact:true}).click();
  await expect(page.locator('#library-panel [data-role="status"]')).toContainText('versão desktop');
  await page.locator('#library-panel [data-action="close"]').click();
  await chooseWorkspace(page,'both');
  await expect(page.locator('#search')).toBeVisible();
  await page.getByRole('button', { name: 'Painéis da placa' }).click();
  await expect(page.locator('aside.right')).toBeHidden();
  await expect(page.locator('#search')).toBeVisible();
  await page.getByRole('button', { name: 'Painéis da placa' }).click();
  await bench(page);
  await page.reload();
  await recovered(page);
});

test('desktop renderer, isolated bridge and persistence across restarts', async ({}, testInfo) => {
  test.skip(process.env.UPSTATION_SKIP_ELECTRON === '1', 'O ambiente não permite iniciar Electron');
  const profile = testInfo.outputPath('profile');
  const sources = testInfo.outputPath('synthetic-materials');
  await mkdir(sources, { recursive: true });
  await writeFile(join(sources, 'EDM-044-synthetic.bdv'), syntheticBoard);
  await writeFile(join(sources, 'synthetic.pdf'), syntheticPdf());
  const executablePath = process.env.UPSTATION_TEST_EXECUTABLE;
  const launch = () => electron.launch({
    executablePath: executablePath ? resolve(executablePath) : undefined,
    args: [...(executablePath ? [] : ['.']), '--user-data-dir=' + profile],
  });
  let app = await launch();
  try {
    const page = await app.firstWindow();
    expect(await app.evaluate(({app})=>app.getVersion())).toBe('0.5.18');
    await expect(page.locator('.brand small')).toHaveText('UPStation Games · v0.5.18');
    await expect(page.locator('#filename')).toHaveText('Nenhuma placa aberta');
    expect(await page.evaluate(() => typeof window.require)).toBe('undefined');
    expect(await page.evaluate(() => window.upstationLibrary.listSources())).toEqual([]);
    await app.evaluate(({ dialog }, source) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [source] });
    }, sources);
    await page.getByRole('button', { name: 'Biblioteca', exact: true }).click();
    await page.getByText('Gerenciar acervo',{exact:true}).click();
    await page.getByRole('button', { name: 'Selecionar / alterar pasta da biblioteca' }).click();
    await expect(page.locator('#library-panel [data-role="sources"]')).toContainText('synthetic-materials');
    if(!await page.locator('.library-management').evaluate(d=>d.open))await page.getByText('Gerenciar acervo',{exact:true}).click();
    await page.getByRole('button', { name: 'Atualizar catálogo' }).click();
    await page.locator('.library-scope-tabs').getByRole('button',{name:'Arquivos',exact:true}).click();
    await expect(page.locator('#library-panel [data-role="results"]')).toContainText('EDM-044-synthetic.bdv');
    await page.locator('#library-panel [data-role="results"] > div').filter({hasText:'EDM-044-synthetic.bdv'}).getByRole('button',{name:'Catalogar',exact:true}).click();
    const catalogDialog=page.locator('#library-panel dialog');
    await expect(catalogDialog).toBeVisible();
    await expect(catalogDialog.locator('input[name="boardCode"]')).toHaveAttribute('required','');
    for(const field of ['category','manufacturer','family','boardCode'])await expect(catalogDialog.locator('input[name="'+field+'"]')).toHaveAttribute('required','');
    for(const field of ['model','revision','observations'])await expect(catalogDialog.locator('input[name="'+field+'"]')).not.toHaveAttribute('required','');
    await catalogDialog.getByRole('button',{name:'Cancelar',exact:true}).click();
    await expect(catalogDialog).toHaveCount(0);

    await page.getByLabel('Pesquisar biblioteca').fill('VCC');
    await expect(page.locator('#library-panel [data-role="results"]')).toContainText('Pág. 1');
    await page.locator('#library-panel [data-role="results"] > div').filter({ hasText: 'Pág. 1' }).getByRole('button', { name: 'Abrir', exact: true }).click();
    await expect(page.locator('#pdf-status')).toHaveText('synthetic.pdf');
    await writeFile(join(sources,'Identificacao.json'),JSON.stringify({
      status:'confirmed',category:'Notebooks',manufacturer:'Example',model:'Synthetic',boardCode:'EDM-044',revision:'1',evidence:['synthetic'],
      documents:[{name:'EDM-044-synthetic.bdv',kind:'boardview',sha256:hash},{name:'synthetic.pdf',kind:'schematic',sha256:createHash('sha256').update(syntheticPdf()).digest('hex')}]
    }));
    await writeFile(join(sources,'Sequencia_Start.json'),JSON.stringify({version:1,kind:'start-sequence',title:'Start sintético',board:{sha256:hash},entries:[{instruction:'Conferir GND',net:'GND',status:'documented',evidence:['fixture']}]}));
    await page.getByRole('button', { name: 'Biblioteca', exact: true }).click();
    if(!await page.locator('.library-management').evaluate(d=>d.open))await page.getByText('Gerenciar acervo',{exact:true}).click();
    await page.getByRole('button', { name: 'Atualizar catálogo' }).click();
    await expect(page.locator('#library-panel [data-role="changes"]')).toContainText('0 novos');
    await page.getByLabel('Pesquisar biblioteca').fill('');
    await expect(page.getByRole('button',{name:'Abrir equipamento',exact:true}).first()).toBeVisible();
    await page.locator('.library-scope-tabs').getByRole('button',{name:'Pastas',exact:true}).click();
    await page.getByLabel('Pesquisar biblioteca').fill('EDM044');
    await expect(page.locator('#library-panel .equipment-card')).toHaveCount(1);
    await page.locator('#library-panel .equipment-card').getByRole('button',{name:'Abrir equipamento',exact:true}).click();
    await expect(page.locator('#filename')).toHaveText('EDM-044-synthetic.bdv');
    await page.locator('#tab-diagnostic').click();
    await openTechnicalSettings(page,true);
    await expect(page.getByText('Start sintético',{exact:true})).toBeVisible();
    await closeTechnicalSettings(page);
    await bench(page);
    await expect(page.locator('#pdf-status')).toHaveText('synthetic.pdf');
    // Restore a previous measurement version and confirm both storage layers agree.
    await chooseWorkspace(page,'both');
    await page.locator('#search').fill('R1.1');
    await page.locator('#results button').first().click();
    await expect.poll(()=>page.evaluate(async hash=>(await window.upstationLibrary.readRecord(hash,'measurements'))?.measurements?.length,hash)).toBe(1);
    await page.locator('#tab-measurements').click();
  await page.locator('#value').fill('4.4');
    await page.locator('#save').click();
    await expect(page.locator('#history')).toContainText('4.4 V');
    await expect.poll(()=>page.evaluate(async hash=>(await window.upstationLibrary.readRecord(hash,'measurements'))?.measurements?.length,hash)).toBe(2);
    await page.locator('#tab-diagnostic').click();
    await openTechnicalSettings(page);
    await page.getByRole('button',{name:'Backup técnico',exact:true}).click();
    await page.getByRole('button',{name:'Consultar versões locais',exact:true}).click();
    const recovery=page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'Backups locais da placa'})});
    await expect(recovery.locator('pre')).toContainText('3.3');
    page.once('dialog',dialog=>dialog.accept());
    await recovery.getByRole('button',{name:'Restaurar esta versão'}).click();
    await expect(recovery).toContainText('Versão restaurada.');
    await recovery.getByRole('button',{name:'Fechar',exact:true}).click();
    await page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'Backup e restauração'})}).getByRole('button',{name:'Fechar',exact:true}).click();
    await closeTechnicalSettings(page);
    await expect(page.locator('#history')).not.toContainText('4.4 V');
    await expect(page.locator('#history')).toContainText('3.3 V');
    await expect.poll(()=>page.evaluate(async hash=>(await window.upstationLibrary.readRecord(hash,'measurements'))?.measurements?.length,hash)).toBe(1);
    await chooseWorkspace(page,'pdf');
    page.on('pageerror',error=>console.log('PDF renderer error:',error.message));
    page.on('console',message=>{if(message.type()==='error')console.log('PDF console:',message.text());});
    await app.evaluate(({app})=>{app.on('web-contents-created',(_,contents)=>console.log('PDF web contents created',contents.id));});
    const detachedPromise=app.waitForEvent('window').catch(async error=>{
      console.log('PDF status:',await page.locator('#pdf-status').textContent());
      console.log('Electron windows:',await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().map(w=>w.webContents.getURL())));
      throw error;
    });
    await pdfMenuAction(page,'#pdf-detach');
    const detached=await detachedPromise;
    await expect(detached.locator('#pdf-status')).toHaveText('synthetic.pdf');
    expect(await detached.evaluate(()=>typeof window.require)).toBe('undefined');
    expect(await detached.evaluate(()=>typeof window.upstationLibrary)).toBe('undefined');
    expect(await detached.evaluate(()=>window.opener===null)).toBe(true);
    expect(await detached.evaluate(()=>window.open('upstation://studio/index.html','_blank')===null)).toBe(true);
    expect(await page.evaluate(()=>window.open('upstation://studio/index.html','_blank')===null)).toBe(true);
    await expect(detached.locator('#pdf-pages .textLayer span').first()).toContainText('R1 VCC GND');
    await pdfMenuAction(detached,'#pdf-detach');
    await expect.poll(()=>detached.isClosed()).toBe(true);

    // A cancelled renderer navigation has no load completion event in Playwright.
    // Inspect the actual native WebContents and the cancelled event instead.
    const secondWindow=app.waitForEvent('window');
    await pdfMenuAction(page,'#pdf-detach');
    const second=await secondWindow;
    await expect(second.locator('#pdf-status')).toHaveText('synthetic.pdf');
    const secondUrl=second.url();
    const result=await app.evaluate(async({BrowserWindow},url)=>{
      const child=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL()===url);
      const contents=child.webContents;
      const attempted=new Promise(resolve=>{
        const timer=setTimeout(()=>resolve({observed:false,blocked:false}),3000);
        contents.once('will-navigate',event=>{clearTimeout(timer);resolve({observed:true,blocked:event.defaultPrevented});});
      });
      void contents.executeJavaScript("location.href='upstation://studio/index.html'").catch(()=>{});
      const navigation=await attempted;
      await new Promise(resolve=>setTimeout(resolve,100));
      return {...navigation,url:contents.getURL(),rendererUrl:await contents.executeJavaScript('location.href')};
    },secondUrl);
    expect(result).toEqual({observed:true,blocked:true,url:secondUrl,rendererUrl:secondUrl});
    await app.evaluate(({BrowserWindow},url)=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL()===url).close(),secondUrl);
    await expect.poll(()=>second.isClosed()).toBe(true);

    await app.close();
    app = await launch();
    await recovered(await app.firstWindow());
  } finally { await app.close(); }
});


test('board navigation anchors zoom, preserves camera on orientation and separates dragging from selection',async({page})=>{
  const {parseBoard}=await import('../../formats.js');
  const {worldToScreen,screenToWorld}=await import('../../navigation.js');
  await page.setViewportSize({width:1280,height:820});
  await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
  await page.locator('#file').setInputFiles(file('navigation-test.bdv',syntheticBoard));
  await expect(page.locator('#filename')).toHaveText('navigation-test.bdv');
  const c=page.locator('#board'),getView=()=>page.evaluate(hash=>JSON.parse(localStorage.getItem('upstation-bv:'+hash)||'{}').view,hash);
  const bounds=await c.boundingBox();const W=bounds.width,H=bounds.height;
  await expect.poll(async()=>Boolean(await getView())).toBe(true);
  const first=await getView(),cursor={x:W*.65,y:H*.4};
  const target=screenToWorld(cursor.x,cursor.y,{...first,W,H});
  await page.mouse.move(bounds.x+cursor.x,bounds.y+cursor.y);
  await page.mouse.wheel(0,-120);
  await expect.poll(async()=>(await getView()).zoom).toBeGreaterThan(first.zoom);
  const magnified=await getView(),anchored=worldToScreen(target,{...magnified,W,H});
  expect(Math.abs(anchored.x-cursor.x)).toBeLessThan(.5);
  expect(Math.abs(anchored.y-cursor.y)).toBeLessThan(.5);
  await page.locator('#rotate').click();
  await expect.poll(async()=>(await getView()).angle).toBe(90);
  const rotated=await getView();
  expect(rotated.zoom).toBeCloseTo(magnified.zoom,8);expect(rotated.cx).toBeCloseTo(magnified.cx,8);expect(rotated.cy).toBeCloseTo(magnified.cy,8);
  await page.locator('[data-side="BOTTOM"]').click();
  await expect.poll(async()=>(await getView()).side).toBe('BOTTOM');
  const bottom=await getView();
  expect(bottom.cx).toBeCloseTo(rotated.cx,8);expect(bottom.cy).toBeCloseTo(rotated.cy,8);expect(bottom.zoom).toBeCloseTo(rotated.zoom,8);
  await page.locator('[data-side="TOP"]').click();
  await c.focus();
  await page.keyboard.press('f');
  await expect(page.locator('#zoom-level')).toHaveText('100%');
  await page.mouse.move(bounds.x+W*.5,bounds.y+H*.5);
  await page.mouse.down({button:'right'});
  await page.mouse.move(bounds.x+W*.5+50,bounds.y+H*.5+40,{steps:8});
  await page.mouse.up({button:'right'});
  await expect(page.locator('#save')).toBeDisabled();
  await expect.poll(async()=>{const v=await getView();return Math.hypot(v.cx-bottom.cx,v.cy-bottom.cy);}).toBeGreaterThan(0);
  await c.focus();await page.keyboard.press('f');
  await expect.poll(async()=>{const v=await getView();return v.cx;}).toBeCloseTo(first.cx,5);
  const v=await getView(),board=parseBoard(syntheticBoard,'navigation-test.bdv');
  const pad=board.pins[0],p=worldToScreen(pad,{...v,W,H});
  await page.mouse.click(bounds.x+p.x,bounds.y+p.y);
  await expect(page.locator('#selection')).toContainText('pino 1');
  await expect(page.locator('#save')).toBeEnabled();
  // Even if right-click is exactly over a valid pad, it must never change selection.
  const before=await page.locator('#selection').textContent();
  const other=worldToScreen(board.pins[1],{...v,W,H});
  await page.mouse.click(bounds.x+other.x,bounds.y+other.y,{button:'right'});
  expect(await page.locator('#selection').textContent()).toBe(before);
});

for(const netLabel of ['PWM_FAN2','NC']){
test('net visualization isolates selected pin and navigates other faces: '+netLabel,async({page})=>{
  const {syntheticNetBoard:fixture}=await import('../fixtures.mjs');
  const syntheticNetBoard=Buffer.from(fixture.toString().replaceAll('PWM_FAN2',netLabel));
  const nc=netLabel==='NC';
  const {parseBoard}=await import('../../formats.js');
  const {worldToScreen}=await import('../../navigation.js');
  const {boardColors}=await import('../../visualization.js');
  const geometry=parseBoard(syntheticNetBoard,'net-visual.bdv');
  const fp=createHash('sha256').update(syntheticNetBoard).digest('hex');
  await page.setViewportSize({width:1600,height:1000});
  await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
  await page.locator('#file').setInputFiles(file('net-visual.bdv',syntheticNetBoard));
  await expect(page.locator('#filename')).toHaveText('net-visual.bdv');
  await page.locator('[data-side="TOP"]').click();
  await page.locator('#board-settings').click();
  await page.locator('#labels').uncheck();
  await page.locator('#pin-numbers').uncheck();
  await page.locator('#close-settings').click();
  await page.locator('#search').fill('UE1.27');
  await page.locator('#results button').first().click();
  await expect(page.locator('#selection')).toContainText('pino 27');
  await expect(page.locator('#logical-note')).toContainText(nc?'Ligações lógicas ocultas para NC':'não trilha física');
  await expect(page.locator('#netpoints')).toContainText('3 pads');
  await expect(page.locator('#netpoints .point-other-face')).toContainText('JFAN1');
  await page.locator('#tab-nets').click();
  await page.locator('#fit-net').click();
  const c=page.locator('#board'),readView=()=>page.evaluate(fp=>JSON.parse(localStorage.getItem('upstation-bv:'+fp)||'{}').view,fp);
  await expect.poll(async()=>Boolean((await readView())?.pointId)).toBe(true);
  await expect.poll(async()=>(await readView()).cx).toBeCloseTo(425,0);
  const {width:W,height:H}=await c.boundingBox();
  const view={...(await readView()),W,H};
  const at=p=>worldToScreen(p,view);
  const [selected,adjacent,other]=geometry.pins.map(at);
  const rgb=hex=>hex.slice(1).match(/../g).map(s=>parseInt(s,16));
  const closest=(p,col)=>c.evaluate((canvas,{p,col})=>{
    const ctx=canvas.getContext('2d'),x=Math.round(p.x*canvas.width/canvas.clientWidth),y=Math.round(p.y*canvas.height/canvas.clientHeight);
    const bytes=ctx.getImageData(x-1,y-1,3,3).data;
    let distance=Infinity;for(let i=0;i<bytes.length;i+=4)distance=Math.min(distance,Math.hypot(bytes[i]-col[0],bytes[i+1]-col[1],bytes[i+2]-col[2]));return distance;
  },{p,col:rgb(col)});
  await expect.poll(()=>closest(selected,boardColors.selected)).toBeLessThan(30);
  await expect.poll(()=>closest(adjacent,boardColors.neutral)).toBeLessThan(30);
  await expect.poll(()=>closest(other,boardColors.net)).toBeLessThan(30);
  const linkPixels=()=>c.evaluate((canvas,{a,b})=>{
    const ctx=canvas.getContext('2d'),sx=canvas.width/canvas.clientWidth,sy=canvas.height/canvas.clientHeight;
    let count=0;for(let t=.25;t<.75;t+=.005){const x=Math.round((a.x+(b.x-a.x)*t)*sx),y=Math.round((a.y+(b.y-a.y)*t)*sy);const px=ctx.getImageData(x-1,y-1,3,3).data;for(let i=0;i<px.length;i+=4)if(px[i+1]>100&&px[i+2]>90&&px[i+1]>px[i]+40)count++;}return count;
  },{a:selected,b:other});
  if(nc)await expect.poll(linkPixels).toBe(0);else await expect.poll(linkPixels).toBeGreaterThan(0);
  await page.locator('#board-settings').click();
  await page.locator('#link-mode').selectOption('netweb');
  await expect(page.locator('#logical-note')).toContainText(nc?'Ligações lógicas ocultas para NC':'Netweb');
  await page.locator('#link-mode').selectOption('constellation');
  await expect(page.locator('#logical-note')).toContainText(nc?'Ligações lógicas ocultas para NC':'Constellation');
  if(nc){await page.locator('#close-settings').click();await expect.poll(linkPixels).toBe(0);await page.locator('#board-settings').click();}
  await page.locator('#link-mode').selectOption('off');
  await page.locator('#close-settings').click();
  await expect.poll(linkPixels).toBe(0);
  await page.locator('#netpoints .point-other-face').click();
  await expect(page.locator('[data-side="BOTTOM"]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#selection')).toContainText('JFAN1');
});
}

test('component bodies are visible independently of pads and select components without choosing a net',async({page})=>{
  const {syntheticPackageBoard}=await import('../fixtures.mjs');
  const {parseBoard}=await import('../../formats.js');
  const {worldToScreen}=await import('../../navigation.js');
  const geometry=parseBoard(syntheticPackageBoard,'package.bdv');
  const fp=createHash('sha256').update(syntheticPackageBoard).digest('hex');
  await page.setViewportSize({width:1440,height:900});
  await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
  await page.locator('#file').setInputFiles(file('package.bdv',syntheticPackageBoard));
  await expect(page.locator('#filename')).toHaveText('package.bdv');
  await page.locator('#board-settings').click();
  await page.locator('#labels').uncheck();await page.locator('#pin-one').uncheck();
  await page.locator('#pin-numbers').uncheck();
  await page.locator('#close-settings').click();
  const c=page.locator('#board'),readView=()=>page.evaluate(fp=>JSON.parse(localStorage.getItem('upstation-bv:'+fp)||'{}').view,fp);
  await expect.poll(async()=>Boolean(await readView())).toBe(true);
  const box=await c.boundingBox(),view={...(await readView()),W:box.width,H:box.height},center=worldToScreen({x:500,y:500},view);
  const pixel=()=>c.evaluate((canvas,p)=>Array.from(canvas.getContext('2d').getImageData(Math.floor(p.x*canvas.width/canvas.clientWidth),Math.floor(p.y*canvas.height/canvas.clientHeight),1,1).data).slice(0,3),center);
  const {boardColors}=await import('../../visualization.js');
  const rgb=hex=>hex.slice(1).match(/../g).map(v=>parseInt(v,16));
  await openAppearance(page);
  await page.locator('[data-intensity=bodyOpacity]').fill('1');
  await page.getByRole('dialog',{name:'Aparência da placa'}).getByRole('button',{name:'Fechar',exact:true}).click();
  await expect.poll(pixel).toEqual(rgb('#20262c'));
  await openAppearance(page);
  await page.locator('summary').filter({hasText:'Cores por tipo de componente'}).click();
  await page.getByLabel('Colorir corpos por tipo').uncheck();
  await page.getByRole('dialog',{name:'Aparência da placa'}).getByRole('button',{name:'Fechar',exact:true}).click();
  await expect.poll(pixel).toEqual(rgb(boardColors.body));
  await page.locator('#board-settings').click();
  await page.locator('#bodies').uncheck();
  await page.locator('#close-settings').click();
  await expect.poll(async()=>{const value=JSON.stringify(await pixel());return [boardColors.background,boardColors.surface].some(col=>JSON.stringify(rgb(col))===value);}).toBe(true);
  await page.locator('#board-settings').click();
  await page.locator('#bodies').check();
  await page.locator('#close-settings').click();
  await page.mouse.click(box.x+center.x,box.y+center.y);
  await expect(page.locator('#selection')).toContainText('U6');
  await expect(page.locator('#selection')).toContainText('Corpo aproximado');
  await expect(page.locator('#save')).toBeDisabled();
  await expect(page.locator('#component-pads')).toContainText('16 pads');
  const pad=worldToScreen(geometry.pins[0],view);
  await page.mouse.click(box.x+pad.x,box.y+pad.y);
  await expect(page.locator('#selection')).toContainText('pino 1');
  await expect(page.locator('#save')).toBeEnabled();
});

test('visual settings drawer leaves canvas width unchanged and saves custom colors',async({page})=>{
 await page.setViewportSize({width:1280,height:820});
 await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
 const canvas=page.locator('#board'),menu=page.locator('#board-options');
 await expect(menu).toBeHidden();
 const width=(await canvas.boundingBox()).width;
 await page.locator('#board-settings').click();
 await expect(menu).toBeVisible();
 expect((await canvas.boundingBox()).width).toBeCloseTo(width,0);
 await openAppearance(page);
 await page.locator('#color-background').fill('#535353');
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('upstation-bv:colors')).background)).toBe('#535353');
 await page.getByRole('dialog',{name:'Aparência da placa'}).getByRole('button',{name:'Fechar',exact:true}).click();
 await page.reload();
 await expect(menu).toBeHidden();
 await openAppearance(page);
 await expect(page.locator('#color-background')).toHaveValue('#535353');
 await page.locator('#reset-colors').click();
 await expect(page.locator('#color-background')).toHaveValue('#292e34');
});

test('multiple board tabs, comparison, manual route progress and restoration',async({page})=>{
 const {syntheticNetBoard}=await import('../fixtures.mjs');
 await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
 await page.locator('#file').setInputFiles(file('first.bdv',syntheticBoard));
 await expect(page.locator('#filename')).toHaveText('first.bdv');
 await page.locator('#import').setInputFiles(json('route.json',{board:{sha256:hash},requests:[{net:'GND',instruction:'Verificar GND',stage:'standby'}]}));
 await expect(page.locator('#requests')).toContainText('Verificar GND');
 await openTechnicalSettings(page,true);
 await page.getByRole('button',{name:'Correto Verificar GND',exact:true}).click();
 await closeTechnicalSettings(page);
 await page.locator('#file').setInputFiles(file('second.bdv',syntheticNetBoard));
 await expect(page.locator('#filename')).toHaveText('second.bdv');
 await page.getByRole('button',{name:'Comparar placas',exact:true}).click();
 const compare=page.locator('.compare-dialog');
 await expect(compare.locator('canvas')).toHaveCount(2);
 await compare.getByPlaceholder('Referência, referência.pino ou NET original').fill('R1');
 await compare.getByRole('button',{name:'Localizar',exact:true}).click();
 await expect(compare).toContainText('R1.1');
 await compare.getByRole('button',{name:'Fechar',exact:true}).click();
 await page.locator('#board-tabs').getByRole('button',{name:'first.bdv',exact:true}).click();
 await expect(page.locator('#filename')).toHaveText('first.bdv');
 await openTechnicalSettings(page,true);
 await expect(page.getByRole('button',{name:'Correto Verificar GND',exact:true})).toHaveAttribute('aria-pressed','true');
 await closeTechnicalSettings(page);
 await expect.poll(()=>page.evaluate(async()=>{const db=await new Promise(resolve=>{const q=indexedDB.open('upstation-boardview',1);q.onsuccess=()=>resolve(q.result);});return await new Promise(resolve=>{const q=db.transaction('session').objectStore('session').get('tabs');q.onsuccess=()=>{resolve(q.result?.tabs?.length||0);db.close();};});})).toBe(2);
 await page.reload();
 await expect(page.locator('#board-tabs')).toContainText('first.bdv');
 await expect(page.locator('#board-tabs')).toContainText('second.bdv');
 await openTechnicalSettings(page,true);
 await expect(page.getByRole('button',{name:'Correto Verificar GND',exact:true})).toHaveAttribute('aria-pressed','true');
 await closeTechnicalSettings(page);
 await page.locator('#board-tabs').getByRole('button',{name:'Fechar second.bdv',exact:true}).click();
 await expect(page.locator('#board-tabs')).not.toContainText('second.bdv');
});

test('red branding, local attachments and unified technical search',async({page})=>{
 await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
 await expect(page.locator('.brand img.logo')).toHaveAttribute('src','assets/icon.png');
 await expect.poll(()=>page.locator('.brand img.logo').evaluate(img=>img.naturalWidth)).toBe(256);
 await expect(page.locator('.brand small')).toHaveText('UPStation Games · v0.5.18');
 await expect(page.locator('#empty .empty-logo')).toHaveAttribute('src','assets/icon.png');
 await expect(page.locator('link[rel=icon]')).toHaveAttribute('href','assets/icon.png');
 await page.locator('#file').setInputFiles(file('synthetic.bdv',syntheticBoard));
 await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
 await openSecondaryInspector(page,'Notas e marcadores');
 await page.getByRole('button',{name:'Anexos técnicos',exact:true}).click();
 const attachments=page.locator('dialog.technical-dialog[open]').filter({has:page.getByRole('heading',{name:'Anexos · synthetic.bdv',exact:true})});
 await expect(attachments).toBeVisible();
 await attachments.locator('input[type=file]').setInputFiles(file('observacao.txt',Buffer.from('captura de bancada sintética'),'text/plain'));
 await attachments.getByPlaceholder('Descrição opcional').fill('Teste de anexo');
 await attachments.getByRole('button',{name:'Anexar',exact:true}).click();
 await expect(attachments).toContainText('observacao.txt');
 await attachments.getByRole('button',{name:'Fechar',exact:true}).click();
 await page.locator('#studio-more summary').click();await page.getByRole('button',{name:'Pesquisa técnica',exact:true}).click();
 const search=page.locator('dialog.technical-dialog[open]').filter({has:page.getByRole('heading',{name:'Pesquisa técnica',exact:true})});
 await expect(search).toBeVisible();
 await search.getByPlaceholder('Referência, NET, defeito, leitura ou texto').fill('Teste de anexo');
 await search.getByRole('button',{name:'Pesquisar',exact:true}).click();
 await expect(search).toContainText('observacao.txt');
});

test('technical backup restores missing local records and attachments without replacing conflicts',async({page})=>{
 await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
 const result=await page.evaluate(async hash=>{
  const {saveAttachment,deleteAttachment,getAttachments,createTechnicalBackup,readTechnicalBackup,restoreTechnicalBackup}=await import('/technical-store.js');
  const noteKey='upstation-notes:'+hash,pdfKey='upstation-pdf-notes:'+hash;
  const notes=[{id:'n1',kind:'components',target:'R1',text:'original'}];
  localStorage.setItem(noteKey,JSON.stringify(notes));
  localStorage.setItem(pdfKey,JSON.stringify([{id:'p1',page:1,text:'nota PDF sintética'}]));
  const attachment=await saveAttachment(hash,new File(['synthetic record'],'record.txt'),'captura','R1');
  const backup=await createTechnicalBackup();
  const imported=await readTechnicalBackup(new File([JSON.stringify(backup)],'backup.json'));
  localStorage.setItem(noteKey,JSON.stringify([{...notes[0],text:'local atualizado'}]));
  localStorage.removeItem(pdfKey);
  await deleteAttachment(attachment.id);
  const restored=await restoreTechnicalBackup(imported);
  const records=await getAttachments(hash);
  let biosRejected=false;try{await saveAttachment(hash,new File(['synthetic'],'dummy.bin'),'','');}catch{biosRejected=true;}
  return {restored,notes:JSON.parse(localStorage.getItem(noteKey)),pdf:JSON.parse(localStorage.getItem(pdfKey)),file:await records[0].blob.text(),biosRejected};
 },hash);
 expect(result.restored.conflicts).toContain('upstation-notes:'+hash);
 expect(result.restored.added).toBe(2);
 expect(result.notes[0].text).toBe('local atualizado');
 expect(result.pdf[0].text).toBe('nota PDF sintética');
 expect(result.file).toBe('synthetic record');
 expect(result.biosRejected).toBe(true);
});

test('PDF drag and drop, continuous pages, text selection, zoom and detached window',async({page,context})=>{
 await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
 const bytes=[...multipagePdf()];
 const transfer=await page.evaluateHandle(bytes=>{const dt=new DataTransfer();dt.items.add(new File([new Uint8Array(bytes)],'multipage.pdf',{type:'application/pdf'}));return dt;},bytes);
 await page.locator('#viewport').dispatchEvent('drop',{dataTransfer:transfer});
 await expect(page.locator('#pdf-status')).toHaveText('multipage.pdf');
 await expect(page.locator('#pdf-count')).toContainText('3');
 await expect(page.locator('#pdf-pages .page')).toHaveCount(3);
 const text=page.locator('#pdf-pages .page[data-page-number="1"] .textLayer span').first();
 await expect(text).toContainText('R1 VCC GND PAGE 1');
 expect(await text.evaluate(el=>{const range=document.createRange();range.selectNodeContents(el);getSelection().removeAllRanges();getSelection().addRange(range);return getSelection().toString();})).toContain('VCC');
 const previous=await page.locator('#pdf-zoom').innerText();
 const scroll=page.locator('#pdf-scroll');await scroll.dispatchEvent('wheel',{ctrlKey:true,deltaY:-120,clientX:300,clientY:250});
 await expect(page.locator('#pdf-zoom')).not.toHaveText(previous);
 await scroll.evaluate(el=>el.scrollTop=el.querySelector('.page[data-page-number="2"]').offsetTop);
 await expect(page.locator('#pdf-page')).toHaveValue('2');
 const popupPromise=context.waitForEvent('page');
 await pdfMenuAction(page,'#pdf-detach');
 const popup=await popupPromise;await expect(popup.locator('#pdf-status')).toHaveText('multipage.pdf');
 await expect(popup.locator('#pdf-count')).toContainText('3');
 await popup.locator('#pdf-page').fill('3');await popup.locator('#pdf-page').press('Enter');
 await expect(popup.locator('#pdf-page')).toHaveValue('3');
 await expect(page.locator('#pdf-page')).toHaveValue('2');
 await pdfMenuAction(popup,'#pdf-detach');
 await expect(page.locator('#pdf-page')).toHaveValue('3');
});

test('combined drop opens synthetic board and PDF together',async({page})=>{
 await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
 page.on('dialog',dialog=>dialog.accept());
 const transfer=await page.evaluateHandle(({board,pdf})=>{const dt=new DataTransfer();dt.items.add(new File([new Uint8Array(board)],'combined.bdv'));dt.items.add(new File([new Uint8Array(pdf)],'combined.pdf',{type:'application/pdf'}));return dt;},{board:[...syntheticBoard],pdf:[...syntheticPdf()]});
 await page.locator('#viewport').dispatchEvent('drop',{dataTransfer:transfer});
 await expect(page.locator('#filename')).toHaveText('combined.bdv');
 await expect(page.locator('#pdf-status')).toHaveText('combined.pdf');
 await expect(page.locator('select[aria-label="Área de trabalho"]')).toHaveValue('both');
 await expect(page.locator('#pdf-association')).toHaveText('PDF vinculado à placa atual');
});
test('corrupt ZIP reports failure without opening a document',async({page})=>{
 await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
 const transfer=await page.evaluateHandle(()=>{const dt=new DataTransfer();dt.items.add(new File([new Uint8Array([80,75,3,4,0,0])],'corrupt.zip'));return dt;});
 await page.locator('#viewport').dispatchEvent('drop',{dataTransfer:transfer});
 await expect(page.locator('#status')).toBeVisible();
 await expect(page.locator('#status')).toContainText('ZIP inválido');
 await expect(page.locator('#filename')).toHaveText('Nenhuma placa aberta');
});

function storedZip(name,bytes,corrupt=false){
 const n=Buffer.from(name),data=Buffer.from(bytes);let crc=0xffffffff;
 for(const byte of data){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
 crc=(crc^0xffffffff)>>>0;if(corrupt)crc=(crc^1)>>>0;
 const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt32LE(crc,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(n.length,26);
 const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt32LE(crc,16);central.writeUInt32LE(data.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(n.length,28);
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(central.length+n.length,12);end.writeUInt32LE(local.length+n.length+data.length,16);
 return Buffer.concat([local,n,data,central,n,end]);
}
for(const corrupt of [false,true])test('ZIP stored PDF '+(corrupt?'rejects incorrect CRC':'opens valid document'),async({page})=>{
 await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
 const bytes=[...storedZip('inside.pdf',syntheticPdf(),corrupt)];
 const transfer=await page.evaluateHandle(bytes=>{const dt=new DataTransfer();dt.items.add(new File([new Uint8Array(bytes)],'fixture.zip'));return dt;},bytes);
 await page.locator('#viewport').dispatchEvent('drop',{dataTransfer:transfer});
 if(corrupt)await expect(page.locator('#status')).toContainText('Falha de integridade CRC');
 else await expect(page.locator('#pdf-status')).toHaveText('inside.pdf');
});

test('ZIP picker selects entries before extraction and can cancel',async({page})=>{
 await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
 const bytes=zipFixture([{name:'clean.pdf',bytes:syntheticPdf(),method:8},{name:'corrupt.pdf',bytes:syntheticPdf(),corrupt:true},{name:'ignored.exe',bytes:Buffer.from('not executable')}]);
 const input=page.locator('#file');
 await input.setInputFiles(file('fixture.zip',bytes));
 const picker=page.locator('.archive-picker');
 await expect(picker).toBeVisible();
 await expect(picker).toContainText('1 entradas ignoradas');
 await picker.getByRole('button',{name:'Cancelar',exact:true}).click();
 await expect(picker).toHaveCount(0);
 await expect(page.locator('#status')).toContainText('Abertura cancelada');
 await input.setInputFiles(file('fixture.zip',bytes));
 await expect(picker).toBeVisible();
 await picker.locator('label').filter({hasText:'corrupt.pdf'}).locator('input').uncheck();
 await picker.getByRole('button',{name:'Abrir selecionados'}).click();
 await expect(page.locator('#pdf-status')).toHaveText('clean.pdf');
 await expect(picker).toHaveCount(0);
});
test('desktop archive selection with official RAR5 decoder',async({},testInfo)=>{
 test.skip(process.env.UPSTATION_SKIP_ELECTRON==='1'||!process.env.UPSTATION_TEST_7ZIP||process.platform!=='win32','7-Zip oficial instalado no caminho padrão Windows necessário');
 test.setTimeout(90000);
 const executablePath=process.env.UPSTATION_TEST_EXECUTABLE;
 const app=await electron.launch({executablePath:executablePath?resolve(executablePath):undefined,args:[...(executablePath?[]:['.']),'--user-data-dir='+testInfo.outputPath('archive-profile')]});
 try{
  const page=await app.firstWindow();
  await page.locator('#file').setInputFiles(file('fixture.rar',rar5([{name:'selected.pdf',bytes:syntheticPdf()},{name:'unselected.pdf',bytes:syntheticPdf()},{name:'ignored.exe',bytes:Buffer.from('not executable')}])));
  const picker=page.locator('.archive-picker');await expect(picker).toBeVisible();
  await picker.locator('label').filter({hasText:'unselected.pdf'}).locator('input').uncheck();
  await picker.getByRole('button',{name:'Abrir selecionados'}).click();
  await expect(page.locator('#pdf-status')).toHaveText('selected.pdf');
  await expect(picker).toHaveCount(0);
 }finally{await app.close();}
});

test('repair case OS and before/after measurements survive reload',async({page})=>{
 await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
 await page.locator('#file').setInputFiles(file('synthetic.bdv',syntheticBoard));
 await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
 await openSecondaryInspector(page,'Histórico de reparos');
 await page.locator('#repair-cases summary').filter({hasText:'Casos de reparo'}).click();
 await page.getByRole('button',{name:'Novo caso',exact:true}).click();
 await page.locator('dialog[open] input').fill('Sem imagem');
 await page.getByRole('button',{name:'Confirmar',exact:true}).click();
 await page.locator('dialog[open] input').fill('00123');
 await page.getByRole('button',{name:'Confirmar',exact:true}).click();
 const picker=page.getByLabel('Caso de reparo ativo');
 await expect(picker.locator('option:checked')).toContainText('OS 00123');
 await page.locator('#search').fill('R1.1');
 await page.locator('#results button').first().click();
 await page.locator('#tab-measurements').click();
  await page.locator('#value').fill('1');
 await page.locator('#save').click();
 await expect(page.locator('#history')).toContainText('Antes do reparo');
 await page.getByLabel('Fase do caso na medição').selectOption('after');
 await page.locator('#tab-measurements').click();
  await page.locator('#value').fill('3.3');
 await page.locator('#save').click();
 await expect(page.locator('#history')).toContainText('Antes: 1 V');
 await page.reload();
 await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
 await expect(picker.locator('option:checked')).toContainText('OS 00123');
 await expect(page.getByLabel('Etapa da medição')).toHaveValue('after');
 await expect(page.locator('#history')).toContainText('Antes: 1 V');
 await expect(page.locator('#history')).toContainText('3.3 V');
});

test('v0.5.8 inspector keeps selection while switching tabs and closes PDF separately from hiding',async({page})=>{
 await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
 await page.locator('#file').setInputFiles(file('synthetic.bdv',syntheticBoard));
 await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
 await page.locator('#search').fill('R1.1');await page.locator('#results button').first().click();
 await expect(page.locator('#selection')).toContainText('R1');
 await expect(page.locator('#panel-pads')).toBeVisible();
 await page.getByRole('tab',{name:'Redes',exact:true}).click();
 await expect(page.locator('#selection')).toContainText('R1');
 await expect(page.locator('#panel-pads')).toBeHidden();
 await expect(page.locator('#panel-nets')).toBeVisible();
 await chooseWorkspace(page,'both');
 await page.locator('#pdf-files').setInputFiles(file('synthetic.pdf',syntheticPdf(),'application/pdf'));
 await expect(page.locator('#pdf-status')).toHaveText('synthetic.pdf');
 await pdfMenuAction(page,'#pdf-hide');
 await expect(page.locator('#pdf-panel')).toBeHidden();
 await chooseWorkspace(page,'both');
 await expect(page.locator('#pdf-tabs')).toContainText('synthetic.pdf');
 await page.locator('#pdf-close').click();
 await expect(page.locator('#pdf-panel')).toBeHidden();
 await expect(page.locator('#pdf-tabs')).not.toContainText('synthetic.pdf');
 await expect(page.locator('select[aria-label="Área de trabalho"]')).toHaveValue('board');
 await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
});

test('compact split workspace keeps measurement buttons reachable',async({page})=>{
 await page.setViewportSize({width:900,height:560});
 await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
 await page.locator('#file').setInputFiles(file('compact.bdv',syntheticBoard));
 await expect(page.locator('#filename')).toHaveText('compact.bdv');
 await chooseWorkspace(page,'both');
 await page.locator('#pdf-files').setInputFiles(file('compact.pdf',syntheticPdf(),'application/pdf'));
 await expect(page.locator('#pdf-status')).toHaveText('compact.pdf');
 await expect.poll(()=>page.locator('#pdf-reader-body').evaluate(el=>el.clientHeight)).toBeGreaterThan(110);
 await page.locator('#search').fill('R1.1');
 await page.locator('#results button').first().click();
 await page.getByRole('tab',{name:'Medições',exact:true}).click();
 await page.locator('#value').fill('3.3');
 await page.locator('#save').click();
 await expect(page.locator('#history')).toContainText('3.3 V');
 await expect(page.locator('#selection')).toContainText('R1');
});
test('desktop library scan cancellation is available without expanding management menu',async({},testInfo)=>{
 test.skip(process.env.UPSTATION_SKIP_ELECTRON==='1','O ambiente não permite iniciar Electron');
 test.setTimeout(60000);
 const source=testInfo.outputPath('synthetic-scan');await mkdir(source,{recursive:true});
 await Promise.all(Array.from({length:64},(_,n)=>writeFile(join(source,'fixture-'+n+'.bdv'),syntheticBoard)));
 const executablePath=process.env.UPSTATION_TEST_EXECUTABLE;
 const app=await electron.launch({executablePath:executablePath?resolve(executablePath):undefined,args:[...(executablePath?[]:['.']),'--user-data-dir='+testInfo.outputPath('scan-profile')]});
 try{
  const page=await app.firstWindow();
  await app.evaluate(({dialog},path)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path]});dialog.showMessageBox=async()=>({response:1});},source);
  await page.getByRole('button',{name:'Biblioteca',exact:true}).click();
  await page.getByText('Gerenciar acervo',{exact:true}).click();
  await page.getByRole('button',{name:'Selecionar / alterar pasta da biblioteca'}).click();
  await expect(page.locator('#library-panel [data-role="library-location"]')).toContainText('synthetic-scan');
  // Start and pause via the same isolated bridge, then attach the visible UI
  // to the pending scan so the cancellation is deterministic.
  expect(await page.evaluate(async()=>{void window.upstationLibrary.scan().catch(()=>{});return window.upstationLibrary.pauseScan(true);})).toBe(true);
  await page.getByRole('button',{name:'Atualizar catálogo'}).click();
  await page.getByText('Gerenciar acervo',{exact:true}).click();
  await expect(page.getByRole('button',{name:'Cancelar indexação'})).toBeVisible();
  await page.getByRole('button',{name:'Cancelar indexação'}).click();
  await expect(page.locator('#library-panel [data-role="status"]')).toContainText('Indexação cancelada');
  await expect(page.getByRole('button',{name:'Cancelar indexação'})).toBeHidden();
  await page.getByText('Gerenciar acervo',{exact:true}).click();
  await page.getByRole('button',{name:'Atualizar catálogo'}).click();
  await page.locator('.library-scope-tabs').getByRole('button',{name:'Arquivos',exact:true}).click();
  await expect(page.locator('#library-panel [data-role="results"]')).toContainText('fixture-0.bdv');
 }finally{await app.close();}
});

test('desktop consolidated folders, favorites, recents and PDF position recovery',async({},testInfo)=>{
 test.skip(process.env.UPSTATION_SKIP_ELECTRON==='1','O ambiente não permite iniciar Electron');
 const profile=testInfo.outputPath('profile'),source=testInfo.outputPath('materials');
 const boards=join(source,'pcb'),pdfs=join(source,'docs');
 await mkdir(boards,{recursive:true});await mkdir(pdfs,{recursive:true});
 await writeFile(join(boards,'fixture.bdv'),syntheticBoard);await writeFile(join(pdfs,'manual.pdf'),multipagePdf(2));
 const executablePath=process.env.UPSTATION_TEST_EXECUTABLE;
 const launch=()=>electron.launch({executablePath:executablePath?resolve(executablePath):undefined,args:[...(executablePath?[]:['.']),'--user-data-dir='+profile]});
 let app=await launch();
 try{
  let page=await app.firstWindow();
  await page.locator('#board-settings').click();await page.locator('.save-controls summary').click();await page.getByLabel('Modo de salvamento').selectOption('complete');await page.locator('#close-settings').click();
  await app.evaluate(({dialog},path)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path]});dialog.showMessageBox=async()=>({response:1});},source);
  await page.getByRole('button',{name:'Biblioteca',exact:true}).click();
  await page.getByText('Gerenciar acervo',{exact:true}).click();
  await page.getByRole('button',{name:'Selecionar / alterar pasta da biblioteca'}).click();
  await expect(page.locator('[data-role=library-location]')).toContainText('materials');
  if(!await page.locator('.library-management').evaluate(d=>d.open))await page.getByText('Gerenciar acervo',{exact:true}).click();
  await page.getByRole('button',{name:'Atualizar catálogo'}).click();
  await expect(page.locator('[data-role=changes]')).toContainText('2 novos');
  await page.locator('.library-scope-tabs').getByRole('button',{name:'Arquivos',exact:true}).click();
  await page.getByLabel('Selecionar fixture.bdv para organizar').check();
  await page.getByLabel('Selecionar manual.pdf para organizar').check();
  await page.getByRole('button',{name:'Organizar selecionados (2)'}).click();
  const dialog=page.locator('#library-panel dialog[open]');
  for(const [label,value] of [['Categoria','Videogame'],['Fabricante','Fixture'],['Família / modelo do equipamento','PlayStation 5'],['Código da placa','EDM-010']])await dialog.getByLabel(label,{exact:true}).fill(value);
  await dialog.getByRole('button',{name:'Revisar destino'}).click();
  await expect(page.locator('.equipment-card')).toHaveCount(1);
  await expect(page.locator('.equipment-card')).toContainText('EDM-010');
  await page.getByRole('button',{name:'Adicionar aos favoritos'}).click();
  await page.locator('.library-scope-tabs').getByRole('button',{name:'Favoritos',exact:true}).click();
  await expect(page.locator('.equipment-card')).toHaveCount(1);
  await page.getByRole('button',{name:'Abrir equipamento',exact:true}).click();
  await expect(page.locator('#filename')).toHaveText('Boardview.bdv');
  await expect(page.locator('#pdf-status')).toHaveText('Esquema.pdf');
  await expect(page.locator('#pdf-count')).toHaveText('/ 2');
  await expect.poll(()=>page.locator('#pdf-pages .page canvas').first().evaluate(canvas=>canvas.width)).toBeGreaterThan(100);
  await page.locator('#pdf-page').fill('2');await page.locator('#pdf-page').press('Enter');
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('upstation-equipment-workspaces-v1')||'[]')[0]?.[1]?.pdfState?.page)).toBe(2);
  await page.locator('#pdf-close').click();
  await expect(page.locator('#pdf-status')).toHaveText('Nenhum PDF aberto');
  await page.getByRole('button',{name:'Biblioteca',exact:true}).click();
  await page.locator('.library-scope-tabs').getByRole('button',{name:'Recentes',exact:true}).click();
  await expect(page.locator('.equipment-card')).toHaveCount(1);
  await page.getByRole('button',{name:'Abrir equipamento',exact:true}).click();
  await expect(page.locator('#pdf-page')).toHaveValue('2');
  await app.close();app=null;app=await launch();page=await app.firstWindow();
  await page.getByRole('button',{name:'Biblioteca',exact:true}).click();
  await page.locator('.library-scope-tabs').getByRole('button',{name:'Favoritos',exact:true}).click();
  await expect(page.locator('.equipment-card')).toHaveCount(1);
  await page.getByRole('button',{name:'Abrir equipamento',exact:true}).click();
  await expect(page.locator('#pdf-page')).toHaveValue('2');
  await page.locator('#studio-more summary').click();
  await expect(page.getByRole('button',{name:'Fechar equipamento',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Fechar equipamento',exact:true})).toBeEnabled();
  await page.locator('#studio-more summary').click();
  await page.getByRole('tab',{name:'Diagnóstico',exact:true}).click();
  await pdfMenuAction(page,'#pdf-hide');
  await expect(page.locator('select[aria-label="Área de trabalho"]')).toHaveValue('board');
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('upstation-equipment-workspaces-v1')||'[]')[0]?.[1]?.layout?.mode)).toBe('board');
  await page.locator('#studio-more summary').click();await page.getByRole('button',{name:'Fechar equipamento',exact:true}).click();
  await expect(page.locator('#filename')).toHaveText('Nenhuma placa aberta');
  await page.getByRole('button',{name:'Biblioteca',exact:true}).click();
  await page.getByRole('button',{name:'Abrir equipamento',exact:true}).click();
  await expect(page.locator('select[aria-label="Área de trabalho"]')).toHaveValue('board');
  await expect(page.getByRole('tab',{name:'Diagnóstico',exact:true})).toHaveAttribute('aria-selected','true');
  await chooseWorkspace(page,'both');
  await expect(page.locator('#pdf-page')).toHaveValue('2');
 }finally{await app?.close();}
});

test('desktop physical library uses four required identification fields and consolidates selected files',async({},testInfo)=>{
 test.skip(process.env.UPSTATION_SKIP_ELECTRON==='1','O ambiente não permite iniciar Electron');
 test.setTimeout(90000);
 const profile=testInfo.outputPath('profile'),root=testInfo.outputPath('materials'),boards=join(root,'loose-pcbs'),pdfs=join(root,'loose-docs');
 await mkdir(boards,{recursive:true});await mkdir(pdfs,{recursive:true});
 await writeFile(join(boards,'EDM010_fixture.bdv'),syntheticBoard);await writeFile(join(pdfs,'EDM-010_manual.pdf'),syntheticPdf());
 const executablePath=process.env.UPSTATION_TEST_EXECUTABLE;
 const app=await electron.launch({executablePath:executablePath?resolve(executablePath):undefined,args:[...(executablePath?[]:['.']),'--user-data-dir='+profile]});
 try{
  const page=await app.firstWindow();
  await app.evaluate(({dialog},path)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path]});dialog.showMessageBox=async()=>({response:1});},root);
  await page.getByRole('button',{name:'Biblioteca',exact:true}).click();
  await page.getByText('Gerenciar acervo',{exact:true}).click();
  await page.getByRole('button',{name:'Selecionar / alterar pasta da biblioteca'}).click();
  await expect(page.locator('[data-role=library-location]')).toContainText('materials');
  if(!await page.locator('.library-management').evaluate(d=>d.open))await page.getByText('Gerenciar acervo',{exact:true}).click();
  await page.getByRole('button',{name:'Atualizar catálogo'}).click();
  await expect(page.locator('[data-role=changes]')).toContainText('2 novos');
  if(!await page.locator('.library-organize-menu').evaluate(d=>d.open))await page.locator('.library-organize-menu > summary').click();
  await page.getByRole('button',{name:'Fila de revisão'}).click();
  await page.getByLabel('Pesquisar fila de revisão').fill('EDM010');
  await expect(page.locator('[data-role=review]')).toContainText('Pendências: 2');
  await page.getByRole('button',{name:'Ver candidatos'}).first().click();
  const candidates=page.locator('.legacy-review-dialog[open]');
  await expect(candidates.getByLabel('Selecionar EDM010_fixture.bdv')).not.toBeChecked();
  await expect(candidates.getByLabel('Selecionar EDM-010_manual.pdf')).not.toBeChecked();
  await candidates.getByLabel('Selecionar EDM010_fixture.bdv').check();
  await candidates.getByLabel('Selecionar EDM-010_manual.pdf').check();
  await candidates.getByRole('button',{name:'Revisar destino (2)'}).click();
  const dialog=page.locator('#library-panel dialog[open]').filter({has:page.getByRole('heading',{name:'Identificar placa',exact:true})});
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('input[required]')).toHaveCount(4);
  const required=await dialog.locator('input[required]').evaluateAll(inputs=>inputs.map(i=>i.name));
  expect(required).toEqual(['category','manufacturer','family','boardCode']);
  for(const [field,value] of [['category','Videogame'],['manufacturer','sony'],['family','PlayStation 5'],['boardCode','edm010']])await dialog.locator('input[name="'+field+'"]').fill(value);
  const brands=await dialog.locator('input[name="manufacturer"]').evaluate(i=>[...i.list.options].map(o=>o.value));
  expect(brands).toContain('Sony');expect(brands).not.toContain('Dell');
  const families=await dialog.locator('input[name="family"]').evaluate(i=>[...i.list.options].map(o=>o.value));
  expect(families).toContain('PlayStation 5');expect(families).not.toContain('Switch');
  await expect(dialog.locator('.plate-destination')).toContainText('Videogame / Sony / PlayStation 5 / EDM-010');
  await dialog.getByRole('button',{name:'Revisar destino'}).click();
  await expect(page.locator('.equipment-card')).toHaveCount(1);
  await expect(page.locator('.equipment-card')).toContainText('EDM-010');
  const {readFile}=await import('node:fs/promises'),dest=join(root,'Videogame','Sony','PlayStation 5','EDM-010');
  expect(await readFile(join(dest,'Boardview.bdv'))).toEqual(syntheticBoard);
  expect(await readFile(join(dest,'Esquema.pdf'))).toEqual(syntheticPdf());
  expect(await readFile(join(boards,'EDM010_fixture.bdv'))).toEqual(syntheticBoard);
  expect(await readFile(join(pdfs,'EDM-010_manual.pdf'))).toEqual(syntheticPdf());
  if(!await page.locator('[data-role=folder-tree]').evaluate(d=>d.open))await page.getByText('Navegar por pastas',{exact:true}).click();
  await page.getByRole('button',{name:'Videogame (1)',exact:true}).click();
  await expect.poll(()=>page.getByRole('button',{name:'Sony (1)',exact:true}).locator('img').evaluate(img=>img.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole('button',{name:'Sony (1)',exact:true}).click();
  await expect.poll(()=>page.getByRole('button',{name:'PlayStation 5 (1)',exact:true}).locator('img').evaluate(img=>img.naturalWidth)).toBeGreaterThan(0);
  if(await page.locator('.library-management').evaluate(d=>d.open))await page.getByText('Gerenciar acervo',{exact:true}).click();
  await page.getByRole('button',{name:'Lista compacta',exact:true}).click();
  await expect(page.getByRole('button',{name:'PlayStation 5 (1)',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Grade gráfica',exact:true}).click();
  await page.getByRole('button',{name:'PlayStation 5 (1)',exact:true}).click();
  await expect(page.getByRole('navigation',{name:'Caminho da biblioteca'})).toContainText('PlayStation 5');
  await expect(page.locator('.equipment-card')).toHaveCount(1);
  await page.getByRole('button',{name:'Todas as placas',exact:true}).click();
  await expect(page.getByRole('navigation',{name:'Caminho da biblioteca'})).toBeHidden();
  await expect(page.getByRole('button',{name:'Videogame (1)',exact:true})).toBeVisible();
  await page.locator('.equipment-card summary').click();
  await expect(page.getByRole('button',{name:'Abrir pasta',exact:true})).toBeVisible();
  const removeEquipment=page.getByRole('button',{name:'Remover equipamento do catálogo',exact:true});
  await removeEquipment.click();
  const confirmRemoval=page.locator('.library-confirm[open]');
  await expect(confirmRemoval).toContainText('Arquivos originais e registros serão preservados');
  await expect(confirmRemoval.getByRole('button',{name:'Cancelar'})).toBeFocused();
  await confirmRemoval.getByRole('button',{name:'Cancelar'}).click();
  await expect(page.locator('.equipment-card')).toHaveCount(1);
  await removeEquipment.click();
  await confirmRemoval.getByRole('button',{name:'Remover do catálogo',exact:true}).click();
  await expect(page.locator('.equipment-card')).toHaveCount(0);
  if(!await page.locator('.library-management').evaluate(d=>d.open))await page.getByText('Gerenciar acervo',{exact:true}).click();
  if(!await page.locator('.library-settings-menu').evaluate(d=>d.open))await page.locator('.library-settings-menu > summary').click();
  await page.getByRole('button',{name:'Itens removidos do catálogo'}).click();
  const removed=page.locator('#library-panel dialog[open]');
  await expect(removed).toContainText('EDM-010');
  await removed.getByRole('button',{name:'Restaurar',exact:true}).click();
  await expect(removed).toContainText('Nenhum item removido');
  await removed.getByRole('button',{name:'Fechar',exact:true}).click();
  await expect(page.locator('.equipment-card')).toHaveCount(1);
  await page.getByRole('button',{name:'Adicionar aos favoritos'}).click();
  await expect(page.getByRole('button',{name:'Remover dos favoritos'})).toBeVisible();
  await page.locator('.equipment-card summary').click();
  await page.getByRole('button',{name:'Editar modelos',exact:true}).click();
  const editor=page.locator('#library-panel dialog[open]');
  await editor.getByLabel('Modelos compatíveis').fill('PS5 FAT');
  await editor.getByRole('button',{name:'Salvar',exact:true}).click();
  await expect(page.locator('.equipment-card')).toContainText('PS5 FAT');
  await page.locator('.equipment-card summary').click();
  await page.getByRole('button',{name:'Organizar pasta completa',exact:true}).click();
  const reorganize=page.locator('#library-panel dialog[open]').filter({has:page.getByRole('heading',{name:'Organizar pasta completa',exact:true})});
  await expect(reorganize).toBeVisible();
  await expect(reorganize.locator('input[name="manufacturer"]')).toBeEditable();
  await expect(reorganize.locator('input[name="boardCode"]')).toBeEditable();
  await reorganize.locator('input[name="family"]').fill('PlayStation 5 Slim');
  await reorganize.getByRole('button',{name:'Revisar destino'}).click();
  await expect(page.locator('.equipment-card')).toHaveCount(2);
  const target=page.locator('.equipment-card').filter({hasText:'PlayStation 5 Slim'});
  await expect(target.getByRole('button',{name:'Remover dos favoritos'})).toBeVisible();
  const originalCard=page.locator('.equipment-card').filter({hasNotText:'PlayStation 5 Slim'});
  await originalCard.locator('summary').click();
  await originalCard.getByRole('button',{name:'Remover equipamento do catálogo',exact:true}).click();
  await confirmRemoval.getByRole('button',{name:'Remover do catálogo',exact:true}).click();
  await expect(page.locator('.equipment-card')).toHaveCount(1);
  expect(await readFile(join(dest,'Boardview.bdv'))).toEqual(syntheticBoard);
  expect(await readFile(join(dest,'Esquema.pdf'))).toEqual(syntheticPdf());
  await target.getByRole('button',{name:'Abrir equipamento',exact:true}).click();
  await expect(page.locator('#filename')).toHaveText('Boardview.bdv');
  await expect(page.locator('#pdf-status')).toHaveText('Esquema.pdf');
 }finally{await app.close();}
});

test('multiple board and PDF sessions recover independent selections and pages',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
 const pageErrors=[];page.on('pageerror',e=>pageErrors.push(e.message));
 const boardB=Buffer.from(syntheticBoard.toString().replace('Part R1','Part R2'));
 const openBoard=async(name,buffer)=>{await page.locator('#file').setInputFiles(file(name,buffer));await expect(page.locator('#filename')).toHaveText(name);};
 const openSchematic=async(name,buffer,count)=>{await chooseWorkspace(page,'both');await page.locator('#pdf-files').setInputFiles(file(name,buffer,'application/pdf'));await expect(page.locator('#pdf-status')).toHaveText(name);await expect(page.locator('#pdf-count')).toHaveText('/ '+count);await pdfMenuAction(page,'#pdf-associate');};
 const select=async(ref,value)=>{await page.locator('#search').fill(ref+'.1');await page.locator('#results button').first().click();await page.getByRole('tab',{name:'Medições',exact:true}).click();await page.locator('#value').fill(value);await page.locator('#save').click();await expect(page.locator('#history')).toContainText(value+' V');};
 const navigate=async(n)=>{await page.locator('#pdf-page').fill(String(n));await page.locator('#pdf-page').press('Enter');await expect(page.locator('#pdf-page')).toHaveValue(String(n));};
 await openBoard('alpha.bdv',syntheticBoard);await select('R1','3.3');await openSchematic('alpha.pdf',multipagePdf(2),2);await navigate(2);
 await openBoard('beta.bdv',boardB);await select('R2','5');await openSchematic('beta.pdf',multipagePdf(3),3);await navigate(3);
 await openPdfSearch(page);await page.locator('#pdf-query').fill('VCC');await page.locator('#pdf-find').click();
 const switchBoard=async(name)=>{await page.locator('#board-tabs').getByRole('button',{name,exact:true}).click();await expect(page.locator('#filename')).toHaveText(name);};
 await switchBoard('alpha.bdv');await expect(page.locator('#pdf-status')).toHaveText('alpha.pdf');await expect(page.locator('#pdf-page')).toHaveValue('2');await expect(page.locator('#history')).toContainText('3.3 V');await expect(page.locator('#history')).not.toContainText('5 V');
 await switchBoard('beta.bdv');await expect(page.locator('#pdf-status')).toHaveText('beta.pdf');await expect(page.locator('#pdf-page')).toHaveValue('3');await expect(page.locator('#history')).toContainText('5 V');await expect(page.locator('#history')).not.toContainText('3.3 V');
 await expect(page.locator('#pdf-tabs .pdf-tab')).toHaveCount(2);
 await page.waitForTimeout(600);await page.reload();
 await expect(page.locator('#filename')).toHaveText('beta.bdv');await expect(page.locator('#pdf-status')).toHaveText('beta.pdf');await expect(page.locator('#pdf-page')).toHaveValue('3');await expect(page.locator('#pdf-tabs .pdf-tab')).toHaveCount(2);
 await switchBoard('alpha.bdv');await expect(page.locator('#pdf-status')).toHaveText('alpha.pdf');await expect(page.locator('#pdf-page')).toHaveValue('2');
 await page.locator('#pdf-close').click();await expect(page.locator('#pdf-tabs .pdf-tab')).toHaveCount(1);await expect(page.locator('#filename')).toHaveText('alpha.bdv');await expect(page.locator('#board-tabs span')).toHaveCount(2);
 expect(pageErrors).toEqual([]);
});


test('v0.5.8 PDF navigation is explicit, centers the occurrence and retains manual zoom',async({page})=>{
 await page.setViewportSize({width:1400,height:850});
 await page.addInitScript(()=>localStorage.setItem('upstation-pdf-sync','true'));
 await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
 await page.locator('#file').setInputFiles(file('synthetic.bdv',syntheticBoard));
 await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
 await chooseWorkspace(page,'both');
 await page.locator('#pdf-files').setInputFiles(file('multipage.pdf',multipagePdf(),'application/pdf'));
 await expect(page.locator('#pdf-status')).toHaveText('multipage.pdf');
 await pdfMenuAction(page,'#pdf-associate');
 await expect(page.locator('#pdf-sync')).toHaveAttribute('aria-pressed','false');
 await expect(page.locator('#pdf-sync')).toHaveText('Auto: não');
 await expect(page.locator('#pdf-pages .page')).toHaveCount(3);
 await page.locator('#pdf-page').fill('2');await page.locator('#pdf-page').press('Enter');
 await expect(page.locator('#pdf-page')).toHaveValue('2');
 await page.locator('#search').fill('R1.1');await page.locator('#results button').first().click();
 await expect(page.locator('#selection')).toContainText('R1');
 const canvas=page.locator('#board'),bounds=await canvas.boundingBox();
 await canvas.click({position:{x:bounds.width/2,y:bounds.height/2}});
 await expect(page.locator('#pdf-page')).toHaveValue('2');
 await expect(page.locator('#pdf-query')).toHaveValue('');
 const previousZoom=await page.locator('#pdf-zoom').innerText();
 await canvas.click({position:{x:bounds.width/2,y:bounds.height/2},modifiers:['Control']});
 await expect(page.locator('#pdf-query')).toHaveValue('R1');
 const highlight=page.locator('#pdf-pages .highlight.selected');
 await expect(highlight).toHaveText('R1');
 await expect(page.locator('#pdf-find-count')).toContainText('/ 3');
 // Both axes are centered as far as scroll bounds permit, using the actual
 // selected text geometry rather than the whole text span or page.
 await expect.poll(()=>highlight.evaluate(el=>{
  const sc=document.querySelector('#pdf-scroll'),a=sc.getBoundingClientRect(),b=el.getBoundingClientRect();
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const dx=b.left+b.width/2-a.left-sc.clientLeft-sc.clientWidth/2;
  const dy=b.top+b.height/2-a.top-sc.clientTop-sc.clientHeight/2;
  return Math.max(Math.abs(clamp(sc.scrollLeft+dx,0,sc.scrollWidth-sc.clientWidth)-sc.scrollLeft),Math.abs(clamp(sc.scrollTop+dy,0,sc.scrollHeight-sc.clientHeight)-sc.scrollTop));
 })).toBeLessThan(5);
 await expect(page.locator('#pdf-zoom')).toHaveText(previousZoom);
 const firstPage=await highlight.evaluate(el=>el.closest('.page').dataset.pageNumber);
 await page.locator('#pdf-find-next').click();
 await expect.poll(()=>highlight.evaluate(el=>el.closest('.page').dataset.pageNumber)).not.toBe(firstPage);
 await expect(page.locator('#pdf-zoom')).toHaveText(previousZoom);
 await page.getByRole('tab',{name:'Redes',exact:true}).click();
 await page.locator('#search').fill('GND');await page.locator('#results button').first().click();
 await expect(page.locator('#logical-note')).toContainText('Ligações lógicas ocultas');
 await expect(page.locator('#pdf-query')).toHaveValue('R1');
 // Enable and disable through both explicit controls; preference survives reload.
 await page.locator('#pdf-sync').click();await expect(page.locator('#pdf-sync')).toHaveText('Auto: sim');
 await page.locator('#pdf-panel .pdf-extra-tools summary').click();
 await expect(page.locator('#pdf-auto-sync')).toBeChecked();
 await page.locator('#pdf-auto-sync').uncheck();await expect(page.locator('#pdf-sync')).toHaveText('Auto: não');
 await page.locator('#pdf-panel .pdf-extra-tools summary').click();
 await page.waitForTimeout(600);await page.reload();
 await expect(page.locator('#pdf-sync')).toHaveAttribute('aria-pressed','false');
 await expect(page.locator('#pdf-sync')).toHaveText('Auto: não');
});

test('v0.5.8 compact PDF retains controls in one menu, clean mode and search work at 900x560',async({page})=>{
 await page.setViewportSize({width:900,height:560});await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
 await page.locator('#file').setInputFiles(file('synthetic.bdv',syntheticBoard));
 await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
 await chooseWorkspace(page,'both');
 await page.locator('#pdf-files').setInputFiles(file('compact.pdf',multipagePdf(4),'application/pdf'));
 await expect(page.locator('#pdf-status')).toHaveText('compact.pdf');
 await pdfMenuAction(page,'#pdf-associate');
 await expect(page.locator('#pdf-searchbar')).toBeHidden();
 await expect.poll(()=>page.locator('#pdf-chrome').evaluate(el=>el.clientHeight)).toBeLessThan(80);
 const normalHeight=await page.locator('#pdf-reader-body').evaluate(el=>el.clientHeight);
 await page.locator('#pdf-tools-toggle').click();
 await expect(page.locator('#pdf-chrome')).toBeHidden();
 await expect(page.locator('#pdf-show-tools')).toBeVisible();
 await expect.poll(()=>page.locator('#pdf-reader-body').evaluate(el=>el.clientHeight)).toBeGreaterThan(normalHeight+35);
 await expect(page.locator('#pdf-searchbar')).toBeHidden();
 await page.locator('#search').fill('R1.1');await page.locator('#results button').first().click();
 const canvas=page.locator('#board'),bounds=await canvas.boundingBox();
 await canvas.click({position:{x:bounds.width/2,y:bounds.height/2},modifiers:['Control']});
 await expect(page.locator('#pdf-chrome')).toBeHidden();
 await expect(page.locator('#pdf-searchbar')).toHaveClass(/pdf-compact-search/);
 await expect(page.locator('#pdf-match-term')).toHaveText('R1');
 await expect(page.locator('#pdf-pages .highlight.selected')).toHaveText('R1');
 await expect(page.locator('#pdf-find-count')).toContainText('/ 4');
 await page.locator('#pdf-occurrences').click();
 await expect(page.locator('#pdf-occurrence-popover')).toContainText('Pág. 4');
 await page.locator('#pdf-occurrence-popover').getByRole('button',{name:/Pág\. 4/}).click();
 await expect.poll(()=>page.locator('#pdf-pages .highlight.selected').evaluate(el=>el.closest('.page').dataset.pageNumber)).toBe('4');
 await page.locator('#pdf-search-close').click();
 await expect(page.locator('#pdf-searchbar')).toBeHidden();
 // Search remains available without returning the permanent bars.
 await page.locator('#pdf-scroll').focus();await page.keyboard.press('Control+f');
 await expect(page.locator('#pdf-query')).toBeVisible();
 await page.locator('#pdf-query').fill('PAGE 2');await page.locator('#pdf-find').click();
 await expect(page.locator('#pdf-pages .highlight.selected')).toHaveText('PAGE 2');
 await page.locator('#pdf-show-tools').click();
 await expect(page.locator('#pdf-chrome')).toBeVisible();
 await page.locator('#pdf-tools-toggle').click();
 await page.waitForTimeout(600);await page.reload();
 await expect(page.locator('#pdf-show-tools')).toBeVisible();
 await expect(page.locator('#pdf-chrome')).toBeHidden();
 await page.locator('#pdf-show-tools').click();
 await expect(page.locator('#pdf-chrome')).toBeVisible();
});

test('v0.5.8 return after locating a PDF occurrence restores exact zoom, page and scroll',async({page,context})=>{
 await page.setViewportSize({width:1200,height:800});await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
 await chooseWorkspace(page,'pdf');
 await page.locator('#pdf-files').setInputFiles(file('history.pdf',multipagePdf(4),'application/pdf'));
 await expect(page.locator('#pdf-status')).toHaveText('history.pdf');
 await expect(page.locator('#pdf-pages .page')).toHaveCount(4);
 await page.locator('#pdf-plus').click();
 await page.locator('#pdf-page').fill('2');await page.locator('#pdf-page').press('Enter');
 await expect(page.locator('#pdf-page')).toHaveValue('2');
 await openPdfSearch(page);
 const scroll=page.locator('#pdf-scroll');
 await scroll.evaluate(el=>{el.scrollTop+=83;el.scrollLeft=47;});
 const before=await scroll.evaluate(el=>({top:el.scrollTop,left:el.scrollLeft}));
 const zoom=await page.locator('#pdf-zoom').textContent();
 await page.locator('#pdf-query').fill('PAGE 4');await page.locator('#pdf-find').click();
 await expect(page.locator('#pdf-pages .highlight.selected')).toHaveText('PAGE 4');
 await page.locator('#pdf-plus').click();
 await expect(page.locator('#pdf-zoom')).not.toHaveText(zoom);
 await page.locator('#pdf-return-inline').click();
 await expect(page.locator('#pdf-page')).toHaveValue('2');
 await expect(page.locator('#pdf-zoom')).toHaveText(zoom);
 await expect.poll(()=>scroll.evaluate((el,b)=>Math.max(Math.abs(el.scrollTop-b.top),Math.abs(el.scrollLeft-b.left)),before)).toBeLessThan(5);
 const popupPromise=context.waitForEvent('page');await pdfMenuAction(page,'#pdf-detach');
 const popup=await popupPromise;await expect(popup.locator('#pdf-status')).toHaveText('history.pdf');
 await popup.locator('#pdf-tools-toggle').click();
 await expect(popup.locator('#pdf-chrome')).toBeHidden();
 await expect(page.locator('#pdf-chrome')).toBeVisible();
 await popup.locator('#pdf-scroll').focus();await popup.keyboard.press('Control+f');
 await expect(popup.locator('#pdf-query')).toBeVisible();
 await popup.locator('#pdf-show-tools').click();
 await expect(popup.locator('#pdf-chrome')).toBeVisible();
 await pdfMenuAction(popup,'#pdf-detach');
 await expect.poll(()=>popup.isClosed()).toBe(true);
});

test('compact pad list mounts only a small visible window and preserves filter when selecting',async({page})=>{
 const pins=Array.from({length:500},(_,i)=>`${i+1} P${i+1} ${0.1+(i%20)*0.04} ${0.1+Math.floor(i/20)*0.03} 1 ${i>=450?'VCC':'GND'} ${i>=450?2:1}\r\n`).join('');
 const fixture=Buffer.from('<<format.asc>>\r\n0 0\r\n1 0\r\n1 1\r\n0 1\r\n<<pins.asc>>\r\nPart U99 (T)\r\n'+pins);
 await page.setViewportSize({width:1200,height:800});await page.addInitScript(()=>{localStorage.setItem('upstation-save-mode','complete');});await page.goto('/');
 await page.locator('#file').setInputFiles(file('large-pads.bdv',fixture));
 await expect(page.locator('#filename')).toHaveText('large-pads.bdv');
 await page.locator('#search').fill('U99');await page.locator('#results button').first().click();
 await page.locator('#tab-pads').click();
 await expect(page.locator('#component-pads')).toContainText('500 pads');
 const list=page.locator('#component-pads .inspector-point-list');
 await expect.poll(()=>list.locator('.compact-point').count()).toBeLessThan(30);
 await list.evaluate(e=>e.scrollTop=e.scrollHeight);
 await expect(list.locator('.compact-point').last()).toHaveAttribute('aria-label',/pino 500/);
 const filter=page.getByLabel('Filtrar pads do componente');
 await filter.fill('VCC');await expect(page.locator('#component-pads .point-list-summary')).toHaveText('50 / 500 pontos');
 await list.locator('.compact-point').first().click();
 await expect(page.locator('#selection')).toContainText('pino 451');
 await expect(filter).toHaveValue('VCC');
 await expect(list.locator('.point-selected')).toHaveCount(1);
 await page.locator('#tab-nets').click();
 await page.locator('#tab-pads').click();await expect(filter).toHaveValue('VCC');
});

test('desktop mass review checks native title evidence, requires approval and inventories archives',async({},testInfo)=>{
 test.skip(process.env.UPSTATION_SKIP_ELECTRON==='1','O ambiente não permite iniciar Electron');
 test.setTimeout(90000);
 const profile=testInfo.outputPath('profile'),root=testInfo.outputPath('materials');
 await mkdir(root,{recursive:true});
 const pdf=syntheticPdf('EDM-010 Sony PlayStation 5 R1');
 await writeFile(join(root,'EDM010.bdv'),syntheticBoard);await writeFile(join(root,'EDM010.pdf'),pdf);
 await writeFile(join(root,'extra.zip'),zipFixture([{name:'notes.pdf',bytes:pdf}]));
 const executablePath=process.env.UPSTATION_TEST_EXECUTABLE;
 const app=await electron.launch({executablePath:executablePath?resolve(executablePath):undefined,args:[...(executablePath?[]:['.']),'--user-data-dir='+profile]});
 try{
  const page=await app.firstWindow();
  await app.evaluate(({dialog},path)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path]});dialog.showMessageBox=async()=>({response:1});},root);
  await page.getByRole('button',{name:'Biblioteca',exact:true}).click();
  await page.getByText('Gerenciar acervo',{exact:true}).click();
  await page.getByRole('button',{name:'Selecionar / alterar pasta da biblioteca'}).click();
  await expect(page.locator('[data-role=library-location]')).toContainText('materials');
  if(!await page.locator('.library-management').evaluate(d=>d.open))await page.getByText('Gerenciar acervo',{exact:true}).click();
  await page.getByRole('button',{name:'Atualizar catálogo'}).click();
  await expect(page.locator('[data-role=changes]')).toContainText('2 novos');
  if(!await page.locator('.library-organize-menu').evaluate(d=>d.open))await page.locator('.library-organize-menu > summary').click();
  await page.getByRole('button',{name:'Compactados',exact:true}).click();
  const archive=page.locator('.legacy-review-dialog[open]');
  await expect(archive).toContainText('extra.zip');await archive.locator('summary').click();await archive.getByRole('button',{name:'Listar material técnico'}).click();
  await expect(archive).toContainText('notes.pdf');await archive.getByRole('button',{name:'Fechar',exact:true}).click();
  if(!await page.locator('.library-organize-menu').evaluate(d=>d.open))await page.locator('.library-organize-menu > summary').click();
  await page.getByRole('button',{name:'Organização em massa',exact:true}).click();
  const bulk=page.locator('.legacy-review-dialog[open]');
  await expect(bulk).toContainText('Proposta para aprovação');await bulk.locator('summary').click();
  const check=bulk.getByLabel('Aprovar proposta EDM010');await expect(check).not.toBeChecked();
  await expect(bulk.getByRole('button',{name:'Revisar e copiar (0)'})).toBeDisabled();
  await check.check();
  await app.evaluate(({dialog})=>{dialog.showMessageBox=async()=>({response:0});});
  await bulk.getByRole('button',{name:'Revisar e copiar (1)'}).click();
  await expect(bulk).toContainText('Organização cancelada. Nenhuma cópia realizada.');await expect(check).toBeChecked();
  await app.evaluate(({dialog})=>{dialog.showMessageBox=async()=>({response:1});});
  await bulk.getByRole('button',{name:'Revisar e copiar (1)'}).click();
  await expect(bulk).toContainText('1 placa(s) organizada(s)');await bulk.getByRole('button',{name:'Fechar',exact:true}).click();
  await expect(page.locator('.equipment-card')).toContainText('EDM-010');
  const {readFile}=await import('node:fs/promises');const dest=join(root,'Videogame','Sony','PlayStation 5','EDM-010');
  expect(await readFile(join(dest,'Boardview.bdv'))).toEqual(syntheticBoard);expect(await readFile(join(dest,'Esquema.pdf'))).toEqual(pdf);
  expect(await readFile(join(root,'EDM010.bdv'))).toEqual(syntheticBoard);expect(await readFile(join(root,'EDM010.pdf'))).toEqual(pdf);
 }finally{await app.close();}
});

test('desktop imports verified archive entries into one confirmed plate, not the entire archive',async({},testInfo)=>{
 test.skip(process.env.UPSTATION_SKIP_ELECTRON==='1','O ambiente não permite iniciar Electron');
 test.setTimeout(90000);
 const profile=testInfo.outputPath('profile'),root=testInfo.outputPath('materials');
 await mkdir(root,{recursive:true});
 const pdf=syntheticPdf('EDM-010 Sony PlayStation 5 R1');
 const bytes=zipFixture([{name:'EDM-010/board.bdv',bytes:syntheticBoard},{name:'EDM-010/manual.pdf',bytes:pdf},{name:'unused/other.pdf',bytes:syntheticPdf('OTHER')}]);
 await writeFile(join(root,'material.zip'),bytes);
 const executablePath=process.env.UPSTATION_TEST_EXECUTABLE;
 const app=await electron.launch({executablePath:executablePath?resolve(executablePath):undefined,args:[...(executablePath?[]:['.']),'--user-data-dir='+profile]});
 try{
  const page=await app.firstWindow();
  await app.evaluate(({dialog},path)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path]});dialog.showMessageBox=async()=>({response:1});},root);
  await page.getByRole('button',{name:'Biblioteca',exact:true}).click();
  await page.getByText('Gerenciar acervo',{exact:true}).click();
  await page.getByRole('button',{name:'Selecionar / alterar pasta da biblioteca'}).click();
  await expect(page.locator('[data-role=library-location]')).toContainText('materials');
  if(!await page.locator('.library-management').evaluate(d=>d.open))await page.getByText('Gerenciar acervo',{exact:true}).click();
  await page.getByRole('button',{name:'Atualizar catálogo'}).click();
  await expect(page.locator('[data-role=changes]')).toContainText('0 novos');
  const {readFile,readdir}=await import('node:fs/promises');
  const dest=join(root,'Videogame','Sony','PlayStation 5','EDM-010');
  async function review(){
   if(!await page.locator('.library-organize-menu').evaluate(d=>d.open))await page.locator('.library-organize-menu > summary').click();
   await page.getByRole('button',{name:'Compactados',exact:true}).click();
   const archive=page.locator('.legacy-review-dialog[open]');
   await expect(archive).toContainText('material.zip');
   await archive.locator('summary').click();
   await archive.getByRole('button',{name:'Listar material técnico'}).click();
   await archive.getByLabel(/EDM-010\/board.bdv/).check();
   await archive.getByLabel(/EDM-010\/manual.pdf/).check();
   await expect(archive.getByLabel(/unused\/other.pdf/)).not.toBeChecked();
   await archive.getByRole('button',{name:'Verificar documentos selecionados'}).click();
   await expect(archive).toContainText('2 documento(s) verificado(s)');
   expect(await readdir(root)).toEqual(['material.zip']);
   await archive.getByRole('button',{name:'Organizar documentos verificados'}).click();
   const form=page.locator('dialog[open] form.plate-identity-form');
   await expect(form.getByText('Identificar placa')).toBeVisible();
   await form.locator('[name=category]').fill('Videogame');
   await form.locator('[name=manufacturer]').fill('Sony');
   await form.locator('[name=family]').fill('PlayStation 5');
   await form.locator('[name=boardCode]').fill('EDM-010');
   return form;
  }
  let form=await review();await app.evaluate(({dialog})=>{dialog.showMessageBox=async()=>({response:0});});
  await form.getByRole('button',{name:'Revisar destino'}).click();await expect(form).not.toBeVisible();
  expect(await readdir(root)).toEqual(['material.zip']);
  form=await review();
  await app.evaluate(({dialog})=>{dialog.showMessageBox=async()=>({response:1});});
  await form.getByRole('button',{name:'Revisar destino'}).click();
  await expect.poll(async()=>await form.count()?((await form.locator('[role=alert]').textContent())||'Aguardando confirmação'):'Fechado',{timeout:15000}).toBe('Fechado');
  await expect(page.locator('.equipment-card')).toHaveCount(1);
  await expect(page.locator('.equipment-card')).toContainText('EDM-010');
  expect(await readFile(join(dest,'Boardview.bdv'))).toEqual(syntheticBoard);
  expect(await readFile(join(dest,'Esquema.pdf'))).toEqual(pdf);
  expect(await readFile(join(root,'material.zip'))).toEqual(bytes);
  const manifest=JSON.parse(await readFile(join(dest,'Identificacao.json'),'utf8'));
  expect(manifest.documents.map(d=>d.archiveOrigins[0].entryPath).sort()).toEqual(['EDM-010/board.bdv','EDM-010/manual.pdf']);
  expect(manifest.documents.every(d=>d.sources.length===0)).toBe(true);
 }finally{await app.close();}
});

test('desktop reviews several archives, saves approved plans and resumes the persistent queue after restart',async({},testInfo)=>{
 test.skip(process.env.UPSTATION_SKIP_ELECTRON==='1','O ambiente não permite iniciar Electron');
 test.setTimeout(90000);
 const profile=testInfo.outputPath('profile'),root=testInfo.outputPath('materials');
 await mkdir(root,{recursive:true});
 const board2=Buffer.from(syntheticBoard.toString().replace('Part R1','Part R2'));
 for(const [code,board] of [['EDM-010',syntheticBoard],['EDM-020',board2]]){
  await writeFile(join(root,code+'.zip'),zipFixture([{name:code+'/board.bdv',bytes:board},{name:code+'/schematic.pdf',bytes:syntheticPdf(code+' Sony PS5 R1')}]));
 }
 const executablePath=process.env.UPSTATION_TEST_EXECUTABLE;
 const launch=()=>electron.launch({executablePath:executablePath?resolve(executablePath):undefined,args:[...(executablePath?[]:['.']),'--user-data-dir='+profile]});
 let app=await launch();
 try{
  let page=await app.firstWindow();
  await app.evaluate(({dialog},path)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path]});dialog.showMessageBox=async()=>({response:1});},root);
  await page.getByRole('button',{name:'Biblioteca',exact:true}).click();await page.getByText('Gerenciar acervo',{exact:true}).click();
  await page.getByRole('button',{name:'Selecionar / alterar pasta da biblioteca'}).click();
  await expect(page.locator('[data-role=library-location]')).toContainText('materials');
  if(!await page.locator('.library-management').evaluate(d=>d.open))await page.getByText('Gerenciar acervo',{exact:true}).click();
  await page.getByRole('button',{name:'Atualizar catálogo'}).click();await expect(page.locator('[data-role=changes]')).toContainText('0 novos');
  if(!await page.locator('.library-organize-menu').evaluate(d=>d.open))await page.locator('.library-organize-menu > summary').click();
  await page.getByRole('button',{name:'Analisar compactados em massa'}).click();
  const mass=page.locator('.legacy-review-dialog[open]');
  await mass.getByLabel(/EDM-010.zip/).check();await mass.getByLabel(/EDM-020.zip/).check();
  await mass.getByRole('button',{name:'Analisar selecionados (2)'}).click();
  await expect(mass).toContainText('Análise concluída: 2 de 2');
  for(const code of ['EDM010','EDM020'])await mass.getByRole('checkbox',{name:new RegExp('Aprovar compactado.*'+code+'$')}).check();
  await mass.getByRole('button',{name:'Aprovar e adicionar à fila (2)'}).click();
  await expect(mass).toContainText('2 plano(s) aprovado(s) e salvo(s) na fila');
  const {stat,readFile}=await import('node:fs/promises');
  await expect(stat(join(root,'Videogame'))).rejects.toThrow();
  await mass.getByRole('button',{name:'Fechar',exact:true}).click();await app.close();
  app=await launch();page=await app.firstWindow();
  await page.getByRole('button',{name:'Biblioteca',exact:true}).click();
  if(!await page.locator('.library-management').evaluate(d=>d.open))await page.getByText('Gerenciar acervo',{exact:true}).click();
  if(!await page.locator('.library-organize-menu').evaluate(d=>d.open))await page.locator('.library-organize-menu > summary').click();
  await page.getByRole('button',{name:'Fila de organização',exact:true}).click();
  const queue=page.locator('.legacy-review-dialog[open]');await expect(queue).toContainText('2 pendente(s)');
  await queue.getByRole('button',{name:'Executar / retomar fila'}).click();
  await expect(queue).toContainText('2 placa(s) organizada(s)');
  await queue.getByRole('button',{name:'Fechar',exact:true}).click();
  for(const code of ['EDM-010','EDM-020']){
   const dest=join(root,'Videogame','Sony','PlayStation 5',code);
   expect(await readFile(join(dest,'Boardview.bdv'))).toEqual(code==='EDM-010'?syntheticBoard:board2);
   expect(JSON.parse(await readFile(join(dest,'Identificacao.json'),'utf8')).documents.length).toBe(2);
  }
 }finally{await app.close().catch(()=>{});}
});

test('v0.5.10 technical-only default, stable idle renderer, manual save and complete mode',async({page})=>{
 await page.setViewportSize({width:1200,height:820});await page.goto('/');
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.locator('#file').setInputFiles(file('stable.bdv',syntheticBoard));
 await expect(page.locator('#filename')).toHaveText('stable.bdv');
 await page.locator('#search').fill('R1.1');await page.locator('#results button').first().click();
 await page.locator('#tab-measurements').click();await page.locator('#value').fill('3.3');await page.locator('#save').click();
 const state=()=>page.evaluate(hash=>JSON.parse(localStorage.getItem('upstation-bv:'+hash)||'{}'),hash);
 await expect.poll(async()=>(await state()).measures?.length).toBe(1);expect((await state()).view).toBeUndefined();
 const canvas=page.locator('#board');const bounds=await canvas.boundingBox();
 await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);await page.mouse.wheel(0,-200);
 await page.waitForTimeout(500);const size=await canvas.evaluate(c=>[c.width,c.height]);
 const before=await canvas.evaluate(c=>c.toDataURL());await page.waitForTimeout(1200);
 expect(await canvas.evaluate(c=>[c.width,c.height])).toEqual(size);expect(await canvas.evaluate(c=>c.toDataURL())).toBe(before);
 expect((await state()).view).toBeUndefined();
 await page.locator('#board-settings').click();await page.locator('.save-controls summary').click();
 await page.getByLabel('Modo de salvamento').selectOption('manual');await page.locator('#close-settings').click();
 await page.locator('#value').fill('5');await page.locator('#save').click();
 await expect(page.locator('#history')).toContainText('5 V');expect((await state()).measures.length).toBe(1);
 await page.keyboard.press('Control+s');await expect.poll(async()=>(await state()).measures.length).toBe(2);expect((await state()).view.zoom).toBeGreaterThan(0);
 await page.locator('#board-settings').click();if(!await page.locator('.save-controls').evaluate(d=>d.open))await page.locator('.save-controls summary').click();
 await page.getByLabel('Modo de salvamento').selectOption('complete');await page.locator('#close-settings').click();
 await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);const old=(await state()).view.zoom;await page.mouse.wheel(0,-120);
 await expect.poll(async()=>(await state()).view.zoom).toBeGreaterThan(old);expect(errors).toEqual([]);
});

test('v0.5.10 desktop candidate search and explicit remembered pair; management is collapsed',async({},testInfo)=>{
 test.skip(process.platform!=='win32'&&!process.env.UPSTATION_TEST_EXECUTABLE,'Windows Electron validation');
 const root=testInfo.outputPath('candidate-materials'),profile=testInfo.outputPath('candidate-profile'),folder=join(root,'Notebook','Acer','Nitro','LA-K181P'),candidate=join(folder,'Candidatos');
 await mkdir(candidate,{recursive:true});await mkdir(profile,{recursive:true});
 const pdf=syntheticPdf(),pdfHash=createHash('sha256').update(pdf).digest('hex');
 await writeFile(join(candidate,'board.bdv'),syntheticBoard);await writeFile(join(candidate,'schematic.pdf'),pdf);
 await writeFile(join(folder,'Documentos_Candidatos.json'),JSON.stringify({schemaVersion:1,category:'Notebook',groupKey:'LAK181P',displayCode:'LA-K181P',manufacturerFolder:'Acer',modelFolder:'Nitro',candidateDocuments:[{path:'Candidatos/board.bdv',sizeBytes:syntheticBoard.length,sha256:hash,originalName:'Acer Nitro original boardview.bdv',kinds:['boardview'],revisions:['1.0']},{path:'Candidatos/schematic.pdf',sizeBytes:pdf.length,sha256:pdfHash,originalName:'Acer Nitro original esquema.pdf',kinds:['esquema'],revisions:['1.0']}]}));
 await writeFile(join(profile,'sources.json'),JSON.stringify([{id:'fixture',path:root,type:'personal'}]));await writeFile(join(profile,'active-library.json'),JSON.stringify({path:root}));
 const executablePath=process.env.UPSTATION_TEST_EXECUTABLE;
 const app=await electron.launch({executablePath:executablePath?resolve(executablePath):undefined,args:[...(executablePath?[]:['.']),'--user-data-dir='+profile]});
 try{
  const page=await app.firstWindow();await expect(page.locator('.brand small')).toContainText('0.5.18');
  await page.evaluate(()=>window.upstationLibrary.scan());await page.getByRole('button',{name:'Biblioteca',exact:true}).click();
  await expect(page.locator('.library-management')).not.toHaveAttribute('open','');
  await page.getByLabel('Pesquisar biblioteca').fill('LA--K181P');await page.getByRole('button',{name:'Com BV',exact:true}).click();
  const card=page.locator('.equipment-card');await expect(card).toHaveCount(1);await expect(card).toContainText('1 boardview');
  await card.getByRole('button',{name:'Abrir equipamento',exact:true}).click();
  const picker=page.locator('#library-panel dialog[open]');await expect(picker).toContainText('compatibilidade elétrica');
  await picker.getByRole('checkbox').check();await picker.getByRole('button',{name:'Abrir',exact:true}).click();
  await expect(page.locator('#filename')).toHaveText('board.bdv');await expect(page.locator('#pdf-status')).toHaveText('schematic.pdf');
  await page.getByRole('button',{name:'Biblioteca',exact:true}).click();
  await card.getByRole('button',{name:'Abrir equipamento',exact:true}).click();await expect(page.locator('#library-panel')).toBeHidden();
  // Explicit physical association uses the same confirmed import transaction.
  await page.getByRole('button',{name:'Biblioteca',exact:true}).click();
  await card.getByText('Detalhes e documentos',{exact:true}).click();
  await card.getByRole('button',{name:'Escolher documentos',exact:true}).click();
  await picker.getByRole('checkbox').check();
  await picker.getByRole('button',{name:'Confirmar e organizar',exact:true}).click();
  const organize=page.locator('#library-panel dialog[open]').filter({has:page.getByRole('heading',{name:'Identificar placa',exact:true})});
  await expect(organize).toBeVisible();
  for(const [field,value] of [['category','Notebook'],['manufacturer','Acer'],['family','Nitro'],['boardCode','LA-K181P']])await organize.locator('input[name="'+field+'"]').fill(value);
  await app.evaluate(({dialog})=>{dialog.showMessageBox=async()=>({response:1});});
  await organize.getByRole('button',{name:'Revisar destino'}).click();
  await expect(page.locator('#library-panel')).toBeHidden();
  const {readFile}=await import('node:fs/promises');
  expect(await readFile(join(folder,'Boardview.bdv'))).toEqual(syntheticBoard);
  expect(await readFile(join(folder,'Esquema.pdf'))).toEqual(pdf);
  expect(await readFile(join(candidate,'board.bdv'))).toEqual(syntheticBoard);
  expect(await readFile(join(candidate,'schematic.pdf'))).toEqual(pdf);
  await page.getByRole('button',{name:'Biblioteca',exact:true}).click();
  await expect(card).toHaveCount(1);
  await card.getByRole('button',{name:'Abrir equipamento',exact:true}).click();
  await expect(page.locator('#library-panel')).toBeHidden();
 }finally{await app.close();}
});

test('v0.5.10 desktop opens Windows shell files on cold start and second instance',async({},testInfo)=>{
 test.skip(process.platform!=='win32'&&!process.env.UPSTATION_TEST_EXECUTABLE,'Windows Electron validation');
 const {spawn}=await import('node:child_process');
 const profile=testInfo.outputPath('shell-profile'),root=testInfo.outputPath('shell-files');await mkdir(root,{recursive:true});
 const first=join(root,'Primeira revisão 1.bdv.bdv'),second=join(root,'Segunda revisão 2.bdv');
 await writeFile(first,syntheticBoard);await writeFile(second,Buffer.from(syntheticBoard.toString().replace('Part R1','Part R2')));
 const executablePath=process.env.UPSTATION_TEST_EXECUTABLE;
 const args=[...(executablePath?[]:['.']),'--user-data-dir='+profile];
 const app=await electron.launch({executablePath:executablePath?resolve(executablePath):undefined,args:[...args,first]});
 try{
  const page=await app.firstWindow();await expect(page.locator('#filename')).toHaveText('Primeira revisão 1.bdv.bdv');
  const exe=await app.evaluate(({app})=>app.getPath('exe'));
  const child=spawn(exe,[...args,second],{cwd:process.cwd(),stdio:'ignore',windowsHide:true});child.unref();
  await expect(page.locator('#filename')).toHaveText('Segunda revisão 2.bdv');
  await expect(page.locator('#board-tabs')).toContainText('Primeira revisão 1.bdv.bdv');
 }finally{await app.close();}
});

// Revalidate the complete Windows suite after the queue navigation correction.

test('v0.5.12 manual calculator, face flip and PDF text selection shortcuts',async({page})=>{
 await page.setViewportSize({width:1280,height:820});
 await page.goto('/');
 await page.locator('#studio-more summary').click();await page.getByRole('button',{name:'Calculadora',exact:true}).click();
 await page.locator('#resistor-code').fill('75B');
 await expect(page.locator('#resistor-result')).toHaveText('5,9 kΩ');
 await page.locator('#resistor-code').fill('1004');
 await expect(page.locator('#resistor-result')).toHaveText('1 MΩ');
 await page.getByRole('button',{name:'Divisor',exact:true}).click();
 await page.locator('#resistor-v').fill('5');
 await page.locator('#resistor-r1').fill('7,5');
 await page.locator('#resistor-r2').fill('1');
 await expect(page.locator('#resistor-result')).toContainText('0,588235');
 await page.locator('#resistor-dialog [data-close]').click();
 await page.locator('#file').setInputFiles(file('face-test.bdv',syntheticNetBoard));
 await expect(page.locator('#filename')).toHaveText('face-test.bdv');
 await page.locator('[data-side="TOP"]').click();
 await page.locator('#board').focus();
 await page.keyboard.press('Space');
 await expect(page.locator('[data-side="BOTTOM"]')).toHaveAttribute('aria-pressed','true');
 await page.keyboard.press('Space');
 await expect(page.locator('[data-side="TOP"]')).toHaveAttribute('aria-pressed','true');
 await chooseWorkspace(page,'pdf');
 await page.locator('#pdf-files').setInputFiles(file('selection.pdf',syntheticPdf(),'application/pdf'));
 const span=page.locator('#pdf-pages .textLayer span').first();
 await expect(span).toContainText('R1 VCC GND');
 await span.evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);const s=window.getSelection();s.removeAllRanges();s.addRange(r);});
 // Focus PDF via its visible scroll area without clearing the selection.
 await span.hover();
 await page.keyboard.press('Control+f');
 await expect(page.locator('#pdf-query')).toHaveValue('R1 VCC GND');
});

test('v0.5.12 independent route import, result, removal and undo',async({page})=>{
 await page.goto('/');
 await page.locator('#file').setInputFiles(file('synthetic.bdv',syntheticBoard));
 await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
 await page.locator('#tab-diagnostic').click();
 const route=(label)=>({board:{sha256:hash},requests:[{net:'GND',instruction:label,stage:'standby'}]});
 await openTechnicalSettings(page,true);
 await page.locator('#import').setInputFiles(json('first.json',route('Etapa A')));
 await page.getByRole('button',{name:'Incorreto Etapa A'}).click();
 await expect(page.getByRole('button',{name:'Incorreto Etapa A'})).toHaveAttribute('aria-pressed','true');
 await page.locator('#import').setInputFiles(json('second.json',route('Etapa B')));
 await page.getByRole('button',{name:'Manter separado',exact:true}).click();
 await expect(page.locator('#requests')).toContainText('Etapa B');
 await expect(page.locator('#requests')).not.toContainText('Etapa A');
 await page.getByLabel('Roteiro ativo').selectOption({label:'first'});
 await expect(page.getByRole('button',{name:'Incorreto Etapa A'})).toHaveAttribute('aria-pressed','true');
 await page.locator('#requests summary').filter({hasText:'Gerenciar roteiro'}).click();
 await page.getByRole('button',{name:'Remover roteiro',exact:true}).click();
 await page.getByRole('dialog',{name:'Confirmar alteração do roteiro'}).getByRole('button',{name:'Confirmar',exact:true}).click();
 await expect(page.locator('#requests')).toContainText('Etapa B');
 await closeTechnicalSettings(page);
 await page.locator('#studio-more summary').click();await page.getByRole('button',{name:'Desfazer',exact:true}).click();
 await openTechnicalSettings(page,true);
 await expect(page.getByLabel('Roteiro ativo').locator('option')).toHaveCount(2);
 await page.getByLabel('Roteiro ativo').selectOption({label:'first'});
 await expect(page.getByRole('button',{name:'Incorreto Etapa A'})).toHaveAttribute('aria-pressed','true');
 await page.locator('#import').setInputFiles(json('replacement.json',route('Etapa C')));
 await page.getByRole('button',{name:'Substituir roteiro atual',exact:true}).click();
 await expect(page.locator('#requests')).toContainText('Etapa C');
 await expect(page.getByLabel('Roteiro ativo').locator('option')).toHaveCount(2);
});

test('v0.5.12 component opacity and optional minimap persist',async({page})=>{
 await page.goto('/');
 await page.locator('#file').setInputFiles(file('synthetic.bdv',syntheticBoard));
 await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
 await openAppearance(page);
 const opacity=page.getByLabel('Opacidade do corpo dos componentes');
 await expect(opacity).toHaveValue('0.85');
 await opacity.fill('0.42');
 await page.getByRole('dialog',{name:'Aparência da placa'}).getByRole('button',{name:'Fechar',exact:true}).click();
 await page.locator('#board-settings').click();
 await page.getByLabel('Minimapa',{exact:true}).check();
 await page.locator('#close-settings').click();
 await expect(page.locator('#board-minimap')).toBeVisible();
 await page.reload();
 await openAppearance(page);
 await expect(page.getByLabel('Opacidade do corpo dos componentes')).toHaveValue('0.42');
});

test('v0.5.13 PDF canvas and selectable text retain common page coordinates after zoom and rotation',async({page})=>{
 await page.goto('/');
 await chooseWorkspace(page,'pdf');
 await page.locator('#pdf-files').setInputFiles(file('alignment.pdf',syntheticPdf(),'application/pdf'));
 const pdfPage=page.locator('#pdf-pages .page[data-page-number="1"]');
 await expect(pdfPage.locator('.textLayer span').first()).toContainText('R1 VCC GND');
 const aligned=async(rotated=false)=>{
  await expect.poll(async()=>pdfPage.evaluate((el,rotated)=>{
   const c=el.querySelector('canvas'),t=el.querySelector('.textLayer'),span=t?.querySelector('span');
   if(!c||!t||!span||!c.width)return false;
   const s=parseFloat(getComputedStyle(el).getPropertyValue('--scale-factor'));
   if(!Number.isFinite(s))return false;
   const b=c.getBoundingClientRect(),r=t.getBoundingClientRect();
   const width=(rotated?160:250)*s,height=(rotated?250:160)*s;
   return getComputedStyle(el).boxSizing==='content-box'&&Math.abs(b.width-width)<=2&&Math.abs(b.height-height)<=2&&Math.abs(r.width-b.width)<=2&&Math.abs(r.height-b.height)<=2&&Math.abs(r.left-b.left)<=2&&Math.abs(r.top-b.top)<=2;
  },rotated)).toBe(true);
 };
 await aligned();
 // Check an actual DOM selection against dark glyph pixels on the rendered PDF,
 // not merely the presence of a searchable string.
 await expect.poll(()=>pdfPage.evaluate(el=>{
  const span=el.querySelector('.textLayer span'),c=el.querySelector('canvas');
  if(!span?.firstChild||span.firstChild.nodeType!==Node.TEXT_NODE||!c)return false;
  const i=span.textContent.indexOf('VCC');if(i<0)return false;
  const range=document.createRange();range.setStart(span.firstChild,i);range.setEnd(span.firstChild,i+3);
  const r=range.getBoundingClientRect(),b=c.getBoundingClientRect();
  const x=Math.max(0,Math.floor((r.x-b.x)*c.width/b.width)),y=Math.max(0,Math.floor((r.y-b.y)*c.height/b.height));
  const w=Math.min(c.width-x,Math.ceil(r.width*c.width/b.width)),h=Math.min(c.height-y,Math.ceil(r.height*c.height/b.height));
  if(w<1||h<1)return false;
  const pixels=c.getContext('2d').getImageData(x,y,w,h).data;let ink=0;
  for(let j=0;j<pixels.length;j+=4)if(pixels[j]<100&&pixels[j+1]<100&&pixels[j+2]<100&&pixels[j+3]>128)ink++;
  return ink>5&&range.toString()==='VCC';
 })).toBe(true);
 await page.locator('#pdf-plus').click();await page.locator('#pdf-plus').click();
 await aligned();
 await pdfMenuAction(page,'#pdf-rotate');
 await aligned(true);
 await openPdfSearch(page);await page.locator('#pdf-query').fill('VCC');await page.locator('#pdf-find').click();
 await expect(pdfPage.locator('.highlight.selected')).toHaveText('VCC');
});

test('v0.5.13 component coloring can be disabled and persists',async({page})=>{
 await page.goto('/');
 await openAppearance(page);
 await page.locator('summary').filter({hasText:'Cores por tipo de componente'}).click();
 const toggle=page.getByLabel('Colorir corpos por tipo');
 await expect(toggle).toBeChecked();await toggle.uncheck();
 await page.reload();
 await openAppearance(page);
 await page.locator('summary').filter({hasText:'Cores por tipo de componente'}).click();
 await expect(page.getByLabel('Colorir corpos por tipo')).not.toBeChecked();
});

test('v0.5.14 inspector modes preserve one inspector, collapsed rail, float movement and reset',async({page})=>{
 await page.setViewportSize({width:1280,height:800});await page.goto('/');
 const mode=page.getByLabel('Modo do painel da placa');
 await expect(mode).toHaveValue('fixed');
 await chooseInspectorMode(page,'collapsed');await expect(page.locator('aside.right')).toBeHidden();await expect(page.locator('#inspector-rail')).toBeVisible();
 await page.getByRole('button',{name:'Exibir painel: Medições'}).click();await expect(mode).toHaveValue('fixed');await expect(page.locator('#panel-measurements')).toBeVisible();
 await chooseInspectorMode(page,'floating');await expect(page.locator('aside.right')).toBeVisible();await expect(page.locator('main')).toHaveClass(/board-panels-floating/);
 const before=await page.locator('aside.right').boundingBox();await page.getByRole('button',{name:'Mover painel'}).press('ArrowLeft');const after=await page.locator('aside.right').boundingBox();expect(after.x).toBeLessThan(before.x);
 await page.getByLabel('Opacidade do painel flutuante').fill('0.65');await expect(page.locator('aside.right')).toHaveCSS('opacity','0.65');
 await page.reload();await expect(mode).toHaveValue('floating');await expect(page.locator('aside.right')).toHaveCSS('opacity','0.65');
 await page.getByRole('button',{name:'Restaurar posição'}).click();await expect(page.locator('aside.right')).toHaveCSS('opacity','1');
 await chooseInspectorMode(page,'fixed');await expect(page.locator('aside.right')).toHaveCount(1);await expect(page.locator('main')).not.toHaveClass(/board-panels-floating/);
});
test('v0.5.14 optional pulse ends and selection does not animate indefinitely',async({page})=>{
 await page.goto('/');
 await page.locator('#file').setInputFiles(file('synthetic.bdv',syntheticBoard));
 await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
 await openAppearance(page);
 await page.locator('#location-pulse-enabled').check();
 await page.locator('dialog[open]').getByRole('button',{name:'Fechar',exact:true}).click();
 await page.emulateMedia({reducedMotion:'no-preference'});const activated=await page.evaluate(async()=>{const m=await import('/app.js');return m.exactBoardTarget('R1',true)&&!document.getElementById('location-pulse').hidden;});expect(activated).toBe(true);
 await expect(page.locator('#location-pulse')).toBeHidden({timeout:3000});
 await expect(page.locator('#selection')).toContainText('R1');
});

test('v0.5.16 symptom-first diagnostic: exact target, protected references and independent case results',async({page})=>{
 await page.goto('/');
 await page.locator('#file').setInputFiles(file('synthetic.bdv',syntheticBoard));
 await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
 await page.locator('#tab-diagnostic').click();
 await expect(page.locator('.technical-panel').first()).toContainText('Nenhum diagnóstico cadastrado');
 await expect(page.getByRole('button',{name:'Backup técnico',exact:true})).toBeHidden();
 const settings=await openTechnicalSettings(page);
 await expect(settings.getByText('Proteger listagens técnicas contra edição')).toBeVisible();
 await expect(settings.getByRole('checkbox').first()).toBeChecked();
 await expect(settings.getByRole('button',{name:'+ Novo método',exact:true})).toBeHidden();
 page.once('dialog',d=>d.accept());
 await page.getByLabel('Importar material técnico').setInputFiles(json('method.json',{schema:'upstation-technical/v1',board:{sha256:hash},methods:[{id:'test-method',version:1,title:'START · Standby',kind:'start',routes:['standby'],steps:[{id:'one',signal:'GND',reference:'0 V',instruction:'Primeiro teste',status:'documented',evidence:['synthetic'],condition:'Standby',target:{kind:'net',id:'2'}},{id:'two',signal:'Segundo sinal',reference:'3,3 V',instruction:'Segundo teste',status:'inferred',evidence:[]}]}]}));
 await expect.poll(()=>page.evaluate(h=>JSON.parse(localStorage.getItem('upstation-technical:'+h)||'{}').methods?.length,hash)).toBe(1);
 await closeTechnicalSettings(page);
 await page.getByRole('button',{name:'Não liga',exact:true}).click();
 await expect(page.locator('.diagnostic-row-active .diagnostic-step')).toContainText('GND');
 await expect(page.locator('.diagnostic-row-active .diagnostic-step')).toContainText('0 V');
 await page.getByRole('button',{name:'✓ Correto',exact:true}).click();
 await expect(page.locator('.diagnostic-row-active .diagnostic-step')).toContainText('Segundo sinal');
 await page.locator('.diagnostic-step').first().click();
 await expect(page.locator('.diagnostic-row-active .diagnostic-step')).toContainText('GND');
 await page.getByRole('button',{name:'Voltar aos diagnósticos'}).click();
 await expect(page.getByRole('button',{name:'Imagem no fundo',exact:true})).toHaveCount(0);
 await expect(page.locator('.diagnostic-unavailable')).toHaveCount(0);
 const saved=await page.evaluate(h=>({knowledge:JSON.parse(localStorage.getItem('upstation-technical:'+h)),activity:JSON.parse(localStorage.getItem('upstation-technical-activity:'+h))}),hash);
 expect(saved.knowledge.methods[0].steps[0].result).toBeUndefined();
 expect(Object.values(saved.activity)[0].results.one.result).toBe('correct');
});

test('v0.5.17 reference layer stays visible outside diagnostics with type, condition and enable controls',async({page})=>{
 await page.addInitScript(()=>{
  const original=CanvasRenderingContext2D.prototype.fillText;
  window.measureDraws=[];
  CanvasRenderingContext2D.prototype.fillText=function(value,...args){if(this.canvas.id==='board'&&['3,3 V','0,42 V','470 Ω'].includes(value))window.measureDraws.push(value);return original.call(this,value,...args);};
 });
 await page.goto('/');
 await page.locator('#file').setInputFiles(file('synthetic.bdv',syntheticBoard));
 await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
 const step=(id,reference,measurementType)=>({id,signal:'VIN',reference,measurementType,instruction:'Synthetic',status:'documented',evidence:['synthetic'],condition:'Standby',target:{kind:'pad',id:'p0'}});
 await openTechnicalSettings(page);page.once('dialog',d=>d.accept());
 await page.getByLabel('Importar material técnico').setInputFiles(json('values.json',{schema:'upstation-technical/v1',board:{sha256:hash},methods:[{id:'layer',version:1,title:'Synthetic',kind:'circuit',steps:[step('v','3,3 V','Tensão'),step('d','0,42 V','Modo diodo'),step('r','470 Ω','Resistência')]}]}));
 await expect.poll(()=>page.evaluate(h=>JSON.parse(localStorage.getItem('upstation-technical:'+h)||'{}').methods?.length,hash)).toBe(1);
 await closeTechnicalSettings(page);
 await page.locator('#tab-pads').click();
 // Focus and magnify the synthetic pad until pad-sized glyphs fit.
 await page.locator('#search').fill('R1.1');await page.locator('#results button').first().click();
 for(let i=0;i<10;i++)await page.locator('#zoom-in').click();
 await expect(page.locator('#measure-layer-toggle')).toHaveAttribute('aria-pressed','true');
 await expect.poll(()=>page.evaluate(()=>window.measureDraws.includes('3,3 V'))).toBeTruthy();
 await page.evaluate(()=>window.measureDraws=[]);
 await page.locator('#measure-layer-type').selectOption('Modo diodo');
 await expect.poll(()=>page.evaluate(()=>window.measureDraws.includes('0,42 V'))).toBeTruthy();
 await page.evaluate(()=>window.measureDraws=[]);
 await page.locator('#measure-layer-type').selectOption('Resistência');
 await expect.poll(()=>page.evaluate(()=>window.measureDraws.includes('470 Ω'))).toBeTruthy();
 await page.locator('#measure-layer-toggle').click();await expect(page.locator('#measure-layer-toggle')).toHaveAttribute('aria-pressed','false');
 await page.evaluate(()=>window.measureDraws=[]);
 await page.locator('#zoom-out').click();await page.waitForTimeout(150);
 expect(await page.evaluate(()=>window.measureDraws)).toEqual([]);
 await page.reload();await expect(page.locator('#measure-layer-toggle')).toHaveAttribute('aria-pressed','false');
 await expect(page.locator('#measure-layer-type')).toHaveValue('Resistência');
});

test('v0.5.17 manual import recovers missing route without replacing local steps',async({page})=>{
 await page.goto('/');await page.locator('#file').setInputFiles(file('synthetic.bdv',syntheticBoard));await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
 const step={id:'a',signal:'Local',reference:'3,3 V',instruction:'Local edit',status:'documented',evidence:['synthetic'],condition:'Standby',target:{kind:'pad',id:'p0'}};
 const base={id:'dock',version:2,title:'Dock local',kind:'symptom',steps:[step]};
 const doc=m=>({schema:'upstation-technical/v1',board:{sha256:hash},methods:[m]});
 await openTechnicalSettings(page);page.once('dialog',d=>d.accept());await page.getByLabel('Importar material técnico').setInputFiles(json('local.json',doc(base)));
 await expect.poll(()=>page.evaluate(h=>JSON.parse(localStorage.getItem('upstation-technical:'+h)||'{}').methods?.length,hash)).toBe(1);
 const listener=d=>d.accept();page.on('dialog',listener);
 await page.getByLabel('Importar material técnico').setInputFiles(json('route.json',doc({...base,title:'Imported',routes:['dock'],steps:[{...step,reference:'1,8 V'}]})));
 await expect.poll(()=>page.evaluate(h=>JSON.parse(localStorage.getItem('upstation-technical:'+h)).methods[0].routes,hash)).toEqual(['dock']);page.off('dialog',listener);
 await closeTechnicalSettings(page);await page.getByRole('button',{name:'Sem imagem na dock',exact:true}).click();
 await expect(page.locator('.diagnostic-row-active .diagnostic-step')).toContainText('3,3 V');
});

test('v0.5.17 bench navigation and settings are compact, original controls remain accessible',async({page})=>{
 await page.setViewportSize({width:1426,height:900});
 await page.goto('/');
 await expect(page.locator('#board-settings')).toHaveAccessibleName('Configurações');
 await expect(page.locator('#board-options')).toBeHidden();
 await expect(page.getByRole('button',{name:'Aparência',exact:true})).toBeHidden();
 await expect(page.locator('#technical-manage-button')).toBeHidden();
 await page.locator('#file').setInputFiles(file('synthetic.bdv',syntheticBoard));await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
 await openSettings(page);
 for(const name of ['Aparência','Gerenciar dados técnicos'])await expect(page.getByRole('button',{name,exact:true})).toBeVisible();
 await page.locator('#close-settings').click();
 await expect(page.locator('.inspector-tabs [role=tab]:visible')).toHaveCount(4);
 await expect(page.locator('#tab-notes')).toBeHidden();
 await expect(page.locator('#tab-repairs')).toBeHidden();
 await chooseWorkspace(page,'both');await expect(page.locator('[data-workspace-mode=both]')).toHaveAttribute('aria-pressed','true');
 await chooseWorkspace(page,'board');await expect(page.locator('[data-workspace-mode=board]')).toHaveAttribute('aria-pressed','true');
 await page.locator('#board').focus();await page.keyboard.press('/');await expect(page.locator('#search')).toBeFocused();
 await page.locator('#search').fill('R1.1');await page.keyboard.press('Enter');await expect(page.locator('#selection')).toContainText('R1');
 await page.locator('#board').focus();await page.keyboard.press('Shift+F10');await expect(page.locator('#board-context')).toBeVisible();
 await page.keyboard.press('ArrowDown');await page.keyboard.press('Escape');await expect(page.locator('#board-context')).toBeHidden();await expect(page.locator('#board')).toBeFocused();
 await openSecondaryInspector(page,'Notas e marcadores');await expect(page.locator('#panel-notes')).toBeVisible();
 await page.locator('#studio-diagnostic').click();await expect(page.locator('#panel-diagnostic')).toBeVisible();await expect(page.locator('#tab-notes')).toBeHidden();
 await expect(page.locator('.inspector-header')).toBeHidden();await expect(page.locator('#technical-manage-button')).toBeHidden();
 const sizes=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth}));expect(sizes.scroll).toBeLessThanOrEqual(sizes.width);
});

test('v0.5.17 fixed panel can resize by dragging keyboard and reset, and mode is accessible directly',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await page.goto('/');
 const handle=page.locator('#inspector-fixed-resize'),right=page.locator('aside.right');
 await expect(handle).toBeVisible();await expect.poll(async()=>Math.round((await right.boundingBox()).width)).toBe(320);
 const r=await handle.boundingBox();await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();await page.mouse.move(r.x-90,r.y+r.height/2);await page.mouse.up();
 await expect.poll(async()=>Math.round((await right.boundingBox()).width)).toBeGreaterThan(390);
 const width=Math.round((await right.boundingBox()).width);await page.reload();await expect.poll(async()=>Math.round((await right.boundingBox()).width)).toBe(width);
 await handle.dblclick();await expect.poll(async()=>Math.round((await right.boundingBox()).width)).toBe(320);
 await handle.press('ArrowLeft');await expect.poll(async()=>Math.round((await right.boundingBox()).width)).toBe(336);
 await page.locator('#studio-panel-choice summary').click();await page.locator('#studio-panel-choice').getByRole('button',{name:'Flutuante',exact:true}).click();
 await expect(handle).toBeHidden();await expect(page.locator('main')).toHaveClass(/board-panels-floating/);
 await page.getByRole('button',{name:'Recolher painel flutuante'}).click();await expect(right).toBeHidden();
 await page.locator('#studio-panel-choice summary').click();await page.locator('#studio-panel-choice').getByRole('button',{name:'Fixo',exact:true}).click();
 await expect(handle).toBeVisible();await expect.poll(async()=>Math.round((await right.boundingBox()).width)).toBe(336);
 await chooseWorkspace(page,'both');await expect(handle).toBeVisible();await expect.poll(async()=>Math.round((await right.boundingBox()).width)).toBe(336);
 await chooseWorkspace(page,'pdf');await expect(handle).toBeHidden();
});
test('v0.5.17 unified file opener handles PDF without a redundant header button',async({page})=>{
 await page.goto('/');await expect(page.locator('#file')).toHaveAttribute('accept',/\.pdf/);
 await expect(page.getByRole('button',{name:'Esquemas PDF',exact:true})).toBeHidden();
 await page.locator('#file').setInputFiles(file('unified.pdf',syntheticPdf(),'application/pdf'));
 await expect(page.locator('#pdf-status')).toHaveText('unified.pdf');
 await expect(page.locator('[data-workspace-mode=pdf]')).toHaveAttribute('aria-pressed','true');
 await page.locator('#file').setInputFiles(file('unified.bdv',syntheticBoard));
 await expect(page.locator('#filename')).toHaveText('unified.bdv');
 await expect(page.locator('[data-workspace-mode=board]')).toHaveAttribute('aria-pressed','true');
});

test('v0.5.18 long sequences expand and confirm inline; copy only checked steps',async({page})=>{
 await page.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.copiedSection=value;}}});});
 await page.goto('/');await page.locator('#file').setInputFiles(file('synthetic.bdv',syntheticBoard));await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
 const steps=Array.from({length:34},(_,i)=>({id:'step-'+i,signal:'SIGNAL_'+i,reference:'3,3 V',instruction:'Teste',status:'documented',evidence:['synthetic'],condition:'Standby',target:{kind:'pad',id:'p0'}}));
 await openTechnicalSettings(page);page.once('dialog',d=>d.accept());await page.getByLabel('Importar material técnico').setInputFiles(json('long.json',{schema:'upstation-technical/v1',board:{sha256:hash},methods:[{id:'long',version:1,title:'START · Standby',kind:'start',routes:['standby'],steps}]}));
 await expect.poll(()=>page.evaluate(h=>JSON.parse(localStorage.getItem('upstation-technical:'+h)||'{}').methods?.length,hash)).toBe(1);await closeTechnicalSettings(page);
 await page.locator('#tab-diagnostic').click();await page.getByRole('button',{name:'Não liga',exact:true}).click();
 await page.locator('.diagnostic-step').nth(25).click();
 const active=page.locator('.diagnostic-row-active');await expect(active).toContainText('SIGNAL_25');
 await active.getByText('Valor medido / observação').click();
 await active.getByLabel('Valor medido').fill('0 V');await active.getByLabel('Observação').fill('Ausente');
 await active.getByRole('button',{name:'✗ Incorreto',exact:true}).click();
 await expect(active).toContainText('SIGNAL_25');
 await page.getByRole('button',{name:'Copiar sessão',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>window.copiedSection)).toContain('SIGNAL_25');
 const copied=await page.evaluate(()=>window.copiedSection);expect(copied).toContain('INCORRETO');expect(copied).toContain('Medido: 0 V');expect(copied).toContain('Ausente');expect(copied).not.toContain('SIGNAL_24');
 await expect(page.locator('#measure-layer-phase')).toHaveValue('standby');await page.locator('#measure-layer-phase').selectOption('post-standby');
 await expect(page.locator('#measure-layer-phase')).toHaveValue('post-standby');
});

test('v0.5.18 dynamic defects: incremental import, optional subgroups, direct tests, protected reordering and deletion',async({page})=>{
 await page.goto('/');await page.locator('#file').setInputFiles(file('synthetic.bdv',syntheticBoard));await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
 await page.locator('#tab-diagnostic').click();await expect(page.locator('.diagnostic-home .diagnostic-method')).toHaveCount(0);
 const step={id:'a',signal:'TEST_NET',reference:'3,3 V',instruction:'Fixture',condition:'Standby',status:'documented',evidence:['synthetic'],target:{kind:'pad',id:'p0'}};
 const m=(id,title,kind,order,diagnosis)=>({id,title,version:1,kind,order,...(diagnosis===undefined?{}:{diagnosis}),steps:[step]});
 const doc=(methods,removed=[])=>({schema:'upstation-technical/v1',board:{sha256:hash},methods,removed});
 const settings=await openTechnicalSettings(page);
 const add=async(name,data)=>{page.once('dialog',d=>d.accept());await page.getByLabel('Importar material técnico').setInputFiles(json(name,data));};
 await add('first.json',doc([m('flat','E006','symptom',10),m('one','SMC 00B1','symptom',30,{category:'Erros',subcategory:'SMC'}),m('start','START primário','start',20),m('ic','CI sintético','circuit',50)]));
 await expect.poll(()=>page.evaluate(h=>JSON.parse(localStorage.getItem('upstation-technical:'+h)||'{}').methods?.length,hash)).toBe(4);
 await add('incremental.json',doc([m('two','POST 01','symptom',40,{category:'Erros',subcategory:'POST OUT'})]));
 await expect.poll(()=>page.evaluate(h=>JSON.parse(localStorage.getItem('upstation-technical:'+h)||'{}').methods?.length,hash)).toBe(5);
 await expect(settings.getByText('Gerenciar roteiros',{exact:true})).toHaveCount(0);await closeTechnicalSettings(page);
 await expect(page.locator('.diagnostic-symptoms>.diagnostic-method')).toHaveText('E006');
 await expect(page.getByText('Erros',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Não liga',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'E006',exact:true}).click();await expect(page.locator('.diagnostic-row-active .diagnostic-step')).toContainText('TEST_NET');
 await page.getByRole('button',{name:'✓ Correto',exact:true}).click();await page.getByRole('button',{name:'Voltar aos diagnósticos'}).click();
 await page.locator('.diagnostic-group>summary').filter({hasText:/^Erros$/}).click();await page.locator('.diagnostic-group>summary').filter({hasText:/^SMC$/}).click();await page.getByRole('button',{name:'SMC 00B1',exact:true}).click();
 await expect(page.locator('.diagnostic-row-active .diagnostic-step')).toContainText('TEST_NET');await page.getByRole('button',{name:'Voltar aos diagnósticos'}).click();
 await page.locator('.diagnostic-tabs button[data-mode=start]').click();await expect(page.getByRole('button',{name:'START primário',exact:true})).toBeVisible();
 await page.locator('.diagnostic-tabs button[data-mode=circuits]').click();await expect(page.getByRole('button',{name:'CI sintético',exact:true})).toBeVisible();
 await openTechnicalSettings(page);page.once('dialog',d=>d.accept());await settings.getByRole('checkbox').first().uncheck();
 await settings.getByText('Gerenciar roteiros',{exact:true}).click();const row=settings.locator('.technical-manage-row[data-method-id="flat"]');
 await row.getByRole('button',{name:'Descer roteiro E006'}).click();
 await expect.poll(()=>page.evaluate(h=>JSON.parse(localStorage.getItem('upstation-technical:'+h)).methods.find(m=>m.id==='flat').version,hash)).toBe(2);
 await expect.poll(()=>page.evaluate(h=>Object.values(JSON.parse(localStorage.getItem('upstation-technical-activity:'+h))).some(a=>a.methodId==='flat'&&a.version===2&&a.results.a.result==='correct'),hash)).toBeTruthy();
 await row.getByRole('button',{name:'Editar',exact:true}).click();
 const editor=page.getByRole('dialog',{name:'Editar método'});await editor.getByLabel('Nome do diagnóstico',{exact:true}).fill('E006 revisado');await editor.getByLabel('Categoria (opcional)',{exact:true}).fill('Erros especiais');await editor.getByRole('button',{name:'Salvar',exact:true}).click();await expect(editor).toHaveCount(0);
 const changed=await page.evaluate(h=>JSON.parse(localStorage.getItem('upstation-technical:'+h)).methods.find(m=>m.id==='flat'),hash);expect(changed.version).toBe(3);expect(changed.steps).toEqual([step]);
 await settings.getByRole('button',{name:'+ Novo método',exact:true}).click();const create=page.getByRole('dialog',{name:'Novo método'});await create.getByLabel('Nome do diagnóstico',{exact:true}).fill('Roteiro local');await create.getByLabel('Linha / sinal',{exact:true}).fill('SINAL_LOCAL');await create.getByRole('button',{name:'Salvar',exact:true}).click();await expect(create).toHaveCount(0);
 await closeTechnicalSettings(page);await page.locator('.diagnostic-tabs button[data-mode=symptoms]').click();
 await expect(page.getByRole('button',{name:'Roteiro local',exact:true})).toBeVisible();
 await page.locator('.diagnostic-group>summary').filter({hasText:/^Erros especiais$/}).click();
 await page.getByRole('button',{name:'E006 revisado',exact:true}).click();await expect(page.locator('.diagnostic-row-active .diagnostic-marks [data-result=correct]')).toHaveAttribute('aria-pressed','true');await page.getByRole('button',{name:'Voltar aos diagnósticos'}).click();
 await openTechnicalSettings(page);await expect(settings.getByRole('checkbox').first()).toBeChecked();page.once('dialog',d=>d.accept());await settings.getByRole('checkbox').first().uncheck();const deletion=settings.locator('.technical-manage-row[data-method-id="flat"]');if(!await deletion.isVisible())await settings.getByText('Gerenciar roteiros',{exact:true}).click();
 page.once('dialog',d=>d.accept());await deletion.getByRole('button',{name:'Excluir',exact:true}).click();
 await expect.poll(()=>page.evaluate(h=>JSON.parse(localStorage.getItem('upstation-technical:'+h)).methods.some(m=>m.id==='flat'),hash)).toBeFalsy();
 await closeTechnicalSettings(page);await expect(page.getByRole('button',{name:'E006 revisado',exact:true})).toHaveCount(0);
});

test('v0.5.18 session OS spans START, circuits and defects; outcome searchable, new session empty and resume restores results',async({page})=>{
 await page.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.copiedSession=value;}}});});
 await page.goto('/');await page.locator('#file').setInputFiles(file('synthetic.bdv',syntheticBoard));await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
 const method=(id,title,kind,signal)=>({id,title,kind,version:1,steps:[{id:'s',signal,reference:'3,3 V',condition:'Standby',instruction:'Fixture',status:'documented',evidence:['synthetic'],target:{kind:'pad',id:'p0'}}]});
 await openTechnicalSettings(page);page.once('dialog',d=>d.accept());await page.getByLabel('Importar material técnico').setInputFiles(json('session.json',{schema:'upstation-technical/v1',board:{sha256:hash},methods:[method('s','START sintético','start','VIN'),method('c','CI sintético','circuit','ENABLE'),method('d','Sintoma sintético','symptom','PG')]}));
 await expect.poll(()=>page.evaluate(h=>JSON.parse(localStorage.getItem('upstation-technical:'+h)||'{}').methods?.length,hash)).toBe(3);await closeTechnicalSettings(page);await page.locator('#tab-diagnostic').click();
 const picker=page.getByRole('dialog',{name:'Sessões de diagnóstico'});
 async function newSession(os){
  await page.locator('.diagnostic-case').click();await picker.getByRole('button',{name:/Nova sessão/}).click();await picker.getByRole('textbox',{name:'Número da OS',exact:true}).fill(os);await picker.getByLabel('Identificação ou sintoma').fill('Teste');await picker.getByRole('button',{name:'Criar sessão'}).click();await expect(picker).toHaveCount(0);
 }
 await newSession('001');
 for(const [mode,title] of [['start','START sintético'],['circuits','CI sintético'],['symptoms','Sintoma sintético']]){
  await page.locator('.diagnostic-tabs button[data-mode='+mode+']').click();
  if(mode==='circuits')await expect(page.getByRole('button',{name:'Sintoma sintético'})).toHaveCount(0);
  await page.getByRole('button',{name:title,exact:true}).click();await page.getByRole('button',{name:'✓ Correto',exact:true}).click();await page.getByRole('button',{name:'Voltar aos diagnósticos'}).click();
 }
 await page.locator('.diagnostic-case').click();await picker.getByRole('button',{name:'Finalizar sessão'}).click();
 const outcome=page.getByRole('dialog',{name:'Desfecho da sessão'});await outcome.getByLabel('Resultado da sessão').selectOption('resolved');await outcome.getByLabel('Solução / observação').fill('C654 substituído');await outcome.getByRole('button',{name:'Salvar desfecho'}).click();
 await expect(picker).toContainText('Resolvido');await picker.getByRole('button',{name:'Fechar',exact:true}).click();
 await page.getByRole('button',{name:'Copiar sessão'}).click();await expect.poll(()=>page.evaluate(()=>window.copiedSession)).toContain('C654 substituído');
 const copied=await page.evaluate(()=>window.copiedSession);for(const s of ['VIN','ENABLE','PG','Desfecho: Resolvido'])expect(copied).toContain(s);
 await newSession('002');await page.locator('.diagnostic-tabs button[data-mode=start]').click();await page.getByRole('button',{name:'START sintético',exact:true}).click();await expect(page.getByRole('button',{name:'✓ Correto',exact:true})).toHaveAttribute('aria-pressed','false');
 await page.locator('.diagnostic-case').click();await picker.getByLabel('Pesquisar sessão').fill('C654');await picker.getByRole('button',{name:/OS 001/}).click();const detail=page.getByRole('dialog',{name:'Detalhes do caso'});await expect(detail).toContainText('C654 substituído');await detail.getByRole('button',{name:'Retomar sessão'}).click();await page.locator('.diagnostic-tabs button[data-mode=start]').click();await page.getByRole('button',{name:'START sintético',exact:true}).click();await expect(page.getByRole('button',{name:'✓ Correto',exact:true})).toHaveAttribute('aria-pressed','true');
});

test('v0.5.18 history searches another board by measured signal and value without switching the current case',async({page})=>{
 const other='b'.repeat(64);
 await page.goto('/');await page.locator('#file').setInputFiles(file('synthetic.bdv',syntheticBoard));await expect(page.locator('#filename')).toHaveText('synthetic.bdv');
 await page.evaluate(h=>{localStorage.setItem('upstation-repair-cases:'+h,JSON.stringify([{id:'old',serviceOrder:'999',title:'Não inicia',closed:true,resolution:'resolved',outcome:'Reballing NAND'}]));localStorage.setItem('upstation-bv:'+h,JSON.stringify({name:'other-board.bdv',measures:[]}));localStorage.setItem('upstation-technical-activity:'+h,JSON.stringify({[JSON.stringify(['old','start',1])]:{methodId:'start',version:1,step:'clk',snapshot:{title:'START',steps:[{id:'clk',signal:'MMC_CLK',reference:'25 MHz'}]},results:{clk:{result:'correct',value:'25 MHz'}}}}));},other);
 await page.locator('#tab-diagnostic').click();await page.locator('.diagnostic-case').click();
 const picker=page.getByRole('dialog',{name:'Sessões de diagnóstico'});await picker.getByLabel('Pesquisar sessão').fill('MMC-CLK 25MHz');await expect(picker.getByRole('button',{name:/OS 999/})).toHaveCount(0);
 await picker.getByLabel('Escopo do histórico').selectOption('all');await expect(picker.getByRole('button',{name:/OS 999/})).toContainText('Medido: 25 MHz');
 await picker.getByRole('button',{name:/OS 999/}).click();const detail=page.getByRole('dialog',{name:'Detalhes do caso'});await expect(detail).toContainText('Reballing NAND');await expect(detail.getByRole('button',{name:'Retomar sessão'})).toHaveCount(0);
 await detail.getByRole('button',{name:'Fechar',exact:true}).click();await picker.getByRole('button',{name:'Fechar',exact:true}).click();await expect(page.locator('#filename')).toHaveText('synthetic.bdv');await expect(page.locator('.diagnostic-case')).toHaveText('Sessão / OS');
});
