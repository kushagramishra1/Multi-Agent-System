import {test,expect} from "@playwright/test";
test("anonymous requests cannot consume quota",async({request})=>{
 for(const route of ["filters","agents","discover","outreach"]){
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
  await page.route("**/api/filters",r=>r.fulfill({json:{country:"India",industry:"Technology",companyType:"Startup",service:"AI and machine learning",buyingIntent:"Outsourcing",maxResults:8}}));
  await page.route("**/api/agents",r=>r.fulfill({json:{sources:[],outcomes:[],deferred:0,message:"No new buyer found."}}));
  await page.goto("/");
  await page.getByRole("button",{name:"Sign in",exact:true}).first().click();
  await page.locator('[autocomplete="username"]').fill(user.email);
  await page.locator('[autocomplete="current-password"]').fill("fixture-only");
  await page.locator(".auth-submit").click();
  await expect(page.locator(".auth-submit")).toHaveCount(0);
  await page.getByText("Run agents",{exact:true}).first().click();
  await page.getByText(/Find Indian startups/).click();
  await page.getByRole("button",{name:"Preview AI filters"}).click();
  await expect(page.getByLabel("Industry",{exact:true})).toHaveValue("Technology");
  await page.getByLabel("Company type",{exact:true}).fill("Scaleup");
  await expect(page.getByLabel("Source limit")).toHaveValue("8");
  const search=page.waitForRequest("**/api/agents");
  await page.getByRole("button",{name:/Search & qualify/}).click();
  expect((await search).postDataJSON().query).toContain("Scaleup");
  await expect(page.getByText("No new buyer found.",{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await page.screenshot({path:"test-results/search-"+width+".png",fullPage:true});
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
