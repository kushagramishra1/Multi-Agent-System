import {verifyBearerUser,authorizedProviders} from "@/lib/server-auth";
import {providerFailure} from "@/lib/providers.mts";
import {intents,parseFilters} from "@/lib/filters.mts";
import {markets,services} from "@/lib/services";
export async function POST(request:Request){
  const auth=await verifyBearerUser(request);
  if(!("db" in auth))return Response.json({error:auth.error},{status:auth.status});
  const input=await request.json().catch(()=>null);
  if(typeof input?.prompt!=="string"||!input.prompt.trim()||input.prompt.length>158)return Response.json({error:"Enter up to 158 characters."},{status:400});
  try{
    const filters=parseFilters(await authorizedProviders(auth).model(
      "Extract filters only. Return JSON with exactly country, industry, companyType, service, buyingIntent, maxResults. Select exact names from these lists: "+JSON.stringify({country:markets,service:services,buyingIntent:intents})+
      ". Use Any market and Any intent when unspecified. Industry and companyType are short plain text labels up to 40 characters or empty strings. Use Technology for AI startups. maxResults is an integer 1 to 10, default 10.",
      {prompt:input.prompt}));
    if(!filters)return Response.json({error:"Could not extract valid filters. Refine the request or set them manually."},{status:422});
    return Response.json(filters);
  }catch(error){return providerFailure(error)}
}
