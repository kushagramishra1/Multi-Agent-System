import { Resolver } from "node:dns/promises";

export async function checkDomain(domain:string) {
  if(!/^(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}$/i.test(domain) || domain.length>253)
    return "Invalid domain";
  try {
    const resolver=new Resolver({timeout:1200,tries:1});
    const records=await resolver.resolveMx(domain+".");
    return records.some(row=>row.exchange && row.exchange!==".") ? "MX published" : "No mail exchanger";
  } catch {
    return "MX unconfirmed";
  }
}
