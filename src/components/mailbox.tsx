import {useState} from "react";
import {getSupabaseClient} from "@/lib/supabase";

type Status={canSend?:boolean;sender?:string;connected:boolean;paused:boolean;message:string;history?:{thread_id:string;happened_at:string;suggestion:string}[]};

export function Mailbox({workspace,lead,email}:{workspace:string;lead:string;email?:string}){
 const [status,setStatus]=useState<Status>();
 const [days,setDays]=useState(7);
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 async function run(action:string,sendGrant=false){
  const popup=action==="authorize"?window.open("about:blank","_blank","popup,width=540,height=700"):null;
  setBusy(true);setNotice("");
  try{
   const session=(await getSupabaseClient()!.auth.getSession()).data.session;
   if(!session)throw Error("Sign in again");
   async function call(op:string,extra:object={}){
    const response=await fetch("/api/mail",{method:"POST",headers:{Authorization:"Bearer "+session!.access_token,"Content-Type":"application/json"},
     body:JSON.stringify({action:op,workspace,lead,days,sendGrant,...extra})});
    const result=await response.json();
    if(!response.ok)throw Error(result.message||"Mailbox unavailable");
    return result;
   }
   if(action==="authorize"){
    if(!popup)throw Error("Allow a popup for Google consent");
    const grant=await call(action);
    const code=await new Promise<string>((resolve,reject)=>{
     const timer=setInterval(()=>{if(popup.closed||Date.now()>end)finish()},1000);
     const end=Date.now()+600000;
     function finish(code?:string){
      clearInterval(timer);window.removeEventListener("message",receive);
      if(code)resolve(code);else reject(Error("Google authorization cancelled"));
     }
     function receive(e:MessageEvent){
      if(e.origin===location.origin&&e.source===popup&&e.data?.state===grant.state)finish(e.data.code);
     }
     window.addEventListener("message",receive);popup.location.href=grant.url;
    });
    await call("exchange",{code,state:grant.state});
   }else if(action!=="status")setNotice((await call(action)).message);
   setStatus(await call("status"));
  }catch(e){setNotice(e instanceof Error?e.message:"Mailbox unavailable");setStatus(undefined)}
  finally{popup?.close();setBusy(false)}
 }
 return <details onToggle={e=>{if(e.currentTarget.open&&!status&&!busy)void run("status")}}>
  <summary>Optional Gmail sync</summary>
  <p role="status">{notice} {status?.message}</p>
  {status&&!status.connected&&email&&<>
   <p>The read-only option grants access to the mailbox. Kryntel queries only messages to or from {email}, classifies snippets locally and stores timestamps, thread IDs and suggestions. Replies block outreach. Disconnect removes the token and keeps history.</p>
   {status.canSend&&<button type="button" disabled={busy} onClick={()=>run("authorize",true)}>Authorize Gmail read and send for reviewed messages</button>}
   <select aria-label="Gmail lookback" value={days} onChange={e=>setDays(Number(e.target.value))}>
    <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option>
   </select>
   <button type="button" disabled={busy} onClick={()=>run("authorize")}>Authorize read-only Gmail</button>
  </>}
  {status?.connected&&<>
   {status.sender&&<p>Authorized sender ? {status.sender}</p>}
   <button type="button" disabled={busy||status.paused} onClick={()=>run("sync")}>Sync now</button>
   <button type="button" disabled={busy} onClick={()=>run(status.paused?"resume":"pause")}>{status.paused?"Resume":"Pause"}</button>
   <button type="button" disabled={busy} onClick={()=>run("disconnect")}>Disconnect and revoke Google grant</button>
  </>}
  {status?.history?.map((m,i)=><p key={i}>{m.happened_at} · {m.suggestion} · Thread {m.thread_id}</p>)}
 </details>;
}