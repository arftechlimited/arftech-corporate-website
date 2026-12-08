import assert from "node:assert/strict";
import testRunner from "node:test";
import { ResendInvitationEmailSender, ResendProviderError } from "./invitation-email.js";

testRunner("sends a single-use HTTPS invitation with provider idempotency",async()=>{
 let request:Request|undefined;
 const sender=new ResendInvitationEmailSender("re_test_secret","ARFTECH <access@example.com>",async(input,init)=>{request=new Request(input,init);return new Response(JSON.stringify({id:"email-provider-123"}),{status:200,headers:{"content-type":"application/json"}});});
 const result=await sender.send({invitationId:"invitation-uuid",recipient:"member@example.com",acceptanceUrl:"https://command.example.com/#invite="+"a".repeat(43),expiresAt:"2026-12-01T00:00:00.000Z",roles:[{role:"staff"}]});
 assert.equal(result.providerMessageId,"email-provider-123");
 assert.equal(request?.headers.get("authorization"),"Bearer re_test_secret");
 assert.equal(request?.headers.get("idempotency-key"),"arftech-invitation-invitation-uuid");
 const body=await request!.json() as {to:string[];html:string;text:string};
 assert.deepEqual(body.to,["member@example.com"]);
 assert.match(body.html,/Accept invitation securely/);
 assert.match(body.text,/single-use/);
});

testRunner("rejects non-HTTPS or non-fragment invitation links",async()=>{
 const sender=new ResendInvitationEmailSender("re_test_secret","ARFTECH <access@example.com>",async()=>new Response(JSON.stringify({id:"email"}),{status:200}));
 const base={invitationId:"id",recipient:"member@example.com",expiresAt:"2026-12-01T00:00:00.000Z",roles:[{role:"staff"}]};
 await assert.rejects(sender.send({...base,acceptanceUrl:"http://command.example.com/#invite="+"a".repeat(43)}),/invalid_invitation_acceptance_url/);
 await assert.rejects(sender.send({...base,acceptanceUrl:"https://command.example.com/?token=secret"}),/invalid_invitation_acceptance_url/);
});

testRunner("fails closed when the provider rejects delivery",async()=>{
 const sender=new ResendInvitationEmailSender("re_test_secret","ARFTECH <access@example.com>",async()=>new Response("{}",{status:401}));
 await assert.rejects(sender.send({invitationId:"id",recipient:"member@example.com",acceptanceUrl:"https://command.example.com/#invite="+"a".repeat(43),expiresAt:"2026-12-01T00:00:00.000Z",roles:[{role:"staff"}]}),/delivery_failed/);
});

testRunner("sends a dedicated test email without creating an invitation",async()=>{
 let request:Request|undefined;
 const sender=new ResendInvitationEmailSender("re_test_secret","ARFTECH <access@example.com>",async(input,init)=>{request=new Request(input,init);return new Response(JSON.stringify({id:"test-email-456"}),{status:200,headers:{"content-type":"application/json"}});});
 const result=await sender.sendTestEmail("owner@example.com");
 assert.equal(result.providerMessageId,"test-email-456");
 assert.equal(request?.headers.get("authorization"),"Bearer re_test_secret");
 const body=await request!.json() as {to:string[];subject:string;html:string;text:string};
 assert.deepEqual(body.to,["owner@example.com"]);
 assert.match(body.subject,/email delivery test/i);
 assert.match(body.text,/No user account or invitation was created/);
 assert.doesNotMatch(body.text,/acceptance|invite=/i);
});
testRunner("retains safe provider status and code when the test send is rejected",async()=>{
 const sender=new ResendInvitationEmailSender("re_test_secret","ARFTECH <access@example.com>",async()=>new Response(JSON.stringify({name:"validation_error",message:"private detail"}),{status:403,headers:{"content-type":"application/json"}}));
 await assert.rejects(sender.sendTestEmail("owner@example.com"),(error:unknown)=>error instanceof ResendProviderError&&error.providerStatus===403&&error.providerCode==="validation_error");
});
testRunner("rejects invalid test email recipients",async()=>{
 const sender=new ResendInvitationEmailSender("re_test_secret","ARFTECH <access@example.com>",async()=>new Response(JSON.stringify({id:"email"}),{status:200}));
 await assert.rejects(sender.sendTestEmail("not-an-email"),/invalid_test_email_recipient/);
});
