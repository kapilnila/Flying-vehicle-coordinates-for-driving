import {test, expect} from '@playwright/test';

test('monitor saved fleet, search nearby, follow, and recover from disconnect', async ({page, request}) => {
  const prefix=`OPS-${Date.now()}`;
  const now=Date.now()-1000;
  for(const [suffix,longitude,captured] of [['A',77.5946,now],['B',77.5950,now],['STALE',77.5946,now-120000]] as const){
    const response=await request.post('/v1/ids',{data:{vehicle_id:`${prefix}-${suffix}`,latitude:12.9716,
      longitude,altitude_m:100,speed_mps:12,captured_at_ms:captured}});
    expect(response.ok()).toBeTruthy();
  }
  await page.goto('/');
  await page.getByRole('button',{name:/Operations/}).click();
  await expect(page.getByRole('heading',{name:'Your fleet, in view.'})).toBeVisible();
  await page.getByLabel('Filter fleet').fill(prefix);
  const row=page.locator('tbody tr').filter({hasText:`${prefix}-A`});
  await expect(row).toBeVisible();
  await expect(page.locator('tbody tr').filter({hasText:`${prefix}-STALE`})).toContainText('stale');
  await row.getByRole('button',{name:'Nearby',exact:true}).click();
  await expect(page.locator('.nearby-list')).toContainText(`${prefix}-B`);
  await expect(page.locator('.nearby-list')).not.toContainText(`${prefix}-STALE`);
  await expect(page.locator('.nearby-list')).not.toContainText(`${prefix}-A`);
  await row.getByRole('button',{name:'Follow',exact:true}).click();
  await expect(page.getByRole('heading',{name:`Following ${prefix}-A`})).toBeVisible();
  await page.screenshot({path:'test-results/operations.png',fullPage:true});
  await page.route('**/v1/fleet?**',route=>route.abort());
  await page.getByRole('button',{name:'Refresh now',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:/^Disconnected/})).toBeVisible();
  await expect(row).toBeVisible();
  await page.unroute('**/v1/fleet?**');
  await page.getByRole('button',{name:'Retry fleet feed'}).click();
  await expect(page.getByRole('status').filter({hasText:/^Connected/})).toBeVisible();
  await expect(page.locator('.operations .message.error')).toHaveCount(0);
  await page.getByRole('button',{name:'Close vehicle view'}).click();
  await page.setViewportSize({width:390,height:844});
  await expect(page.getByRole('button',{name:'Find nearby vehicles'})).toBeVisible();
  await page.screenshot({path:'test-results/operations-mobile.png',fullPage:true});
});
