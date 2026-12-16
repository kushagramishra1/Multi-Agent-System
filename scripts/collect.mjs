import fs from "node:fs";
const rows = [], seen = new Set();
let next = "https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages?limit=100&stages=tender";
for(let i=0; next && i<30 && rows.length<100; i++){
  if(new URL(next).origin!=="https://www.find-tender.service.gov.uk") throw Error("Unexpected host");
  const response=await fetch(next,{redirect:"error",signal:AbortSignal.timeout(30000)});
  if(response.status===429){await new Promise(resolve=>setTimeout(resolve,60000));continue;}
  if(!response.ok) throw Error("HTTP "+response.status);
  const data=await response.json();
  next=data.links?.next;
  for(const {buyer,ocid,id,tender:t,date} of data.releases){
    if(!buyer?.name || !t?.description || t.description.length<50 || !t.title || !ocid || !/^\d+-\d{4}$/.test(id))continue;
    const keys=[buyer.id,buyer.name.toLowerCase().replace(/\W/g,""),ocid,t.title.toLowerCase().replace(/\W/g,"")];
    if(keys.some(k=>!k||seen.has(k)))continue;
    const digital=/^(48|72)/.test(t.classification?.id)||/\b(software|digital transformation|automation|artificial intelligence|machine learning|chatbot|website|web development|cloud services)\b/i.test(t.title);
    if(!digital && rows.filter(x=>!x.digital).length>=50)continue;
    keys.forEach(k=>seen.add(k));
    rows.push({id,ocid,buyerId:buyer.id,company:buyer.name,title:t.title,digital,url:"https://www.find-tender.service.gov.uk/Notice/"+id,published:date,deadline:t.tenderPeriod?.endDate??null,excerpt:t.description.split(/@|https?:|\+44/)[0].slice(0,650),expectedRelevant:null,expectedPriority:null,rationale:"",reviewer:""});
    if(rows.length===100)break;
  }
  fs.mkdirSync(".benchmark",{recursive:true});fs.writeFileSync(".benchmark/checkpoint.json",JSON.stringify(rows));console.log(i,rows.length);
  await new Promise(resolve=>setTimeout(resolve,3500));
}
fs.mkdirSync("benchmark",{recursive:true});
rows.sort((a,b)=>a.id.localeCompare(b.id)).forEach((r,i)=>r.split=i%5<3?"development":i%5===3?"validation":"test");
fs.writeFileSync("benchmark/candidates.json",JSON.stringify(rows,null,2)+"\n",{flag:"wx"});
