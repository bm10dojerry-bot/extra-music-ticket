const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');

function load(name,dependencies){
 const path='lib/'+name+'.ts';
 const js=ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{
  module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
 }}).outputText;
 const mod={exports:{}};
 new Function('require','module','exports',js)(key=>key==='server-only'?{}:dependencies[key]??require(key),mod,mod.exports);
 return mod.exports;
}
const primary='1223940670813189';
const extra='100000000000002';
const inactive='100000000000003';

test('managed Page scopes follow newly verified, disabled and removed grants',async()=>{
 let rows=[{page_id:primary,credential_mode:'stored'},{page_id:inactive,credential_mode:'disabled'}];
 const scoped=load('messenger-page-scope',{'./staff-auth':{staffDb:async endpoint=>{
  const url=new URL(endpoint,'https://unit.invalid/');
  assert.equal(url.pathname,'/rpc/extra_facebook_managed_pages');
  const id=url.searchParams.get('page_id');
  return id?rows.filter(row=>'eq.'+row.page_id===id):rows;
 }}});
 assert.deepEqual(await scoped.managedMessengerPageIds(),[primary]);
 await assert.rejects(scoped.withMessengerPage(extra,async()=>assert.fail('unregistered Page ran')));
 rows.push({page_id:extra,credential_mode:'stored'});
 const results=await Promise.all([primary,extra].map(id=>scoped.withMessengerPage(id,async()=>{
  await new Promise(resolve=>setImmediate(resolve));
  return scoped.currentMessengerPage();
 })));
 assert.deepEqual(results,[primary,extra]);
 rows=rows.filter(entry=>entry.page_id!==extra);
 await assert.rejects(scoped.withMessengerPage(extra,async()=>assert.fail('removed Page ran')));
 await assert.rejects(scoped.withMessengerPage(inactive,async()=>assert.fail('disabled Page ran')));
});

test('a credential is bound to one verified Page and cannot cross Page boundaries',async()=>{
 const old=process.env.ADMIN_MEDIA_SECRET;
 process.env.ADMIN_MEDIA_SECRET='fixture-secret-for-managed-page-binding';
 let row;
 const conn=load('facebook-page-connection',{'./staff-auth':{staffDb:async(path,init)=>{
  assert.equal(path,'rpc/extra_facebook_connection_secret');
  assert.equal(JSON.parse(init.body).p_page_id,extra);
  return row;
 }}});
 try{
  const value='fixture-page-token-of-sufficient-length';
  const cipher=conn.sealFacebookSecret(value,'page-token',extra);
  assert.throws(()=>conn.openFacebookSecret(cipher,'page-token',primary));
  row={outcome:'available',app_id:conn.FACEBOOK_APP_ID,page_id:extra,mode:'stored',
   version:'00000000-0000-4000-8000-000000000001',page_token_cipher:cipher,verified_at:new Date().toISOString(),
   token_expires_at:null,data_access_expires_at:null};
  assert.equal((await conn.resolveFacebookPageCredential(extra)).pageToken,value);
  row.page_id=primary;
  assert.equal(await conn.resolveFacebookPageCredential(extra),null);
  row.page_id=extra;row.token_expires_at=new Date(1).toISOString();
  assert.equal(await conn.resolveFacebookPageCredential(extra),null);
  row.mode='disabled';
  assert.equal(await conn.resolveFacebookPageCredential(extra),null);
 }finally{if(old===undefined)delete process.env.ADMIN_MEDIA_SECRET;else process.env.ADMIN_MEDIA_SECRET=old;}
});

test('verified subscriptions use the newly connected Page without subscribing another Page',async()=>{
 const conn=load('facebook-page-connection',{'./staff-auth':{}});
 const oauth=load('facebook-page-oauth',{'next/server':{},'./admin-session':{},'./staff-auth':{},'./facebook-page-connection':conn});
 const required=['messages','messaging_referrals','messaging_postbacks'];
 const hits=[];
 const original=global.fetch;
 global.fetch=async(url)=>{
  const path=new URL(url).pathname;hits.push(path);
  if(path==='/v24.0/'+extra+'/subscribed_apps')return Response.json({data:[{id:conn.FACEBOOK_APP_ID,subscribed_fields:required}]});
  assert.equal(path,'/v24.0/'+conn.FACEBOOK_APP_ID+'/subscriptions');
  return Response.json({data:[{object:'page',active:true,callback_url:conn.FACEBOOK_MESSENGER_WEBHOOK,fields:required}]});
 };
 try{
  await oauth.verifySaleSubscriptions({pageId:extra,apiVersion:'v24.0',appSecret:'fixture'},'page-grant',Date.now()+1000);
  assert.equal(hits.length,4);
 }finally{global.fetch=original;}
});
