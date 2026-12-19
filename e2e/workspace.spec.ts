import {test,expect} from "@playwright/test";
test("anonymous requests cannot consume quota",async({request})=>{
 for(const route of ["filters","agents","discover","outreach","mail","recheck"]){
  expect((await request.post("/api/"+route,{data:{}})).status()).toBe(401);
 }
 expect((await request.get("/api/agents")).status()).toBe(401);
});
for(const width of [390,1440]){
 test("workspace and search at "+width,async({page})=>{
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
  page.on("response",r=>{if(r.status()>=400)errors.push(String(r.status())+" "+new URL(r.url()).pathname)});
  await page.setViewportSize({width,height:900});
  const user={id:"00000000-0000-4000-8000-000000000001",email:"test@example.invalid",app_metadata:{},user_metadata:{},aud:"authenticated",created_at:new Date().toISOString()};
  await page.route("**/auth/v1/**",r=>r.fulfill({json:r.request().url().includes("/token")?{user,access_token:"fake.access.token",token_type:"bearer",refresh_token:"fake",expires_in:3600}:user}));
  await page.route("**/rest/v1/**",r=>r.fulfill({json:r.request().url().includes("workspace_members")?{workspace_id:user.id,role:"owner"}:[]}));
  let campaign:Record<string,unknown>|undefined;
  await page.route("**/rest/v1/campaigns*",r=>{
    if(r.request().method()==="GET")return r.fulfill({json:campaign?[campaign]:[]});
    const body=r.request().postDataJSON();
    // Simulate the older database that retained the last checkpoint on resume.
    campaign={...campaign,...body,id:user.id,state:body.enabled?"queued":"paused",attempts:0,
      checkpoint:body.enabled?campaign?.checkpoint:"Paused by owner"};
    return r.fulfill({json:campaign});
  });
  await page.route("**/api/filters",r=>{
    if(r.request().postDataJSON().command) return r.fulfill({json:width===390 ? {} :
      {action:"Discovery",country:"Canada",service:"Software development",area:"",industry:"",signals:""}});
    return r.fulfill({json:{country:"India",industry:"Technology",companyType:"Startup",service:"AI and machine learning",buyingIntent:"Outsourcing",maxResults:20}});
  });
  await page.route("**/api/agents",r=>r.fulfill({json:{sources:[],outcomes:[],deferred:0,message:"No new buyer found."}}));
  await page.goto("/");
  await page.getByRole("button",{name:"Sign in",exact:true}).first().click();
  await page.locator('[autocomplete="username"]').fill(user.email);
  await page.locator('[autocomplete="current-password"]').fill("fixture-only");
  await page.locator(".auth-submit").click();
  await expect(page.locator(".auth-submit")).toHaveCount(0);
  await page.getByText("Run agents",{exact:true}).first().click();
  const limit=page.getByRole("combobox",{name:"Source limit",exact:true});
  const share=page.getByRole("combobox",{name:"Private search share",exact:true}).first();
  await expect(share).toHaveValue("70");
  await share.selectOption("90");
  await expect(share).toHaveValue("90");
  await share.selectOption({label:"No fixed split"});
  await expect(share).toHaveValue("");
  await expect(limit.locator("option")).toHaveText(["10","20","30","40","50","60","70","80","90","100"]);
  await expect(limit).toHaveValue("10");
  await limit.selectOption("100");
  await page.getByText("Advanced filters",{exact:true}).click();
  await page.getByText(/Find Indian startups/).click();
  await page.getByRole("button",{name:"Preview AI filters"}).click();
  await expect(page.getByLabel("Industry",{exact:true})).toHaveValue("Technology");
  await page.getByLabel("Company type",{exact:true}).fill("Scaleup");
  await expect(limit).toHaveValue("100");
  const audience=width===390 ? "private companies" : "buyers in both sectors";
  await page.getByLabel("Search by prompt").fill("Find 5 "+audience+" in Canada seeking software development vendors. Check 50 sources.");
  await page.getByRole("button",{name:"Review plan"}).click();
  const planLimit=page.getByRole("combobox",{name:"Plan source limit",exact:true});
  await expect(planLimit).toHaveValue("50");
  await expect(page.getByRole("combobox",{name:"Country",exact:true})).toHaveValue("Canada");
  await planLimit.selectOption("100");
  const requests:number[]=[];
  page.on("request",request=>{if(request.url().endsWith("/api/agents"))requests.push(request.postDataJSON().sourcePage)});
  const search=page.waitForRequest("**/api/agents");
  await page.getByRole("button",{name:/Run Discovery/}).click();
  const body=(await search).postDataJSON();
  expect(body.query).toContain("Scaleup");
  expect(body.query).not.toContain("50 sources");
  expect(body.maxResults).toBe(100);
  expect(body.growth.sector).toBe(width===390 ? "private" : "both");
  expect(body.growth.share).toBeNull();
  await expect.poll(()=>requests).toEqual([0,1,2,3,4]);
  await expect(page.getByText(/0 of up to 100 unique sources reviewed/)).toBeVisible();
  await page.getByRole("button",{name:"Schedule daily",exact:true}).click();
  await expect(page.getByRole("combobox",{name:"Scheduled source limit"})).toHaveValue("100");
  const schedule=page.getByRole("button",{name:"Schedule this search"});
  await expect(schedule).toBeDisabled();
  await page.getByRole("checkbox",{name:"Tavily"}).check();
  await expect(schedule).toBeDisabled();
  await page.getByRole("checkbox",{name:"Gemini"}).check();
  await schedule.click();
  await page.getByRole("button",{name:"Pause search"}).click();
  await expect(page.getByRole("button",{name:"Resume with selected providers"})).toBeDisabled();
  expect(campaign).toMatchObject({enabled:false,providers:["Tavily","Gemini"],market:"Canada",settings:{maxResults:100}});
  await expect(page.getByText("Paused by owner",{exact:true})).toBeVisible();
  await page.getByRole("checkbox",{name:"Tavily"}).check();
  await page.getByRole("checkbox",{name:"Gemini"}).check();
  await page.getByRole("button",{name:"Resume with selected providers"}).click();
  await expect(page.getByText(/Waiting for the next daily run/)).toBeVisible();
  await expect(page.getByText("Paused by owner",{exact:true})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Pause search"})).toBeEnabled();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
  await page.screenshot({path:"test-results/search-"+width+".png",fullPage:true,animations:"disabled",style:"nextjs-portal{display:none!important}"});
  await page.getByRole("button",{name:"Account and navigation"}).click();
  await page.getByRole("button",{name:"Sign out"}).click();
  await expect(page.getByRole("button",{name:"Sign in",exact:true}).first()).toBeVisible();
  expect(errors).toEqual([]);
 });
}

for(const mode of ["signup","recovery"]){
 test(mode+" OTP and expired code",async({page})=>{
  const user={id:"00000000-0000-4000-8000-000000000001",email:"test@example.invalid",identities:[{provider:"email"}],app_metadata:{},user_metadata:{},aud:"authenticated",created_at:new Date().toISOString()};
  await page.route("**/rest/v1/**",r=>r.fulfill({json:r.request().url().includes("workspace_members")?{workspace_id:user.id,role:"owner"}:[]}));
  await page.route("**/auth/v1/**",r=>{
    const url=r.request().url();
    if(url.includes("/verify")){
      const body=r.request().postDataJSON();
      if(body.token!=="123456")return r.fulfill({status:403,json:{error_code:"otp_expired",code:"otp_expired",msg:"expired"}});
      return r.fulfill({json:{user,access_token:"fake.access.token",token_type:"bearer",refresh_token:"fake",expires_in:3600}});
    }
    return r.fulfill({json:user});
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Sign in",exact:true}).first().click();
  await page.getByText(mode==="signup"?/New here/:/Forgot password/).click();
  await page.getByLabel("Work email").fill(user.email);
  if(mode==="signup")await page.locator('[autocomplete="new-password"]').fill("example-only");
  await page.locator(".auth-submit").click();
  const code=page.locator('[autocomplete="one-time-code"]');
  await expect(code).toBeVisible();await code.fill("000000");await page.locator(".auth-submit").click();
  await expect(page.getByText(/Verification failed or expired/)).toBeVisible();
  await code.fill("123456");await page.locator(".auth-submit").click();
  if(mode==="recovery"){
    await expect(page.getByText("Choose a new password",{exact:true})).toBeVisible();
    for(const input of await page.locator('[autocomplete="new-password"]').all())await input.fill("updated-fixture");
    await page.locator(".auth-submit").click();
  }
  await expect(page.locator(".auth-submit")).toHaveCount(0);
 });
}
