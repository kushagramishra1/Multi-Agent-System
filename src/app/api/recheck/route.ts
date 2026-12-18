import {verifyBearerUser} from "@/lib/server-auth";
import {revalidate} from "@/lib/revalidate";

export async function POST(request:Request){
 const auth=await verifyBearerUser(request);
 if(!("db" in auth))return Response.json({error:auth.error},{status:auth.status});
 const body=await request.json().catch(()=>null);
 if(typeof body?.lead!=="string")return Response.json({error:"Choose a lead"},{status:400});
 const error=await revalidate(auth,body.lead);
 return Response.json({error},{status:error?409:200});
}