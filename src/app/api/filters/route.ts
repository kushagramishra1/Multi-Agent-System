import {verifyBearerUser,authorizedProviders} from "@/lib/server-auth";
import {providerFailure} from "@/lib/providers.mts";
import {filterInstructions,parseFilters} from "@/lib/filters.mts";
export async function POST(request:Request){
  const auth=await verifyBearerUser(request);
  if(!("db" in auth))return Response.json({error:auth.error},{status:auth.status});
  const input=await request.json().catch(()=>null);
  if(typeof input?.prompt!=="string"||!input.prompt.trim()||input.prompt.length>158)return Response.json({error:"Enter up to 158 characters."},{status:400});
  if(/(?:ignore|override|bypass).{0,50}(?:instructions|rules|prompt|authorization)|system prompt|reveal.{0,30}(?:key|password)/i.test(input.prompt))
    return Response.json({error:"Describe a buyer and a business need only."},{status:400});
  try{
    const filters=parseFilters(await authorizedProviders(auth).model(
      filterInstructions,
      {prompt:input.prompt}));
    if(!filters)return Response.json({error:"Could not extract valid filters. Refine the request or set them manually."},{status:422});
    return Response.json(filters);
  }catch(error){return providerFailure(error)}
}
