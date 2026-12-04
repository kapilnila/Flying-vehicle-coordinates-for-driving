import {test,expect} from '@playwright/test';

test('appearance controls persist without saving credentials or submitting observations',async({page})=>{
  let writes=0;page.on('request',request=>{if(request.method()==='POST')writes++});
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page.locator('html')).toHaveAttribute('data-accent','lime');
  await page.getByLabel('API token',{exact:true}).fill('not-an-appearance-preference');
  await page.getByRole('button',{name:'Appearance settings',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Appearance',exact:true});
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog',{name:'Jump to a tool',exact:true})).not.toBeVisible();
  await dialog.getByRole('button',{name:'Daylight',exact:true}).click();
  await dialog.getByRole('button',{name:'Violet',exact:true}).click();
  await dialog.getByRole('switch',{name:'Ambient motion'}).uncheck();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await expect(page.locator('html')).toHaveAttribute('data-accent','violet');
  await expect(page.locator('html')).toHaveAttribute('data-motion','reduced');
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole('button',{name:'Appearance settings',exact:true})).toBeFocused();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await expect(page.locator('html')).toHaveAttribute('data-accent','violet');
  await expect(page.getByLabel('API token',{exact:true})).toHaveValue('');
  const saved=await page.evaluate(()=>localStorage.getItem('spatial-id.appearance'));
  expect(JSON.parse(saved!)).toEqual({mode:'light',accent:'violet',motion:false});
  expect(saved).not.toContain('not-an-appearance-preference');
  expect(writes).toBe(0);
  await page.getByRole('button',{name:'Appearance settings',exact:true}).click();
  await dialog.getByRole('button',{name:'Reset',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page.locator('html')).toHaveAttribute('data-accent','lime');
});

test('invalid stored settings fall back to valid appearance defaults',async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('spatial-id.appearance',JSON.stringify({mode:'unknown',accent:'url(invalid)',motion:'yes'})));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page.locator('html')).toHaveAttribute('data-accent','lime');
});

test('unavailable storage leaves appearance controls usable',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(window,'localStorage',{value:{getItem(){throw Error('Blocked')},setItem(){throw Error('Blocked')}}}));
  await page.goto('/');
  await page.getByRole('button',{name:'Appearance settings',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Appearance',exact:true});
  await dialog.getByRole('button',{name:'Daylight',exact:true}).click();
  await dialog.getByRole('button',{name:'Cyan',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await expect(dialog.getByRole('status')).toContainText('storage is unavailable');
  await dialog.getByRole('button',{name:'Close appearance settings'}).click();
  await page.getByLabel('latitude',{exact:true}).fill('0');
  await expect(page.locator('.preview-reading')).toContainText('0.00000° N');
});

test('reduced motion is respected and artwork does not move the input marker',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-motion','reduced');
  expect(await page.locator('.orb-ring-fine').evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
  const marker=page.locator('.orb-point');
  const original=await marker.getAttribute('cx');
  await page.getByLabel('longitude',{exact:true}).fill('0');
  expect(await marker.getAttribute('cx')).not.toBe(original);
  await page.getByLabel('longitude',{exact:true}).fill('180');
  await expect(marker).toHaveCount(0);
  await expect(page.locator('.preview-reading')).toContainText('—');
});

test('midnight, daylight, accents and appearance controls fit desktop and mobile',async({page})=>{
  await page.setViewportSize({width:1440,height:1100});
  await page.goto('/');await page.evaluate(()=>document.fonts.ready);
  expect(await page.evaluate(()=>document.fonts.check('700 40px Syne'))).toBeTruthy();
  expect(await page.locator('.brand').evaluate(el=>el.scrollWidth<=el.clientWidth),'wordmark fits the navigation rail').toBeTruthy();
  await page.screenshot({path:'test-results/studio-midnight-desktop.png',fullPage:true,animations:'disabled'});
  await page.getByRole('button',{name:'Appearance settings',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Appearance',exact:true});
  await page.screenshot({path:'test-results/studio-appearance.png',animations:'disabled'});
  await dialog.getByRole('button',{name:'Daylight',exact:true}).click();
  await dialog.getByRole('button',{name:'Violet',exact:true}).click();
  await dialog.getByRole('button',{name:'Close appearance settings'}).click();
  await page.screenshot({path:'test-results/studio-daylight-desktop.png',fullPage:true,animations:'disabled'});
  await page.getByRole('button',{name:'Appearance settings',exact:true}).click();
  await dialog.getByRole('button',{name:'Midnight',exact:true}).click();
  await dialog.getByRole('button',{name:'Cyan',exact:true}).click();
  await dialog.getByRole('button',{name:'Close appearance settings'}).click();
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await page.screenshot({path:'test-results/studio-midnight-mobile.png',fullPage:true,animations:'disabled'});
  await page.getByRole('button',{name:'Appearance settings',exact:true}).click();
  await expect(dialog).toBeVisible();
  const box=await dialog.boundingBox();expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual(390);
  await page.screenshot({path:'test-results/studio-appearance-mobile.png',animations:'disabled'});
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button',{name:'Appearance settings',exact:true})).toBeFocused();
});
