import {createCipheriv,createDecipheriv,randomBytes} from "node:crypto";

export function seal(value:object,key:Buffer,scope:string){
 const iv=randomBytes(12);
 const cipher=createCipheriv("aes-256-gcm",key,iv);
 cipher.setAAD(Buffer.from(scope));
 const data=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),data]).toString("base64url");
}
export function openSeal(value:string,key:Buffer,scope:string){
 const data=Buffer.from(value,"base64url");
 const cipher=createDecipheriv("aes-256-gcm",key,data.subarray(0,12));
 cipher.setAAD(Buffer.from(scope));
 cipher.setAuthTag(data.subarray(12,28));
 return JSON.parse(Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]).toString());
}
export function classify(text:string){
 if(/unsubscribe|remove me|do not contact|stop (emailing|contacting)|opt out/i.test(text))return "Do not contact";
 if(/out of (the )?office|automatic reply|on leave/i.test(text))return "Out of office";
 if(/not interested|no thanks|decline|no thank you/i.test(text))return "Negative";
 if(/let.s (meet|talk)|please send|interested in|schedule a call/i.test(text))return "Positive";
 return "Review reply";
}
export function mailRecord(message:{id:string;threadId:string;internalDate:string;snippet?:string;labelIds:string[];payload:{headers:{name:string;value:string}[]}},address:string){
 const outbound=message.labelIds.includes("SENT");
 const header=message.payload.headers.find(h=>h.name.toLowerCase()===(outbound?"to":"from"))?.value??"";
 const parsed=(header.match(/<([^<>]+)>\s*$/)?.[1]??header).trim().toLowerCase();
 if(parsed!==address.toLowerCase()||message.labelIds.includes("DRAFT"))return null;
 return {message_id:message.id,thread_id:message.threadId,happened_at:new Date(Number(message.internalDate)).toISOString(),
 suggestion:outbound?"Outbound":classify(message.snippet??"")};
}