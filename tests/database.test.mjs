import test from "node:test";
import {PGlite} from "@electric-sql/pglite";
import {pgcrypto} from "@electric-sql/pglite/contrib/pgcrypto";
import {readFileSync,readdirSync} from "node:fs";

test("Supabase migrations, workspace isolation and versioned review",async()=>{
 const db=new PGlite({extensions:{pgcrypto}});
 const file=f=>readFileSync("supabase/"+f,"utf8");
 try{
 await db.exec(`create role authenticated; create role anon; create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb,deleted_at timestamptz);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated,anon;`);
 for(const f of readdirSync("supabase/migrations").sort()){
   if(f.endsWith("v2.sql")){
     await db.exec(file("tests/workspace.sql"));
     await db.exec("begin;insert into auth.users values(gen_random_uuid(),'owner@example.invalid',now());"+file("tests/operations.sql")+"rollback;");
   }
   await db.exec(file("migrations/"+f));
 }
 await db.exec(file("tests/v2.sql"));
 await db.exec(file("tests/acquisition.sql"));
 }catch(e){throw Error([e.message,e.where,e.detail,e.position].join(" "))}
 finally{await db.close()}
});
