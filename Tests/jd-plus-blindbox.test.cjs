// Synthetic login, task IDs, and responses. The HTTP client is mocked.
const assert=require('node:assert/strict');
const api=require('../Scripts/jd-signin');
const capture=require('../Scripts/jd-signin-capture');
const page='https://pro.m.jd.com/mall/active/2pjYk2h525q3hXAkeGCfd5TgmYBD/index.html';
const endpoint='https://api.m.jd.com/api';
const queryFunction='bff_marketing_interaction';
const actionFunction='bff_marketing_interaction_index';
const accountKey='JD_CHECKIN_TEST_ACCOUNT_V1';
const lastKey='JD_CHECKIN_TEST_LAST_RESULT_V1';
const attemptKey='JD_CHECKIN_TEST_ATTEMPT_blindbox';
const day=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
const custom='rqponmlkjihgfedcbaZYXWVUTSRQPONMLKJIHGFEDCBA-_9876543210zyxwvuts';
const standard='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const environment={v:'h5_file_v5.3.6',fp:'offline-reference',pp:{p1:'offline'},extend:{bu6:33,bu13:'F3'},canvas:'a'.repeat(32),webglFp:'b'.repeat(32)};
const encoded=Buffer.from(JSON.stringify(environment)+'x').toString('base64').replace(/=+$/,'').split('').reverse().map(c=>custom[standard.indexOf(c)]).join('');
const encoding='qbkgHGHQ8GlOIyVOF6ZNHuFT-bVR7qUT';
const signature=['date','offline-reference','35fa0','tk03_fixture','hash','5.3','time',encoded,'hash',encoding].join(';');
const request={method:'POST',url:endpoint+'?functionId='+queryFunction+'&scene=blindBox',
 headers:{Cookie:'pt_pin=offline;pt_key=FIXTURE;','User-Agent':'jdapp;iPhone;16.2.50;',Referer:page},
 body:new URLSearchParams({functionId:queryFunction,scene:'blindBox',appid:'plus_business',h5st:signature,t:'1','x-api-eid-token':'OFFLINE',
  body:JSON.stringify({scene:'blindBox',version:'261111',touchPoint:'secondaryPage',resultStructure:2,otherApis:[]})}).toString()};
const query=(done,leftTimes)=>({code:'1711000',msg:'成功',rs:{leftTimes,taskInfo:{assignmentList:[
 {assignmentType:5,assignmentName:'连续签到送开盒机会',encryptAssignmentId:'sign_current',completionFlag:done,ext:{sign1:{itemId:'1'}}},
 {assignmentType:30,assignmentName:'积分兑换',encryptAssignmentId:'box_current',exchangeRate:1,assignmentTimesLimit:-1},
]}}});
const prize=(info,beans=0)=>({code:'0',rs:{assignmentInfo:info,rewardsInfo:{successRewards:{
 '1':{quantity:1,quantityDetails:[{rewardName:'积分',quantity:1}]},'8':[{rewardName:'优惠券',quantity:1}],...(beans?{'3':[{quantity:beans}]}:{}),
}}}});
const response=j=>({status:200,body:JSON.stringify(j)});
const host=()=>{
 const db=new Map();
 return {db,read:(k,f)=>db.has(k)?JSON.parse(db.get(k)):f,write:(k,v)=>db.set(k,JSON.stringify(v)),
  rawRead:k=>db.get(k),rawWrite:(v,k)=>{if(v)db.set(k,v);else db.delete(k);return true;}};
};
const parsers={retail:capture.runRetailCapture,jxzy:capture.runJxCapture,home:capture.runHomeCapture,finance:capture.runFinanceCapture,farm:capture.farmCapture};
async function collect(h,req=request){return capture.jsCapture(h,req,response(query(false,0)),parsers,capture.farmDecodeEnvironment);}
async function execute(h,queue){
 const calls=[],timers=new Set();
 let done;const completed=new Promise(r=>done=r);
 api.runRetailSignin({$argument:'blindbox',$persistentStore:{read:h.rawRead,write:h.rawWrite},$notification:{post:()=>{}},
  $httpClient:{post:(o,cb)=>{
   api.jsTarget('blindbox',o);
   const params=api.jsParams(o);
   calls.push({fn:params.functionId,body:JSON.parse(params.body),signer:params.h5st.split(';')[2]});
   const next=queue.shift();assert(next);
   cb(null,{status:200},JSON.stringify(next));
  }},$done:done,$script:{},console:{log:()=>{}},
  setTimeout:(fn,ms)=>{const t=setTimeout(fn,ms);timers.add(t);return t;},clearTimeout:t=>{clearTimeout(t);timers.delete(t);}
 });
 const timeout=setTimeout(done,2000);
 try{await completed;}finally{clearTimeout(timeout);timers.forEach(clearTimeout);}
 assert.equal(queue.length,0);
 return {result:h.read(lastKey),calls};
}
(async()=>{
 const wrong=host();
 await collect(wrong,{...request,headers:{...request.headers,Cookie:'pt_pin=other;pt_key=FIXTURE;'}});
 assert(!wrong.read(accountKey));
 await collect(wrong,{...request,headers:{...request.headers,Referer:'https://pro.m.jd.com/'}});assert(!wrong.read(accountKey));

 const first=host();assert((await collect(first)).updated.includes(accountKey));
 const full=await execute(first,[query(false,0),prize({completionCnt:1}),query(true,1),prize({increUsedScore:1}),query(true,0)]);
 assert.equal(full.result.status,'box_confirmed');
 assert.equal(full.result.beanQuantity,0);
 assert.deepEqual(full.calls.map(x=>x.fn),[queryFunction,actionFunction,queryFunction,actionFunction,queryFunction]);
 assert.equal(full.calls[1].body.assignmentId,'sign_current');
 assert.equal(full.calls[3].body.assignmentId,'box_current');
 assert.deepEqual(full.calls[3].body.ext,{exchangeNum:1});
 assert.equal(full.calls[3].signer,'124a8');

 const fresh=host();await collect(fresh);
 const beans=await execute(fresh,[query(true,1),prize({increUsedScore:1},2),query(true,0)]);
 assert.equal(beans.result.beanQuantity,2);
 assert.equal(beans.result.status,'box_confirmed');
 assert.deepEqual(fresh.read(attemptKey).date,day());
 const repeat=await execute(fresh,[query(true,1)]);
 assert.equal(repeat.result.status,'stopped');
 assert.equal(repeat.calls.length,1);
 const finished=await execute(fresh,[query(true,0)]);
 assert.equal(finished.result.status,'already_done');
 console.log('PASS PLUS capture scope, signed query/sign/open sequence, beans-only rewards, and repeat protection');
})().catch(e=>{console.error(e);process.exitCode=1;});
