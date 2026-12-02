import {chromium} from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {verifyScroll, verifyMobileMenu, verifyStickyClearance} from "./scroll.mjs";

const base=process.env.PREVIEW_URL || "http://127.0.0.1:3016";
const executablePath=process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser=await chromium.launch({executablePath,headless:true,args:["--disable-gpu"]});
const output=path.resolve(process.env.QA_OUTPUT || "qa/output");
await fs.mkdir(output,{recursive:true});
try {
 const context=await browser.newContext();
 const sitemap=await (await context.request.get(base+"/sitemap.xml")).text();
 const routes=[...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(match=>new URL(match[1]).pathname);
 assert.equal(routes.length,16);
 const errors=new Set(), localLinks=new Set(),visited=new Set();
 await context.addInitScript(()=>{window.__layoutShift=0;new PerformanceObserver(list=>{for(const entry of list.getEntries())if(!entry.hadRecentInput)window.__layoutShift+=entry.value}).observe({type:"layout-shift",buffered:true})});
 const page=await context.newPage();
 page.on("pageerror",e=>errors.add(String(e)));
 page.on("console",m=>{
   const simulatedDeliveryError=m.location().url===new URL("/api/enquiries",base).href &&
     m.text()==="Failed to load resource: the server responded with a status of 502 (Bad Gateway)";
   if(m.type()==="error" && !simulatedDeliveryError)errors.add(m.text());
 });
 for(const width of [1440,1024,768,430,390,375,320]){
   await page.setViewportSize({width,height:900});
   for(const route of routes){
     const response=await page.goto(base+route);
     assert.equal(response.status(),200,route);
     if(!visited.size) await page.getByRole("region",{name:"Your privacy matters"}).getByRole("button",{name:"Reject all"}).click();
     await page.locator("main h1").waitFor();
     assert.equal(await page.locator("main h1").count(),1,route);
     assert.ok(await page.locator('link[rel="canonical"]').count(),route+" canonical");
     assert.equal(await page.locator('input[type="file"], a[href="/send-cv"]').count(),0,route);
     assert.doesNotMatch(await page.locator("body").innerText(), /\b(?:send|submit|upload|share)\s+(?:(?:your|a)\s+)?CV\b/i,route);
     if(route==="/for-candidates"){
       assert.equal(await page.locator("main h1").innerText(),"Nursing Shifts on your terms.");
       assert.deepEqual(await page.locator(".steps li").evaluateAll(steps=>steps.map(step=>[
         getComputedStyle(step).listStyleType,getComputedStyle(step,"::before").content
       ])),Array.from({length:3},()=>["none","counter(stage)"]));
     }
     await page.evaluate(async()=>{for(const image of document.images){image.loading="eager"}await Promise.all(Array.from(document.images,image=>image.decode()))});
     const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
     assert.ok(overflow<=1,route+" overflow at "+width+": "+overflow);
     assert.ok(await page.evaluate(()=>window.__layoutShift)<0.1,route+" layout shift at "+width);
     assert.ok(await page.locator(".brand").evaluateAll(imgs=>imgs.length===2 && imgs.every(img=>Math.abs(img.width/img.height-320/115)<.06)),route+" logo");
     const hrefs=await page.locator("a[href]").evaluateAll(nodes=>nodes.map(el=>el.getAttribute("href")));
     for(const href of hrefs){
       assert.ok(href && href!=="#" && !/^https?:\/\/(www\.)?mslhealthcare\.co\.uk/i.test(href),route+" invalid link "+href);
       if(href.startsWith("#"))assert.equal(await page.locator(href).count(),1,route+" missing anchor "+href);
       if(href.startsWith("/"))localLinks.add(href.split(/[?#]/)[0]);
     }
     if(process.env.QA_ALL_SCREENSHOTS || route==="/" || route==="/register"&&width===390){
       await page.waitForTimeout(900);
       await page.screenshot({path:path.join(output,(route==="/"?"home":route.slice(1))+"-"+width+".png")});
     }
     visited.add(route); console.log(width,route,"OK");
   }
 }
 for(const [legacy,newPath] of [["/Candidates","/for-candidates"],["/clients","/for-clients"],["/about-us","/about"],["/send-cv","/register"],["/compliance","/candidate-compliance"]]){const r=await context.request.get(base+legacy,{maxRedirects:0});assert.equal(r.status(),308);assert.equal(new URL(r.headers().location,base).pathname,newPath)}
 for(const href of localLinks){if(!visited.has(href))assert.equal((await context.request.get(base+href)).status(),200,href)}
 for(const [title,anchor] of [["Critical care",""],["Emergency nursing",""],["General nursing",""],["Paediatric nurses","paediatric-nurses"],["Mental health nurses","mental-health-nurses"]]){
   await page.goto(base);
   await page.getByRole("button",{name:"Pause scrolling"}).click();
   const card=page.locator(".staffingSequence:not([aria-hidden]) article").filter({has:page.getByRole("heading",{name:title,exact:true})});
   assert.equal(await card.count(),1);
   await card.getByRole("link").click();
   await page.waitForURL(base+"/healthcare-specialisms"+(anchor ? "#"+anchor : ""));
   if(anchor) await page.locator("#"+anchor).getByText(title,{exact:true}).waitFor();
 }
 await page.goto(base);
 await page.getByRole("link",{name:"Quick apply"}).click();
 await page.waitForURL(base+"/register");
 assert.ok(await page.getByRole("heading",{name:"Your registration"}).isVisible());
 await page.goto(base+"/candidate-compliance");
 const complianceHero=page.getByRole("region",{name:"Prepare for registration."});
 await complianceHero.waitFor();
 assert.equal(await complianceHero.locator(".lead").innerText(),"Our compliance team can help you gather your evidence and explain which checks apply to your role.");
 assert.equal(await complianceHero.getByRole("link",{name:"info@mslhealthcare.co.uk"}).getAttribute("href"),"mailto:info@mslhealthcare.co.uk");
 assert.equal(await complianceHero.getByRole("link",{name:"0333 733 2020"}).getAttribute("href"),"tel:+443337332020");
 assert.equal(await complianceHero.getByRole("link",{name:/document checklist|forms and handbook/i}).count(),0);
 assert.equal(await complianceHero.getByRole("img",{name:"A nurse and a recruitment professional reviewing a tablet together"}).getAttribute("src"),"/compliance-consultation.jpeg");
 assert.equal(await complianceHero.locator("img").count(),1);
 assert.equal(await complianceHero.getByText(/illustrative photography|Simon Davis\/DFID/i).count(),0);
 assert.equal(await page.locator("#checklist article").count(),3);
 const companyPolicies=page.getByRole("region",{name:"Company Policies"});
 assert.equal(await companyPolicies.getByRole("link",{name:/^Open .* PDF$/}).count(),3);
 assert.equal(await page.locator("#registration-forms, #assignment-resources, .resource-index").count(),0);
 await page.getByRole("heading",{name:"Need a hand with your documents?"}).waitFor();
 await page.goto(base+"/for-candidates");
 await page.getByRole("link",{name:"See the referral scheme"}).click();
 await page.waitForURL("**/recommend-a-friend");
 await page.goto(base);await page.locator(".smallNav > summary").click();
 await page.locator(".mobileGroup > summary").last().click();
 await page.locator(".smallNav").getByRole("link",{name:"Request staff",exact:true}).click();
 await page.waitForURL("**/request-staff");assert.equal(await page.locator(".smallNav").getAttribute("open"),null);
 await page.goto(base+"/healthcare-jobs");await page.getByLabel("Your nursing specialty").selectOption("A&E");await page.getByRole("button",{name:"Continue to registration"}).click();await page.waitForURL("**/register?**");assert.equal(await page.getByLabel("Specialism").inputValue(),"A&E");
 await page.setViewportSize({width:320,height:520});
 let submissions=0;
 let shouldFail=true;
 let lastSubmission;
 let deliveryReady=Promise.resolve();
 await page.route("**/api/enquiries",async route=>{
   submissions++;
   lastSubmission=route.request().postDataJSON();
   await deliveryReady;
   return route.fulfill(shouldFail
     ? {status:502,json:{error:"Delivery could not be confirmed."}}
     : {status:200,json:{ok:true,receipt:"4db88246-4474-4b2a-a0d6-367e2774d3c0"}});
 });
 for(const [route,kind,label] of [["/register","register","Submit Registration"],["/contact","contact","Send Enquiry"],["/request-staff","staff","Submit Request"],["/recommend-a-friend","referral","Submit Referral"]]){
   await page.goto(base+route);const form=page.locator("form");
   const send=form.getByRole("button",{name:label,exact:true});
   assert.equal(await form.locator('a[href^="mailto:"]').count(),0);
   const before=submissions;
   await send.click();
   assert.ok(await form.locator(":invalid").count()>0);
   await form.getByLabel("Full name").focus();
   assert.ok(await form.evaluate(element => element.getBoundingClientRect().right <= innerWidth));
   await form.getByLabel("Full name").fill("QA Example");await form.getByLabel("Email address").fill("qa@example.com");
   if(route==="/request-staff")await form.getByLabel("Organisation").fill("Example organisation");
   await form.locator('textarea[name="Message"]').fill("  ");await form.getByRole("checkbox").check();await send.click();
   assert.equal(await form.locator('textarea[name="Message"]').evaluate(field=>field.validationMessage),"Enter a brief message.");
   assert.equal(submissions,before);
   await form.locator('textarea[name="Message"]').fill("Local test only");
   shouldFail=true;
   await send.click();
   await form.getByRole("alert").getByText("Delivery could not be confirmed.").waitFor();
   assert.equal(await form.locator('textarea[name="Message"]').inputValue(),"Local test only");
   assert.equal(await form.locator('a[href^="mailto:"]').count(),0);
   shouldFail=false;
   let releaseDelivery;
   deliveryReady=new Promise(resolve=>{releaseDelivery=resolve});
   await send.click();
   const pendingButton=form.getByRole("button",{name:"Sending…"});
   await pendingButton.waitFor();
   assert.ok(await pendingButton.isDisabled());
   assert.equal(await form.getByRole("heading",{name:"Enquiry submitted"}).count(),0);
   releaseDelivery();
   await form.getByRole("heading",{name:"Enquiry submitted"}).waitFor();
   assert.equal(submissions,before+2);
   assert.equal(lastSubmission.kind,kind);
   assert.equal(lastSubmission.fields.Email,"qa@example.com");
   assert.equal(lastSubmission.fields.consent,"on");
   assert.ok(await send.isDisabled());
   assert.equal(await form.locator('textarea[name="Message"]').inputValue(),"");
   assert.equal(await form.getByRole("checkbox").isChecked(),false);
   assert.equal(new URL(page.url()).pathname,route);
 }
 await page.unroute("**/api/enquiries");
 await page.setViewportSize({width:1440,height:900});await page.goto(base);
 await page.locator(".largeNav summary").first().focus();await page.keyboard.press("Enter");await page.locator(".dropdown a").first().waitFor();await page.keyboard.press("Escape");
 await page.evaluate(()=>{window.__reveals=0;const animate=Element.prototype.animate;Element.prototype.animate=function(...args){window.__reveals++;return animate.apply(this,args)}});
 await page.locator(".serviceGallery").scrollIntoViewIfNeeded();await page.waitForTimeout(600);assert.ok(await page.evaluate(()=>window.__reveals)>0);
 await page.emulateMedia({reducedMotion:"reduce"});await page.goto(base);await page.locator(".serviceGallery").scrollIntoViewIfNeeded();
 assert.equal(await page.evaluate(()=>document.getAnimations().filter(a=>a.playState==="running").length),0);
 await page.emulateMedia({reducedMotion:"no-preference"});
 await verifyScroll(page, base);
 await verifyStickyClearance(page, base);
 const mobile = await browser.newContext({ viewport:{width:320,height:568}, isMobile:true, hasTouch:true });
 await verifyMobileMenu(await mobile.newPage(), base, routes, output);
 await mobile.close();
 assert.deepEqual([...errors],[]);
 console.log("PASS",routes.length,"routes at seven viewports; local destinations, media, forms, menus, motion and browser errors checked.");
} finally {await browser.close()}
