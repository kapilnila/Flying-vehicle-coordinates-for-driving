import {test,expect} from '@playwright/test';

// Docker's gateway hostname needs the same secure-context APIs as localhost/HTTPS.
// This flag is confined to this test browser and never applied to the application.
test.use({launchOptions:{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args:['--unsafely-treat-insecure-origin-as-secure=http://gateway']}});

async function open(page:any){await page.goto('/');await page.getByRole('button',{name:/API Connections/}).click();}

test('console connects, generates with safe retries, and retrieves saved data',async({page})=>{
  await open(page);
  await page.getByRole('button',{name:'Test connection',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:/^Connected: configuration/})).toBeVisible();
  const vehicle=`CONSOLE-${Date.now()}`;
  await page.getByLabel('API endpoint').selectOption('generate');
  await page.getByLabel('Generation JSON').fill(JSON.stringify({vehicle_id:vehicle,latitude:12.97,longitude:77.59,altitude_m:100,speed_mps:10}));
  const key=await page.getByLabel('Console idempotency key').inputValue();
  await page.getByRole('button',{name:'Send generation request',exact:true}).click();
  await expect(page.locator('.api-response')).toContainText('HTTP 201');
  const original=JSON.parse(await page.getByLabel('API response body').innerText());
  await page.getByRole('button',{name:'Send generation request',exact:true}).click();
  await expect(page.locator('.api-response')).toContainText('HTTP 200');
  expect(JSON.parse(await page.getByLabel('API response body').innerText()).ids).toEqual(original.ids);
  expect(await page.getByLabel('Console idempotency key').inputValue()).toBe(key);
  await page.getByRole('button',{name:'Retrieve first saved record'}).click();
  await page.getByRole('button',{name:'Send API request',exact:true}).click();
  await expect(page.getByLabel('API response body')).toContainText(vehicle);
  await page.getByLabel('API endpoint').selectOption('history');
  await page.getByLabel('Vehicle ID',{exact:true}).fill(vehicle);
  await page.getByRole('button',{name:'Collect history pages'}).click();
  await expect(page.getByLabel('API response body')).toContainText('"complete": true');
  await expect(page.getByLabel('API response body')).toContainText('"collected_count": 1');
  await page.getByLabel('API endpoint').selectOption('metrics');
  await page.getByRole('button',{name:'Send API request',exact:true}).click();
  await expect(page.getByLabel('API response body')).toContainText('spatial_id_generated_total');
  await page.screenshot({path:'test-results/api-connections.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await page.screenshot({path:'test-results/api-connections-mobile.png',fullPage:true});
});

test('external source mapping imports real records and resolves uncertain commits without duplicates',async({page,request})=>{
  const vehicle=`SOURCE-${Date.now()}`;const sourceSecret='source-only-test-token';
  const timestamp=new Date(Date.now()-1000).toISOString();
  await page.route('https://gps.example.test/positions',async route=>{
    if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization'}});return;}
    expect(route.request().headers().authorization).toBe(`Bearer ${sourceSecret}`);
    await route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{vehicles:[{device:{name:vehicle},fix:{lat:12.9716,lon:77.5946},altitude_m:120,speed_mps:36,recorded:timestamp}]}});
  });
  await open(page);
  await page.getByRole('button',{name:'Import external telemetry',exact:true}).click();
  await page.getByLabel('Source API URL').fill('https://gps.example.test/positions');
  await page.getByLabel('Source authentication').selectOption('bearer');
  await page.getByLabel('Source credential').fill(sourceSecret);
  await page.getByRole('button',{name:'Fetch external data'}).click();
  await expect(page.getByLabel('Source JSON')).toHaveValue(new RegExp(vehicle));
  await page.getByLabel('Map vehicle_id',{exact:true}).fill('device.name');
  await page.getByLabel('Map latitude',{exact:true}).fill('fix.lat');
  await page.getByLabel('Map longitude',{exact:true}).fill('fix.lon');
  await page.getByLabel('Map captured_at_ms',{exact:true}).fill('recorded');
  await page.getByLabel('Capture time format').selectOption('iso');
  await page.getByLabel('Source speed unit').selectOption('kmh');
  await page.getByRole('button',{name:'Preview mapped observations'}).click();
  await expect(page.getByLabel('Mapped telemetry preview')).toContainText('"speed_mps": 10');
  expect((await (await request.get(`/v1/vehicles/${vehicle}/records`)).json()).items).toHaveLength(0);
  await page.route('**/v1/ids',async route=>{
    expect(route.request().headers().authorization||'').not.toContain(sourceSecret);
    const committed=await route.fetch();expect(committed.status()).toBe(201);await route.abort();
  });
  await page.getByRole('button',{name:'Import 1 observations',exact:true}).click();
  await expect(page.getByLabel('Telemetry import results')).toContainText('"status": "uncertain"');
  await page.unroute('**/v1/ids');
  await page.getByRole('button',{name:'Import 1 observations',exact:true}).click();
  await expect(page.getByLabel('Telemetry import results')).toContainText('"status": "replayed"');
  const history=(await request.get(`/v1/vehicles/${vehicle}/records`));
  const saved=await history.json();expect(saved.items).toHaveLength(1);expect(saved.items[0].speed_mps).toBe(10);
  expect(saved.items[0].captured_at_ms).toBe(Date.parse(timestamp));
  await page.screenshot({path:'test-results/external-import.png',fullPage:true});
  await page.getByRole('button',{name:/Generate/}).first().click();
  await page.getByRole('button',{name:/API Connections/}).click();
  await page.getByRole('button',{name:'Import external telemetry',exact:true}).click();
  await expect(page.getByLabel('Source JSON')).toHaveValue('');
  await expect(page.getByLabel('Source credential')).toHaveCount(0);
});

test('invalid telemetry rejects the entire preview before saving, and paginated reads follow cursors',async({page})=>{
  await open(page);let writes=0;
  await page.getByRole('button',{name:'Import external telemetry',exact:true}).click();
  page.on('request',r=>{if(r.method()==='POST')writes++});
  await page.getByRole('button',{name:'Load sample JSON'}).click();
  const sample=JSON.parse(await page.getByLabel('Source JSON').inputValue());
  sample.vehicles.push({...sample.vehicles[0],latitude:100});
  await page.getByLabel('Source JSON').fill(JSON.stringify(sample));
  await page.getByRole('button',{name:'Preview mapped observations'}).click();
  await expect(page.getByRole('alert')).toContainText('Observation 2');
  expect(writes).toBe(0);
  await page.getByLabel('Source JSON').fill(JSON.stringify({vehicles:Array.from({length:101},()=>sample.vehicles[0])}));
  await page.getByRole('button',{name:'Preview mapped observations'}).click();
  await expect(page.getByRole('alert')).toContainText('100 observations');
  await page.route('**/v1/vehicles/*/records?**',async route=>{
    const cursor=new URL(route.request().url()).searchParams.get('cursor');
    await route.fulfill({json:{items:[{id:cursor?'second':'first'}],next_cursor:cursor?null:'next-page'}});
  });
  await page.getByRole('button',{name:'Call data APIs',exact:true}).click();
  await page.getByLabel('API endpoint').selectOption('history');
  await page.getByRole('button',{name:'Collect history pages'}).click();
  await expect(page.getByLabel('API response body')).toContainText('"collected_count": 2');
  await expect(page.getByLabel('API response body')).toContainText('"complete": true');
});

test('connection credentials are session-only, HTTP errors remain visible, and unsafe origins are rejected',async({page,context})=>{
  await context.grantPermissions(['clipboard-read','clipboard-write']);await open(page);
  await page.getByLabel('API origin').fill('https://api.example.test/path');
  await page.getByRole('button',{name:'Apply connection'}).click();
  await expect(page.getByRole('alert')).toContainText('without credentials or a path');
  await page.route('https://api.example.test/v1/fleet?**',async route=>{
    if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization'}});return;}
    expect(route.request().headers().authorization).toBe('Bearer destination-test-secret');
    await route.fulfill({status:401,headers:{'Access-Control-Allow-Origin':'*'},json:{error:{message:'Invalid destination token'}}});
  });
  await page.getByLabel('API origin').fill('https://api.example.test');
  await page.getByLabel('Connection token',{exact:true}).fill('destination-test-secret');
  await page.getByRole('button',{name:'Apply connection'}).click();
  await page.getByRole('button',{name:'Send API request',exact:true}).click();
  await expect(page.locator('.api-response')).toContainText('HTTP 401');
  await expect(page.getByLabel('API response body')).toContainText('Invalid destination token');
  await page.getByRole('button',{name:'Copy cURL'}).click();
  const command=await page.evaluate(()=>navigator.clipboard.readText());
  expect(command).toContain('YOUR_API_TOKEN');expect(command).not.toContain('destination-test-secret');
  await page.reload();await page.getByRole('button',{name:/API Connections/}).click();
  await expect(page.getByLabel('Connection token',{exact:true})).toHaveValue('');
});
