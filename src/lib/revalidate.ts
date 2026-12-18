import type {SupabaseClient} from "@supabase/supabase-js";
import {authorizedProviders} from "./server-auth";
import {checkNotice} from "./freshness.mts";
import {sourceKey} from "./evidence.mts";

export async function revalidate(auth:{db:SupabaseClient;userId:string},id:string){
 const {data:l}=await auth.db.from("leads").select("source_url,source_snippet,revision,intelligence,company_name").eq("id",id).maybeSingle();
 if(!l||!sourceKey(l.source_url)||!process.env.CRON_SECRET)return "Source checks unavailable";
 const intel=l.intelligence;
 const signal=intel.signal||l.source_snippet.slice(0,90);
 const tools=authorizedProviders(auth);
 let result="Provider unavailable";
 let evidence={};
 try{
  const pages=await tools.search({purpose:"company",query:(l.source_url+" "+l.company_name).slice(0,400),signal},"Any market");
  const page=pages.find(p=>sourceKey(p.url)===sourceKey(l.source_url));
  evidence={page};
  result=checkNotice(l.source_url,signal,intel.deadline??"",pages);
  if(result==="Current excerpt"&&intel.project&&(!intel.deadline||!intel.pages?.[0]?.published_at))result="Project dates incomplete";
  if(result==="Current excerpt"&&intel.contactSource&&(intel.email||intel.role)){
   result="Contact association unconfirmed";
   const contacts=await tools.search({purpose:"contact",query:(intel.contactSource+" "+l.company_name).slice(0,400)},"Any market");
   const contact=contacts.find(p=>sourceKey(p.url)===sourceKey(intel.contactSource));
   evidence={page,contact};
   if(contact&&[intel.person,intel.role,intel.email].filter(Boolean).every(v=>(contact.title+" "+contact.snippet).includes(v)))result="Current excerpt";
  }
 }catch{result="Provider unavailable"}
 const saved=await auth.db.rpc("record_check",{secret:process.env.CRON_SECRET,l:id,rev:l.revision,outcome:result,evidence});
 if(saved.error)return "Source check could not be recorded";
 return result==="Current excerpt"?"":result;
}