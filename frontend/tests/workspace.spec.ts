import {expect,test} from '@playwright/test';

test('tool switcher supports keyboard navigation, escape, and focus restoration',async({page})=>{
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'Event generator',exact:true})).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link',{name:'Skip to workspace'})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await page.keyboard.press('Control+k');
  const dialog=page.getByRole('dialog',{name:'Jump to a tool'});
  await expect(dialog).toBeVisible();
  await page.getByRole('textbox',{name:'Find a tool'}).fill('api');
  await page.getByRole('textbox',{name:'Find a tool'}).press('Enter');
  await expect(page.getByRole('heading',{name:'API Connections',exact:true})).toBeVisible();
  await expect(dialog).not.toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByRole('textbox',{name:'Find a tool'}).fill('paths');
  await page.getByRole('textbox',{name:'Find a tool'}).press('Enter');
  await expect(page.getByRole('heading',{name:'Path explorer',exact:true})).toBeVisible();
  await page.getByRole('button',{name:/Jump to a tool/}).click();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole('button',{name:/Jump to a tool/})).toBeFocused();
});

test('coordinate preview is live, unsaved, and the redesigned screens fit small displays',async({page})=>{
  await page.setViewportSize({width:1440,height:1100});
  await page.goto('/');
  await page.evaluate(()=>document.fonts.ready);
  let writes=0;page.on('request',r=>{if(r.method()==='POST')writes++});
  await page.getByLabel('latitude',{exact:true}).fill('51.5074');
  await page.getByLabel('longitude',{exact:true}).fill('-0.1278');
  await expect(page.locator('.preview-reading')).toContainText('51.50740° N');
  await expect(page.locator('.preview-reading')).toContainText('0.12780° W');
  await expect(page.getByRole('img',{name:'Unsaved coordinate preview'})).toBeVisible();
  expect(writes).toBe(0);
  expect(await page.evaluate(()=>document.fonts.check('400 16px Manrope'))).toBeTruthy();
  await page.screenshot({path:'test-results/redesign-generate-desktop.png',fullPage:true});
  for(const [screen,title] of [['Operations','Fleet overview'],['API Connections','API Connections'],['Decode','ID inspector'],['History','Vehicle history'],['Paths','Path explorer'],['Health','System health'],['Help','Field guide']] as const){
    await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:screen,exact:true}).click();
    await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
    await page.evaluate(()=>document.fonts.ready);
    if(screen==='Operations'){
      await expect(page.getByRole('group',{name:'Fleet coordinate overview'})).toBeVisible();
      await page.getByRole('button',{name:'Zoom in fleet view'}).click();
      await expect(page.locator('.fleet-map-toolbar')).toContainText('1.5×');
      await page.getByRole('button',{name:'Fit all',exact:true}).click();
      await expect(page.locator('.fleet-map-toolbar')).toContainText('1.0×');
    }
    if(['Operations','API Connections','Health'].includes(screen))await page.screenshot({path:`test-results/redesign-${screen.toLowerCase().replaceAll(' ','-')}-desktop.png`,fullPage:true});
    await page.setViewportSize({width:390,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${screen} has no page-level horizontal overflow`).toBeTruthy();
    if(['Operations','API Connections'].includes(screen))await page.screenshot({path:`test-results/redesign-${screen.toLowerCase().replaceAll(' ','-')}-mobile.png`,fullPage:true});
    await page.setViewportSize({width:1440,height:1100});
  }
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Generate',exact:true}).click();
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await page.screenshot({path:'test-results/redesign-generate-mobile.png',fullPage:true});
  expect(writes).toBe(0);
});
