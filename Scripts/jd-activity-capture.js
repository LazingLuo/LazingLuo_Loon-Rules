// Shared capture 2026-11-08.3: planting uses browse credentials only.
// Shared capture 2026-11-08.2: add the planting activity.
// Shared capture 2026-11-08.1: separate gear entrances and capture furnishing, service and campus.
// Shared capture 20261103-6: own sign-ins and activities only.
// Shared credential capture 20261101-1: medical daily sign-in only.
// Shared credential capture 20261030-1; retired finance/medical activities removed.
// Medical daily capture integration 20261029-5.
// Shared capture update 20261029-4: add independently scoped JR coinQuest.
// Shared credential capture 20261026-9; Jingxi and farm activities.
// Shared login and Jingxi adapters only. No retired activity clients.
const actClone=x=>JSON.parse(JSON.stringify(x));
const actObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
function actForm(text){const out={};for(const p of String(text||'').split('&')){if(!p)continue;const i=p.indexOf('='),dec=x=>decodeURIComponent(x.replace(/\+/g,' ')),k=dec(i<0?p:p.slice(0,i)),v=dec(i<0?'':p.slice(i+1));if(Object.prototype.hasOwnProperty.call(out,k))throw Error('活动请求参数重复');out[k]=v;}return out;}
const actEncode=p=>Object.keys(p).map(k=>encodeURIComponent(k)+'='+encodeURIComponent(String(p[k]))).join('&');
function actHeader(h,k){const a=Object.keys(h||{}).find(x=>x.toLowerCase()===k.toLowerCase());return a?String(h[a]):'';}
function actPair(cookie){const rows=String(cookie||'').split(';').map(x=>x.trim()),p=rows.filter(x=>x.startsWith('pt_pin=')),k=rows.filter(x=>x.startsWith('pt_key='));if(p.length!==1||k.length!==1||!p[0].slice(7)||!k[0].slice(7))return null;return {pin:p[0].slice(7),cookie:k[0]+';'+p[0]+';'};}
function actParams(req){const q=actForm(String(req.url||'').split('?')[1]?.split('#')[0]||''),p=actForm(req.body);for(const k of Object.keys(q))if(p[k]!==undefined&&p[k]!==q[k])throw Error('活动请求参数冲突');return {...q,...p};}
function actEndpoint(url){return String(url||'').split('?')[0];}
// Share login identity; activity templates are optional inputs, never login credentials.
function actSharedMaterial(read,decode){
 const bound=read('JD_SIGNIN_ACCOUNT_V1',null)||read('QL_BRIDGE_ACCOUNT_V1',null),rows=[];
 function add(pin,headers,at,signing,params,label){
  const pair=actPair(actHeader(headers,'Cookie'));if(!pair||pin&&pair.pin!==pin)return;
  const row={pin:pair.pin,headers,at:Number(at)||0,signing,params:params||{},label};rows.push(row);return row;
 }
 const canonical=[];
 for(const key of ['JD_SIGNIN_LOGIN_V1','QL_BRIDGE_CREDENTIAL_V1']){
  const x=read(key,null);if(x?.cookie){const h={...(x.headers||{}),Cookie:x.cookie};canonical.push(add(x.pin,h,x.capturedAt,null,null,'共享Cookie'));}
 }
 const farm=read('JD_FARM_TASKS_ACCOUNT_V1',null);
 for(const g of Object.values(farm?.scopes||{}))for(const t of Object.values(g.templates||{}))add(farm.pin,t.headers,t.at,t.signing||g.signing,t.params,'农场');
 const jx=read('JXZY_CHECKIN_ACCOUNT_V1',null);if(jx)add(jx.pin,jx.headers,jx.loginUpdatedAt||jx.capturedAt,jx.signing,{...jx.query?.params,'x-api-eid-token':jx.signing?.eidToken},'京喜');
 const retail=read('JD_CHECKIN_TEST_ACCOUNT_V1',null);for(const t of Object.values(retail?.modes||{}))add(retail.pin,t.headers,t.loginUpdatedAt||t.capturedAt,{environment:t.referenceEnvironmentEncoded},t.params,'签到');
 const pin=bound?.pin||canonical.filter(Boolean).sort((a,b)=>b.at-a.at)[0]?.pin||rows.sort((a,b)=>b.at-a.at)[0]?.pin;
 const same=rows.filter(x=>x.pin===pin).sort((a,b)=>b.at-a.at);
 const login=canonical.filter(x=>x?.pin===pin).sort((a,b)=>b.at-a.at)[0]||same[0];
 if(!login)throw Error('缺少京东Cookie，请打开京东获取一次');
 const context=same.find(x=>actHeader(x.headers,'User-Agent'));
 if(!context)throw Error('缺少京东设备信息，请打开京东获取一次');
 const h={Cookie:actPair(actHeader(login.headers,'Cookie')).cookie,'User-Agent':actHeader(context.headers,'User-Agent')};
 const extra=String(actHeader(context.headers,'Cookie')).split(';').map(x=>x.trim()).filter(x=>x&&!/^pt_(?:key|pin)=/.test(x));h.Cookie+=extra.join(';')+';';
 let signing,params={};
 for(const x of same){
  if(!params['x-api-eid-token']&&x.params['x-api-eid-token'])params={'x-api-eid-token':x.params['x-api-eid-token']};
  if(!signing&&x.signing?.environment){try{const env=decode(x.signing.environment);if([pin,decodeURIComponent(pin)].includes(env.pp?.p1)){signing=actClone(x.signing);h['User-Agent']=actHeader(x.headers,'User-Agent')||h['User-Agent'];}}catch(_){}}
 }
 return {pin,headers:h,signing,params,source:login.label,capturedAt:login.at};
}
function actJxProfile(read,decode){
 const s=actSharedMaterial(read,decode),old=read('JXZY_CHECKIN_ACCOUNT_V1',null);
 if(old?.query&&old?.signing?.environment&&old?.signing?.eidToken&&old?.headers){const p=actClone(old);if(p.pin!==s.pin)throw Error('京喜账号不一致');p.headers.Cookie=s.headers.Cookie;return p;}
 if(!s.signing?.environment||!s.params['x-api-eid-token'])throw Error('京喜共享设备资料不完整，请打开京东农场或京喜刷新');
 // Public page constants independently observed in 401 and 402; no user fields.
 return {pin:s.pin,headers:{...s.headers,Referer:'https://pro.m.jd.com/mall/active/2iqSwv1JiDHxAkHAikfU6XAECFmo/index.html'},capturedAt:s.capturedAt,
  query:{endpoint:'https://api.m.jd.com/api',params:{appid:'jx_h5_babel',client:'jxh5',clientVersion:'1.2.5',channel:'jxh5',functionId:'jxzy_active_querySign',body:JSON.stringify({source:'jxzy',craftId:'6824629a7c46584759d39b78',sceneval:2,buid:325,appCode:'ms1888ebbf'})}},
  signing:{...s.signing,source:'jxzy_active_queryActive',eidToken:s.params['x-api-eid-token']}};
}
function actJxTaskCapture(host,req,res,decode){
 if(req?.method!=='POST'||Number(res?.status)!==200||actHeader(req.headers,'X-Lazing-Activity-Run')==='1')return false;
 if(!/^https:\/\/api\.m\.jd\.com\/(?:api|client\.action)$/.test(actEndpoint(req.url)))return false;
 const p=actParams(req);if(p.functionId!=='jxzy_active_task_queryTaskList'||p.appid!=='jx_h5_babel'||p.client!=='jxh5'||p.channel!=='jxh5')return false;
 const b=JSON.parse(p.body||'{}'),j=JSON.parse(res.body||'{}');
 const cfg=b.craftId==='6824629a7c46584759d39b78'?{page:'2iqSwv1JiDHxAkHAikfU6XAECFmo',key:'JXZY_CHECKIN_ACCOUNT_V1'}:b.craftId==='69ae8eb86a31c802e19f9f8f'?{page:'2H8G6a7JecjqHH3t1ZWSoJjPtziP',key:'JD_HOME_CHECKIN_ACCOUNT_V1'}:null;
 if(!cfg||b.source!=='jxzy'||Number(b.sceneval)!==2||Number(b.buid)!==325||!b.appCode||String(j.code)!=='0'||!Array.isArray(j.data?.taskInfoList))return false;
 const headers={};for(const k of ['Cookie','User-Agent','Referer','Origin']){const v=actHeader(req.headers,k);if(v)headers[k]=v;}
 const pair=actPair(headers.Cookie);if(!pair||!headers['User-Agent']||!new RegExp('^https://pro\\.m\\.jd\\.com/mall/active/'+cfg.page+'/index\\.html(?:\\?|$)').test(headers.Referer||''))return false;
 const bound=host.read('JD_SIGNIN_ACCOUNT_V1',null)||host.read('QL_BRIDGE_ACCOUNT_V1',null),key=cfg.key,old=host.read(key,null);
 if(bound?.pin&&bound.pin!==pair.pin||old?.pin&&old.pin!==pair.pin)throw Error('京喜账号不一致');
 const at=host.observedAt||Date.now();if(at<Number(old?.updatedAt||0))return false;
 // Store only a verified query; bootstrap missing generic signing material at run time.
 delete p.h5st;delete p.t;delete b.time;delete b.signStr;p.functionId='jxzy_active_querySign';p.body=JSON.stringify(b);
 host.write(key,{...old,pin:pair.pin,headers,query:{endpoint:'https://api.m.jd.com/api',params:p},capturedAt:at,updatedAt:at});return true;
}

// Passive consolidated capture; original response unchanged.
// Fixed signup scope. Activity/gameplay task execution is deliberately absent.
const JS_VERSION='2026-10-26.2';
const JS_KEYS={login:'JD_SIGNIN_LOGIN_V1',extra:'JD_SIGNIN_EXTRA_ACCOUNT_V1',bound:'JD_SIGNIN_ACCOUNT_V1',last:'JD_SIGNIN_LAST_V1',history:'JD_SIGNIN_HISTORY_V1',lock:'JD_SIGNIN_LOCK_V1',attempts:'JD_SIGNIN_ATTEMPTS_V1'};
const JS_TASKS=[['daily','普通签到'],['scratch','每日刮卡'],['blindbox','PLUS盲盒'],['plant','种豆礼包'],['jxzy','京喜签到'],['finance','金融签到＋双签'],['home','家电家居']];
// Separate daily sign-in observed in HAR475. No medical browsing automation.
const JSM_KEY='JD_MEDICAL_SIGNIN_ACCOUNT_V1';
const JSM_PAGE='https://pro.m.jd.com/mall/active/3RLqT5qKR4uVAXKxezQTYL9ArSR2/index.html';
const JSM_QUERY='market_daily_pageIndex',JSM_CLAIM='market_daily_doCompleteTask';
function jsMedicalScope(p,b){
 if(p.appid!=='jdh-middle'||b.channel!=='daily')return false;
 if(p.functionId===JSM_QUERY)return b.taskVersion===1;
 return p.functionId===JSM_CLAIM&&b.assignmentType===5&&b.actionType===0&&typeof b.encryptAssignmentId==='string'&&/^[-_A-Za-z0-9]{1,256}$/.test(b.encryptAssignmentId);
}
function jsMedicalData(j){
 if(j?.success!==true||j.code!=='0000'||!j.data||typeof j.data!=='object'||Array.isArray(j.data))throw Error('看病买药签到请求未通过');
 return j.data;
}
function jsMedicalTask(j){
 const list=jsMedicalData(j).assignmentList;
 if(!Array.isArray(list)||list.length>150)throw Error('看病买药签到列表结构变化');
 const rows=list.filter(t=>t?.assignmentType===5);
 if(rows.length!==1)throw Error('看病买药签到任务不明确');
 const t=rows[0];
 if(t.assignmentDesc!=='每日签到'||typeof t.encryptAssignmentId!=='string'||!/^[-_A-Za-z0-9]{1,256}$/.test(t.encryptAssignmentId)||!t.signDetail||typeof t.signDetail!=='object')throw Error('看病买药签到任务结构变化');
 return t;
}
function jsMedicalState(j,day){
 const t=jsMedicalTask(j),s=t.signDetail;
 if(!Array.isArray(s.signList)||s.signList.some(x=>typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}_\d+(?:\.\d+)?$/.test(x)))throw Error('看病买药签到日期结构变化');
 const today=s.signList.some(x=>x.startsWith(day+'_'));
 if(s.status===2&&today&&t.completionFlag===true&&t.completionCnt===1&&t.assignmentTimesLimit===1)return {task:t,done:true};
 if(s.status===1&&!today&&t.completionFlag===false&&t.completionCnt===0&&t.assignmentTimesLimit===1&&t.timeStatus===1)return {task:t,done:false};
 throw Error('看病买药签到状态不一致');
}
function jsMedicalReward(j){
 const rows=jsMedicalData(j).successRewards;
 if(!Array.isArray(rows)||!rows.length)return {};
 let n=0,found=false;
 for(const r of rows){
  if(r?.rewardType!==3)continue;
  if(typeof r.quantity!=='number'||!Number.isSafeInteger(r.quantity)||r.quantity<0||r.quantity>10000)return {};
  found=true;n+=r.quantity;
 }
 return found&&n<=100000?{beanQuantity:n}:{};
}

const jsClone=x=>JSON.parse(JSON.stringify(x));
const jsDay=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
function jsHeader(h,k){const key=Object.keys(h||{}).find(x=>x.toLowerCase()===k.toLowerCase());return key?h[key]:'';}
function jsPair(value){
 const p=String(value||'').split(';').map(x=>x.trim()).filter(Boolean),keys=p.filter(x=>x.startsWith('pt_key=')),pins=p.filter(x=>x.startsWith('pt_pin='));
 if(keys.length!==1||pins.length!==1||!keys[0].slice(7)||!pins[0].slice(7)||/[\s\r\n]/.test(keys[0]+pins[0]))return null;
 return {pin:pins[0].slice(7),cookie:keys[0]+';'+pins[0]+';'};
}
function jsMergeCookie(original,login){const p=jsPair(original);if(!p||p.pin!==login.pin)throw Error('账号不一致，请重新打开活动页面');return login.cookie+String(original).split(';').map(x=>x.trim()).filter(x=>x&&!/^pt_(?:key|pin)=/.test(x)).join(';')+';';}
function jsForm(text){const out={};for(const part of String(text||'').split('&')){if(!part)continue;const i=part.indexOf('='),key=decodeURIComponent((i<0?part:part.slice(0,i)).replace(/\+/g,' '));if(Object.prototype.hasOwnProperty.call(out,key))throw Error('请求参数重复');out[key]=decodeURIComponent((i<0?'':part.slice(i+1)).replace(/\+/g,' '));}return out;}
const jsEncode=p=>Object.keys(p).map(k=>encodeURIComponent(k)+'='+encodeURIComponent(p[k])).join('&');
function jsParams(request){const url=String(request.url||''),query=url.includes('?')?jsForm(url.split('?')[1].split('#')[0]):{},body=jsForm(request.body),p={...query,...body};for(const k of Object.keys(query))if(body[k]!==undefined&&query[k]!==body[k])throw Error('请求参数不一致');return p;}
function jsEndpoint(url){const s=String(url||'').split('?')[0];if(!['https://api.m.jd.com/api','https://api.m.jd.com/client.action'].includes(s))throw Error('接口地址不符');return s;}
function jsSettings(value){let p=value;if(typeof p==='string'){try{p=JSON.parse(p);}catch(_){throw Error('等待参数格式错误');}}if(!p||typeof p!=='object'||Array.isArray(p))throw Error('请从签到插件运行');const gap=Number(p.gapSeconds===undefined?15:p.gapSeconds);if(!Number.isInteger(gap)||gap<0||gap>120||gap>0&&gap<5)throw Error('随机等待须填0或5–120秒');return {gap};}
function jsProfiles(read){const retail=read('JD_CHECKIN_TEST_ACCOUNT_V1',null),jx=read('JXZY_CHECKIN_ACCOUNT_V1',null),finance=read('JD_JR_CHECKIN_ACCOUNT_V1',null);return {retail,jx,finance};}
function jsLogin(read){
 const profiles=jsProfiles(read),bound=read(JS_KEYS.bound,null),candidates=[];
 const add=(p,headers,time)=>{const pair=jsPair(jsHeader(headers,'cookie'));if(pair&&(!p||p===pair.pin))candidates.push({...pair,headers,time:Number(time)||0});};
 for(const k of [JS_KEYS.login,'QL_BRIDGE_CREDENTIAL_V1']){const p=read(k,null);if(p?.pin&&p.cookie)add(p.pin,p.headers||{Cookie:p.cookie},p.capturedAt);}
 for(const c of Object.values(JB_CONFIG)){const p=read(c.key,null);if(p)add(p.pin,p.headers,p.capturedAt);}
 for(const p of Object.values(profiles.retail?.modes||{}))add(profiles.retail.pin,p.headers,p.loginUpdatedAt||p.capturedAt);
 if(profiles.jx)add(profiles.jx.pin,profiles.jx.headers,profiles.jx.loginUpdatedAt||profiles.jx.capturedAt);
 const pin=bound?.pin||read('QL_BRIDGE_ACCOUNT_V1',null)?.pin||profiles.retail?.pin||profiles.jx?.pin||profiles.finance?.pin||candidates[0]?.pin;
 // Once the consolidated native capture exists, its observed timestamp and the
 // compatible generic login store are authoritative. Legacy captures timestamp
 // response handling, which could otherwise make a delayed old response win.
 const hasCanonical=read(JS_KEYS.login,null)?.pin===pin;
 const canonicalKeys=[JS_KEYS.login,'QL_BRIDGE_CREDENTIAL_V1'];
 const canonical=canonicalKeys.map(k=>read(k,null)).filter(p=>p&&p.pin===pin&&p.cookie).map(p=>({...jsPair(p.cookie),headers:p.headers||{Cookie:p.cookie},time:Number(p.capturedAt)||0})).filter(p=>p.pin===pin);
 const same=candidates.filter(p=>p.pin===pin).sort((a,b)=>b.time-a.time);const login=(hasCanonical?canonical.sort((a,b)=>b.time-a.time)[0]:same[0])||null;
 if(login){const context=same.find(p=>jsHeader(p.headers,'user-agent'));login.headers={...(context?.headers||{}),Cookie:jsMergeCookie(jsHeader(context?.headers,'cookie')||login.cookie,login)};}
 return {pin,login,profiles};
}
function jsLegacyAccount(task,pin,read,login){
 const key=task==='home'?'JD_HOME_CHECKIN_ACCOUNT_V1':task==='jxzy'?'JXZY_CHECKIN_ACCOUNT_V1':task==='finance'?'JD_JR_CHECKIN_ACCOUNT_V1':'JD_CHECKIN_TEST_ACCOUNT_V1';
 const p=read(key,null);if(!p)return {key,value:null};if(p.pin!==pin)throw Error('签到资料属于其他账号');const value=jsClone(p);
 if(login&&task!=='finance'){
  const apply=t=>{if(t?.headers){const name=Object.keys(t.headers).find(k=>k.toLowerCase()==='cookie');if(name){t.headers[name]=jsMergeCookie(t.headers[name],login);t.loginUpdatedAt=login.time;}}};
  if(task==='plant'){apply(value.query);apply(value.claim);}else if(task==='jxzy'||task==='home')apply(value);else Object.values(value.modes||{}).forEach(apply);
 }
 return {key,value};
}
function jsTarget(task,o){
 const url=String(o.url||'');if(url==='https://cactus.jd.com/request_algo'){if(Object.keys(o.headers||{}).some(k=>/cookie|authorization/i.test(k)))throw Error('签名初始化不得带登录凭据');return;}
 if(task==='finance'){
  if(/^https:\/\/aks\.jdpay\.com\/aar2\/getJS\?version=2\.1\.0&name=browser(?:&[^#]*)?$/.test(url)){if(Object.keys(o.headers||{}).some(k=>/cookie|authorization/i.test(k)))throw Error('签名初始化不得带登录凭据');return;}
  if(!['https://ms.jr.jd.com/gw2/generic/jrSign/h5/m/queryWeekSignMain','https://ms.jr.jd.com/gw2/generic/jrSign/h5/m/dailyCashSignReceive','https://ms.jr.jd.com/gw2/generic/legogw/h5/m/getPageInfoDoubleSignInForH5','https://ms.jr.jd.com/gw2/generic/DoubleSign/h5/m/jrSendSignAward'].includes(url))throw Error('金融接口地址不符');return;
 }
 jsEndpoint(url);const p=jsParams(o),f=p.functionId,b=JSON.parse(p.body||'{}');
 const allowed={daily:['findBeanSceneNew','bff_rightsCenter_interaction'],scratch:['bff_rightsCenter_jdInteractTask','bff_rightsCenter_interaction'],blindbox:['bff_marketing_interaction'],jxzy:['jxzy_active_querySign','jxzy_active_drawSign'],home:['jxzy_active_querySign','jxzy_active_drawSign'],index:['jxzy_active_querySign','jxzy_active_drawSign'],medical:['market_daily_pageIndex','market_daily_doCompleteTask']}[task];
 if(!allowed||!allowed.includes(f))throw Error('签到接口不符');
 if(task==='home'&&(b.craftId!=='69ae8eb86a31c802e19f9f8f'||p.appid!=='jx_h5_babel'))throw Error('家电家居签到活动不符');
 if(task==='index'&&(b.craftId!=='6a8270f9a65ae0dacfa38042'||p.appid!=='jx_h5_babel'))throw Error('京东指数签到活动不符');
 if(task==='medical'&&!jsMedicalScope(p,b))throw Error('看病买药签到参数不符');
}
const JDC_PLUS_PAGE=/^https:\/\/pro\.m\.jd\.com\/mall\/active\/2pjYk2h525q3hXAkeGCfd5TgmYBD\/index\.html(?:\?|$)/;
function jdcPlusQuery(p,b,referer) {
  return p.functionId==='bff_marketing_interaction'&&p.appid==='plus_business'&&p.scene==='blindBox'&&
    b.scene==='blindBox'&&b.touchPoint==='secondaryPage'&&b.version==='261111'&&JDC_PLUS_PAGE.test(referer||'');
}
function runRetailCapture(context){
const {$request,$response,$argument,$persistentStore,$notification,$script,$httpClient,console}=context;
const $done=()=>{};
// JD check-in test: local credential capture only.
const JDC_KEY = 'JD_CHECKIN_TEST_ACCOUNT_V1';
function jdcRead(key, fallback) {
  const raw = $persistentStore.read(key);
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch (_) { throw new Error('本地数据损坏，请重新获取凭据'); }
}
function jdcWrite(key, value) {
  if (!$persistentStore.write(JSON.stringify(value), key)) throw new Error('本地保存失败');
}
function jdcParseForm(text) {
  const result = {};
  String(text || '').split('&').forEach(pair => {
    if (!pair) return;
    const i = pair.indexOf('=');
    const decode = s => decodeURIComponent(s.replace(/\+/g, ' '));
    result[decode(i < 0 ? pair : pair.slice(0, i))] = decode(i < 0 ? '' : pair.slice(i + 1));
  });
  return result;
}
function jdcForm(params) {
  return Object.keys(params).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k])).join('&');
}
function jdcHeader(headers, name) {
  const k = Object.keys(headers || {}).find(k => k.toLowerCase() === name.toLowerCase());
  return k ? headers[k] : '';
}
function jdcCookie(cookie, name) {
  const m = String(cookie).match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? m[1] : '';
}
function jdcDay() { return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10); }
function jdcIsScratchQuery(params) {
  // This endpoint also serves ordinary sign-in. Only capture the observed
  // scratch-page task scope; commonScene=secKillChannel selects the ordinary task.
  try {
    const body=JSON.parse(params.body||'{}');
    const types=typeof body.taskType==='string'?body.taskType.split('_'):[];
    return body.scene==='jdInteractTask'&&types.includes('beanDailySign')&&types.includes('beanDailyPlus')&&
      (body.commonScene===undefined||body.commonScene==='');
  } catch (_) {return false;}
}
function jdcTask(data, mode) {
  const list = mode === 'daily' ? data && data.data && data.data.signComponentInfoResult
    : data && data.rs && data.rs.beanTask && data.rs.beanTask.taskList;
  if (!Array.isArray(list)) throw new Error('任务列表结构不符，未提交领取');
  const tasks = list.filter(t => Number(t.assignmentType) === 5 && t.ext && t.ext.taskType === 'beanDailySign' && t.encryptAssignmentId);
  if (tasks.length !== 1) throw new Error('每日任务无法唯一识别，未提交领取');
  return tasks[0];
}
function jdcLabel(mode) { return mode === 'query_compare' ? '环境对比查询（不领取）' : mode === 'diagnose' ? '本地签名诊断' : mode === 'daily' ? '普通签到' : mode === 'blindbox' ? 'PLUS每日盲盒' : '每日刮卡'; }
function jdcEndpoint(url) {
  const m = String(url).match(/^https:\/\/api\.m\.jd\.com\/(api|client\.action)(?:\?|$)/);
  if (!m) throw new Error('接口地址不符');
  return 'https://api.m.jd.com/' + m[1];
}

// The observed scratch query uses a business success code different from daily sign-in.
function jdcQueryAccepted(data, mode) {
  const code = String(data && data.code);
  if (code === '0') return true;
  return mode === 'scratch' && code === '1711000' && data.msg === '成功' &&
    !!(data.rs && data.rs.beanTask && Array.isArray(data.rs.beanTask.taskList));
}

function jdcBoxAccepted(data) {
  return !!data && String(data.code)==='1711000' && data.msg==='成功' && !!data.rs;
}
function jdcBoxToday(data) {
  if(!jdcBoxAccepted(data)||!Array.isArray(data.rs.sendBenefitList))
    throw new Error('盲盒奖励记录不完整，未继续开盒');
  return data.rs.sendBenefitList.filter(x=>String(x.prizeTime||'').slice(0,10)===jdcDay());
}
// Refresh only the shared login pair; preserve every activity's device/page context.
function jdcSyncLogin(state, cookie, source, observedAt) {
  const pin=jdcCookie(cookie,'pt_pin'),key=jdcCookie(cookie,'pt_key');
  if(!state||!state.modes||!pin||!key||state.pin!==pin)return false;
  let changed=false;
  for(const name of ['daily','scratch','blindbox']) {
    const profile=state.modes[name];
    if(!profile||!profile.headers||jdcCookie(profile.headers.Cookie,'pt_pin')!==pin)continue;
    const latest=Number(profile.loginUpdatedAt||profile.capturedAt||0);
    if(observedAt<latest)continue;
    const pairs=String(profile.headers.Cookie||'').split(';').map(x=>x.trim()).filter(Boolean);
    profile.headers.Cookie=pairs.filter(x=>!/^pt_(?:pin|key)=/.test(x)).concat(['pt_pin='+pin,'pt_key='+key]).join('; ');
    profile.loginUpdatedAt=observedAt;
    profile.loginSource=source;
    changed=true;
  }
  return changed;
}
function jdcLoginObservedAt() {
  const start=typeof $script!=='undefined'&&$script.startTime;
  const value=start?Number(new Date(start)):NaN;
  return Number.isFinite(value)&&value>0&&value<=Date.now()?value:Date.now();
}
(function () {
  try {
    if (typeof $request === 'undefined' || typeof $response === 'undefined') throw new Error('请通过插件响应规则获取凭据');
    if ($request.method !== 'POST' || Number($response.status) !== 200) return;
    const endpoint = jdcEndpoint($request.url);
    const query = jdcParseForm(($request.url.split('?')[1] || '').split('#')[0]);
    const params = Object.assign(query, jdcParseForm($request.body));
    const fid = params.functionId;
    let mode, kind;
    if (fid === 'findBeanSceneNew' && params.appid === 'signed_wh5_ihub') { mode = 'daily'; kind = 'query'; }
    else if (fid === 'bff_rightsCenter_jdInteractTask' && params.appid === 'plus_business') {
      if(!jdcIsScratchQuery(params))return;
      mode = 'scratch'; kind = 'query';
    }
    else if (fid === 'bff_marketing_interaction' && params.appid === 'plus_business') {
      const body=JSON.parse(params.body||'{}');
      if(jdcPlusQuery(params,body,jdcHeader($request.headers,'Referer'))) kind='secondaryQuery';
      else if(body.scene==='blindBox' && ['purePlusIndexNew2608','plusIndexHistory'].includes(body.touchPoint)) kind='query';
      else if(body.scene==='commonReceiveBlindBox' && body.touchPoint==='purePlusIndex') kind='interaction';
      else return;
      mode='blindbox';
    }
    else if (fid === 'bff_rightsCenter_interaction') {
      const body = JSON.parse(params.body || '{}');
      if (body.activityCode !== 'beanDailySign' || body.scene !== 'commonDoInteractiveAssignment') return;
      if (params.appid === 'signed_wh5' && body.commonScene === 'secKillChannel') mode = 'daily';
      else if (params.appid === 'plus_business' && body.actionType === '100' && body.itemId === '') mode = 'scratch';
      else return;
      kind = 'interaction';
    } else return;
    const data = JSON.parse($response.body || '{}');
    if (mode==='blindbox' ? !jdcBoxAccepted(data) : (kind === 'query' ? !jdcQueryAccepted(data, mode) : String(data.code) !== '0')) return;
    if (kind === 'query' && mode!=='blindbox') jdcTask(data, mode);
    const sig = String(params.h5st || '').split(';');
    const expected = mode==='blindbox' ? '35fa0' : kind === 'query' && mode === 'daily' ? 'ed9a2' : mode === 'daily' ? '90b26' : 'b63ff';
    if (sig.length !== 10 || sig[5] !== '5.3' || sig[2] !== expected) throw new Error('签名版本或活动标识变化，请保留日志后反馈');
    const cookie = jdcHeader($request.headers, 'cookie');
    const pin = jdcCookie(cookie, 'pt_pin');
    if (!pin || !jdcCookie(cookie, 'pt_key')) throw new Error('未获取完整登录凭据');
    if(kind==='secondaryQuery'){
      const env=farmDecodeEnvironment(sig[7]);
      if(![pin,decodeURIComponent(pin)].includes(env.pp?.p1)||!Array.isArray(data.rs.taskInfo?.assignmentList))return;
    }
    const headers = {};
    ['Cookie', 'User-Agent', 'Referer', 'Origin', 'x-rp-client', 'x-referer-page', 'request-from', 'x-babel-ihub', 'withcredentials', 'headers', 'swimlane', 'mark'].forEach(name => {
      const value = jdcHeader($request.headers, name);
      if (value) headers[name] = value;
    });
    if (!headers['User-Agent'] || !headers.Referer) throw new Error('缺少页面环境信息');
    delete params.h5st;
    const account = jdcRead(JDC_KEY, null);
    const state = account && account.pin === pin ? account : {pin, modes:{}};
    const previous = state.modes[mode] || {};
    const isNew = !previous[kind] || !previous[kind].referenceEnvironmentEncoded;
    previous[kind] = {endpoint, params, capturedAt:Date.now(), signatureAppId:expected, signatureParameterEncoding:sig[9], referenceEnvironmentEncoded:sig[7]};
    if(kind==='secondaryQuery'||!previous.secondaryQuery){
      previous.headers = headers;
      previous.capturedAt = Date.now();
    }
    state.modes[mode] = previous;
    jdcSyncLogin(state,cookie,'activity:'+mode,jdcLoginObservedAt());
    jdcWrite(JDC_KEY, state);
    console.log('[京东签到] 已保存' + jdcLabel(mode) + (kind === 'interaction' ? '领取请求模板' : '任务查询凭据') + '（未修改原请求）');
    if (isNew) $notification.post('京东签到测试', jdcLabel(mode) + '凭据已保存', kind === 'interaction' ? '已保存领取模板；还需进入活动页面获取任务查询凭据。' : '可以在 Loon 中手动运行对应测试。');
  } catch (e) {
    console.log('[京东签到] ' + e.message);
    $notification.post('京东签到测试', '凭据获取未完成', e.message);
  } finally { $done({}); }
})();

}
function runJxCapture(context){
const {$request,$response,$argument,$persistentStore,$notification,$script,$httpClient,console}=context;
const $done=()=>{};
// Capture/refresh this activity only; no requests, independent storage.
const JX_PAGE="2iqSwv1JiDHxAkHAikfU6XAECFmo";
const JX_CRAFT="6824629a7c46584759d39b78";
const JX_SIGN_APP="c50cc";
const JX_ENCODING="qbkgHGHQ8GlOIyVOF6JQ8G1P5WFW3yVSC61T-bEQGGlQI6ZNHuFT-bVR7qUT";
const JX_ACCOUNT='JXZY_CHECKIN_ACCOUNT_V1',JX_LAST='JXZY_CHECKIN_LAST_RESULT_V1';
const JX_HISTORY='JXZY_CHECKIN_HISTORY_V1',JX_LOCK='JXZY_CHECKIN_LOCK_V1',JX_ATTEMPT='JXZY_CHECKIN_ATTEMPT_V1';
function jxRead(key,fallback){const text=$persistentStore.read(key);if(!text)return fallback;try{return JSON.parse(text);}catch(_){throw new Error('京喜本地记录无法解析，请重新获取凭据');}}
function jxWrite(key,value){if(!$persistentStore.write(JSON.stringify(value),key))throw new Error('京喜本地记录保存失败');}
function jxDay(){return new Date(Date.now()+8*3600000).toISOString().slice(0,10);}
function jxCookie(text,name){const m=String(text||'').match(new RegExp('(?:^|;\\s*)'+name+'=([^;]+)'));return m?m[1]:'';}
function jxHeader(headers,name){const key=Object.keys(headers||{}).find(k=>k.toLowerCase()===name.toLowerCase());return key?headers[key]:'';}
function jxForm(params){return Object.keys(params).map(k=>encodeURIComponent(k)+'='+encodeURIComponent(params[k])).join('&');}
function jxParseForm(text){const out={};String(text||'').split('&').forEach(part=>{if(!part)return;const n=part.indexOf('='),decode=s=>decodeURIComponent(s.replace(/\+/g,' '));out[decode(n<0?part:part.slice(0,n))]=decode(n<0?'':part.slice(n+1));});return out;}
function jxEndpoint(url){if(!/^https:\/\/api\.m\.jd\.com\/api(?:\?|$)/.test(String(url)))throw new Error('京喜签到接口来源不符');return 'https://api.m.jd.com/api';}
function jxReferer(url){return new RegExp('^https://pro\\.m\\.jd\\.com/mall/active/'+JX_PAGE+'/index\\.html(?:\\?|$)').test(String(url||''));}
function jxAccepted(data){return !!data&&String(data.code)==='0'&&!!data.data&&typeof data.data==='object'&&!Array.isArray(data.data);}
function jxMessage(data){return String(data&& (data.msg||data.message||data.errMsg)||'无说明').replace(/https?:\/\/\S+/g,'[链接]').slice(0,120);}
function jxCount(value){const n=Number(value);return value!==null&&value!==undefined&&value!==''&&Number.isInteger(n)&&n>=0&&n<=10000?n:null;}
function jxStatus(data){
 if(!jxAccepted(data))throw new Error('京喜签到查询失败：'+String(data&&data.code)+' '+jxMessage(data));
 const d=data.data,status=jxCount(d.status),days=jxCount(d.alreadySignDays);
 if(days===null||![1,2].includes(status)||typeof d.itemId!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(d.itemId))throw new Error('京喜签到状态不明确，请查看日志');
 const list=d.signList;
 if(list!==undefined&&!Array.isArray(list))throw new Error('京喜签到记录结构变化，请查看日志');
 const today=Array.isArray(list)&&list.some(x=>typeof x==='string'&&x.startsWith(jxDay()+'_'));
 if((status===2&&!today)||(status===1&&today))throw new Error('京喜签到状态与今日记录不一致，请查看日志');
 return {done:status===2,days,itemId:d.itemId};
}
function jxStateDetails(data){
 const d=data&&data.data||{},list=d.signList;
 return {status:jxCount(d.status),roundDays:jxCount(d.alreadySignDays),totalDays:jxCount(d.totalSignDays),
  todayRecorded:Array.isArray(list)?list.some(x=>typeof x==='string'&&x.startsWith(jxDay()+'_')):false};
}
function jxRewards(data){
 const rows=data&&data.data&&data.data.prizeInfos;
 let beans=0,couponAmount=0,couponCount=0;
 if(Array.isArray(rows))for(const row of rows){
  if(!row||row.discount===null||row.discount===undefined||row.discount==='')continue;
  const amount=Number(row.discount);if(!Number.isFinite(amount)||amount<=0||amount>100000)continue;
  if(Number(row.prizeType)===2&&Number.isInteger(amount))beans+=amount;
  if(Number(row.prizeType)===1){couponAmount+=amount;couponCount++;}
 }
 return {beanQuantity:beans,couponAmount:Number(couponAmount.toFixed(2)),couponCount};
}
function jxSummary(r){
 if(r.status==='signed_confirmed'||r.status==='already_done'){
  let text=r.status==='already_done'?'今天已签到':r.beanQuantity>0?'获得 '+r.beanQuantity+' 京豆':r.couponCount>0?'获得优惠券，面额合计 '+r.couponAmount+' 元':'已签到，奖励见活动页';
  if(r.roundDays>0)text+='，本轮第 '+r.roundDays+' 天';return '签到成功，'+text+'。';
 }
 if(r.status==='claim_success_verify_unconfirmed')return '领取返回成功，状态复查未确认，请查看活动页。';
 if(/签名环境版本不兼容|签名环境结构不完整/.test(r.message||''))return '签到失败，签名环境不兼容，请查看日志。';
 if(/凭据|未登[录陆]|登录|账号/.test(r.message||''))return '签到失败，凭据可能失效或不完整，请重新获取京喜凭据。';
 return '签到失败，请查看执行日志或最近结果。';
}
function jxCapturedBody(params,kind){
 if(!params||params.appid!=='jx_h5_babel'||params.channel!=='jxh5'||params.client!=='jxh5')throw new Error('京喜活动请求来源不符');
 const b=JSON.parse(params.body||'{}');
 if(kind==='environment'){
  if(params.functionId!=='jxzy_active_queryActive'||b.pageId!==JX_PAGE)throw new Error('京喜页面签名环境来源不符');
 }else if(b.source!=='jxzy'||b.craftId!==JX_CRAFT||params.functionId!==(kind==='query'?'jxzy_active_querySign':'jxzy_active_drawSign'))throw new Error('京喜签到活动模板不符');
 if(Number(b.sceneval)!==2||Number(b.buid)!==325||typeof b.appCode!=='string'||!b.appCode)throw new Error('京喜页面参数不完整');
 return b;
}
function jxObservedAt(){const value=typeof $script!=='undefined'&&$script.startTime?Number(new Date($script.startTime)):NaN;return Number.isFinite(value)&&value>0&&value<=Date.now()?value:Date.now();}
// Public frontend HMAC-MD5 implementation and parameter ordering.
// Source: https://storage11.360buyimg.com/ifloors/00038951/static/js/main.2eeb94e2.js
function jxBodySign(body){
function Ae(e,t){var n=(65535&e)+(65535&t);return(e>>16)+(t>>16)+(n>>16)<<16|65535&n}function He(e,t,n,r,o,i){return Ae((a=Ae(Ae(t,e),Ae(r,i)))<<(c=o)|a>>>32-c,n);var a,c}function Ne(e,t,n,r,o,i,a){return He(t&n|~t&r,e,t,o,i,a)}function Le(e,t,n,r,o,i,a){return He(t&r|n&~r,e,t,o,i,a)}function Je(e,t,n,r,o,i,a){return He(t^n^r,e,t,o,i,a)}function Be(e,t,n,r,o,i,a){return He(n^(t|~r),e,t,o,i,a)}function Me(e,t){var n,r,o,i,a;e[t>>5]|=128<<t%32,e[14+(t+64>>>9<<4)]=t;var c=1732584193,u=-271733879,s=-1732584194,l=271733878;for(n=0;n<e.length;n+=16)r=c,o=u,i=s,a=l,c=Ne(c,u,s,l,e[n],7,-680876936),l=Ne(l,c,u,s,e[n+1],12,-389564586),s=Ne(s,l,c,u,e[n+2],17,606105819),u=Ne(u,s,l,c,e[n+3],22,-1044525330),c=Ne(c,u,s,l,e[n+4],7,-176418897),l=Ne(l,c,u,s,e[n+5],12,1200080426),s=Ne(s,l,c,u,e[n+6],17,-1473231341),u=Ne(u,s,l,c,e[n+7],22,-45705983),c=Ne(c,u,s,l,e[n+8],7,1770035416),l=Ne(l,c,u,s,e[n+9],12,-1958414417),s=Ne(s,l,c,u,e[n+10],17,-42063),u=Ne(u,s,l,c,e[n+11],22,-1990404162),c=Ne(c,u,s,l,e[n+12],7,1804603682),l=Ne(l,c,u,s,e[n+13],12,-40341101),s=Ne(s,l,c,u,e[n+14],17,-1502002290),c=Le(c,u=Ne(u,s,l,c,e[n+15],22,1236535329),s,l,e[n+1],5,-165796510),l=Le(l,c,u,s,e[n+6],9,-1069501632),s=Le(s,l,c,u,e[n+11],14,643717713),u=Le(u,s,l,c,e[n],20,-373897302),c=Le(c,u,s,l,e[n+5],5,-701558691),l=Le(l,c,u,s,e[n+10],9,38016083),s=Le(s,l,c,u,e[n+15],14,-660478335),u=Le(u,s,l,c,e[n+4],20,-405537848),c=Le(c,u,s,l,e[n+9],5,568446438),l=Le(l,c,u,s,e[n+14],9,-1019803690),s=Le(s,l,c,u,e[n+3],14,-187363961),u=Le(u,s,l,c,e[n+8],20,1163531501),c=Le(c,u,s,l,e[n+13],5,-1444681467),l=Le(l,c,u,s,e[n+2],9,-51403784),s=Le(s,l,c,u,e[n+7],14,1735328473),c=Je(c,u=Le(u,s,l,c,e[n+12],20,-1926607734),s,l,e[n+5],4,-378558),l=Je(l,c,u,s,e[n+8],11,-2022574463),s=Je(s,l,c,u,e[n+11],16,1839030562),u=Je(u,s,l,c,e[n+14],23,-35309556),c=Je(c,u,s,l,e[n+1],4,-1530992060),l=Je(l,c,u,s,e[n+4],11,1272893353),s=Je(s,l,c,u,e[n+7],16,-155497632),u=Je(u,s,l,c,e[n+10],23,-1094730640),c=Je(c,u,s,l,e[n+13],4,681279174),l=Je(l,c,u,s,e[n],11,-358537222),s=Je(s,l,c,u,e[n+3],16,-722521979),u=Je(u,s,l,c,e[n+6],23,76029189),c=Je(c,u,s,l,e[n+9],4,-640364487),l=Je(l,c,u,s,e[n+12],11,-421815835),s=Je(s,l,c,u,e[n+15],16,530742520),c=Be(c,u=Je(u,s,l,c,e[n+2],23,-995338651),s,l,e[n],6,-198630844),l=Be(l,c,u,s,e[n+7],10,1126891415),s=Be(s,l,c,u,e[n+14],15,-1416354905),u=Be(u,s,l,c,e[n+5],21,-57434055),c=Be(c,u,s,l,e[n+12],6,1700485571),l=Be(l,c,u,s,e[n+3],10,-1894986606),s=Be(s,l,c,u,e[n+10],15,-1051523),u=Be(u,s,l,c,e[n+1],21,-2054922799),c=Be(c,u,s,l,e[n+8],6,1873313359),l=Be(l,c,u,s,e[n+15],10,-30611744),s=Be(s,l,c,u,e[n+6],15,-1560198380),u=Be(u,s,l,c,e[n+13],21,1309151649),c=Be(c,u,s,l,e[n+4],6,-145523070),l=Be(l,c,u,s,e[n+11],10,-1120210379),s=Be(s,l,c,u,e[n+2],15,718787259),u=Be(u,s,l,c,e[n+9],21,-343485551),c=Ae(c,r),u=Ae(u,o),s=Ae(s,i),l=Ae(l,a);return[c,u,s,l]}function qe(e){var t,n="",r=32*e.length;for(t=0;t<r;t+=8)n+=String.fromCharCode(e[t>>5]>>>t%32&255);return n}function Ue(e){var t,n=[];for(n[(e.length>>2)-1]=void 0,t=0;t<n.length;t+=1)n[t]=0;var r=8*e.length;for(t=0;t<r;t+=8)n[t>>5]|=(255&e.charCodeAt(t/8))<<t%32;return n}function Fe(e){return qe(Me(Ue(e),8*e.length))}function Ge(e){var t,n,r="";for(n=0;n<e.length;n+=1)t=e.charCodeAt(n),r+="0123456789abcdef".charAt(t>>>4&15)+"0123456789abcdef".charAt(15&t);return r}function Ve(e){return unescape(encodeURIComponent(e))}function ze(e){return Fe(Ve(e))}function Ke(e,t){return function(e,t){var n,r,o=Ue(e),i=[],a=[];for(i[15]=a[15]=void 0,o.length>16&&(o=Me(o,8*e.length)),n=0;n<16;n+=1)i[n]=909522486^o[n],a[n]=1549556828^o[n];return r=Me(i.concat(Ue(t)),512+8*t.length),qe(Me(a.concat(r),640))}(Ve(e),Ve(t))}var $e=function(e,t,n,r){return r?Fe(e):t?n?Ke(t,e):Ge(Ke(t,e)):n?ze(e):Ge(ze(e))};function Xe(e){var t=function(e){var t="";for(var n in e){var r=e[n];r instanceof Object&&(r=JSON.stringify(r)),null!=r&&null!=r&&("number"==typeof r||"boolean"==typeof r||""!=r)&&(t+="&"+r)}return t=t.substring(1,t.length)}(function(e){var t=[],n=0;for(var r in e)t[n]=r,n++;var o=t.sort(),i={};for(var a in o)i[o[a]]=e[o[a]];return i}(e=JSON.parse(e)));return function(e){var t=arguments.length>1&&void 0!==arguments[1]?arguments[1]:{},n=t.key,r=void 0===n?null:n,o=t.raw,i=void 0!==o&&o;return $e(e,r,i)}(t=t.toString(),{key:"xtl_sqg_mall-^&*-damai_(789)_@#$"})}
const clean=Object.assign({},body);delete clean.signStr;return Xe(JSON.stringify(clean));
}
// Decode this SDK's reversed custom Base64 locally. Never log decoded values.
function jxDecodeEnvironment(encoded) {
  const map='rqponmlkjihgfedcbaZYXWVUTSRQPONMLKJIHGFEDCBA-_9876543210zyxwvuts';
  if(typeof encoded!=='string'||encoded.length<16||encoded.length>12000)throw new Error('原始签名环境长度异常');
  let bits=0,value=0,bytes=[];
  for(let i=encoded.length-1;i>=0;i--) {
    const n=map.indexOf(encoded[i]);
    if(n<0)throw new Error('原始签名环境编码不符');
    value=(value<<6)|n;bits+=6;
    if(bits>=8){bits-=8;bytes.push(value>>>bits&255);}
  }
  // encode() appends padding data. Extract only the complete JSON object.
  const first=bytes.indexOf(123),last=bytes.lastIndexOf(125);
  if(first<0||last<=first)throw new Error('原始签名环境不是 JSON');
  const json=decodeURIComponent(bytes.slice(first,last+1).map(b=>'%'+b.toString(16).padStart(2,'0')).join(''));
  const env=JSON.parse(json);
  if(!env||typeof env!=='object'||Array.isArray(env)||!env.extend||typeof env.extend!=='object'||Array.isArray(env.extend)||!env.pp||typeof env.pp!=='object'||Array.isArray(env.pp)||typeof env.fp!=='string')throw new Error('签名环境结构不完整，请保留当前凭据以便排查');
  if(!['h5_file_v5.3.5','h5_file_v5.3.6'].includes(env.v)){
    // Version identifiers are safe to report; never log decoded device/account data.
    const version=typeof env.v==='string'&&/^h5_file_v[0-9.]{1,24}$/.test(env.v)?env.v:'缺失或无法识别';
    throw new Error('签名环境版本不兼容：'+version+'；当前脚本支持h5_file_v5.3.5、h5_file_v5.3.6');
  }
  return env;
}
(function(){
 let manualCapture=false;
 try{
  if(typeof $request==='undefined'||typeof $response==='undefined'||$request.method!=='POST'||Number($response.status)!==200)return;
  let options=typeof $argument==='object'&&$argument&&!Array.isArray($argument)?$argument:{};
  if(typeof $argument==='string'&&$argument.trim().startsWith('{'))options=JSON.parse($argument);
  const enabled=v=>v===true||v==='true',capture=enabled(options.capture),refresh=options.refreshLogin===undefined?true:enabled(options.refreshLogin);
  manualCapture=capture;
  if(!capture&&!refresh)return;
  const endpoint=jxEndpoint($request.url),params=Object.assign(jxParseForm(($request.url.split('?')[1]||'').split('#')[0]),jxParseForm($request.body));
  const kind={jxzy_active_querySign:'query',jxzy_active_drawSign:'claim',jxzy_active_queryActive:'environment'}[params.functionId];
  if(!kind)return;
  const body=jxCapturedBody(params,kind),data=JSON.parse($response.body||'{}');
  if(!jxAccepted(data))return;
  if(typeof body.signStr!=='string'||body.signStr!==jxBodySign(body))throw new Error('京喜页面签名规则变化，保留原凭据');
  if(kind==='query')jxStatus(data);
  if(kind==='claim'&&(!Array.isArray(data.data.signList)||!data.data.signList.some(x=>typeof x==='string'&&x.startsWith(jxDay()+'_'))))return;
  const headers={};['Cookie','User-Agent','Referer','Origin','x-rp-client','x-referer-page','request-from'].forEach(k=>{const value=jxHeader($request.headers,k);if(value)headers[k]=value;});
  const pin=jxCookie(headers.Cookie,'pt_pin');
  if(!pin||!jxCookie(headers.Cookie,'pt_key')||!headers['User-Agent']||!jxReferer(headers.Referer))throw new Error('京喜登录或页面凭据不完整');
  const previous=jxRead(JX_ACCOUNT,null);
  if(!capture&&(!previous||previous.pin!==pin))return;
  const observedAt=jxObservedAt();
  if(previous&&previous.pin===pin&&observedAt<Number(previous.updatedAt||0))return;
  const profile=previous&&previous.pin===pin?previous:{pin};
  const wasReady=!!(profile.query&&profile.signing);
  if(kind!=='query'){
   const parts=String(params.h5st||'').split(';'),expected=kind==='claim'?JX_SIGN_APP:'832f1';
   if(parts.length!==10||parts[5]!=='5.3'||parts[2]!==expected||kind==='claim'&&parts[9]!==JX_ENCODING)throw new Error('京喜签名版本或参数集合变化，保留原凭据');
   const env=jxDecodeEnvironment(parts[7]);
   if(!env.pp.p1||![pin,decodeURIComponent(pin)].includes(env.pp.p1))throw new Error('京喜签名环境账号不匹配');
   profile.signing={environment:parts[7],capturedAt:Date.now(),source:params.functionId,eidToken:params['x-api-eid-token']||''};
  }
  const clean=Object.assign({},params);delete clean.h5st;delete clean.t;
  delete body.time;delete body.signStr;clean.body=JSON.stringify(body);
  if(kind!=='environment')profile[kind]={endpoint,params:clean,capturedAt:Date.now()};
  profile.headers=headers;profile.updatedAt=observedAt;profile.capturedAt=Date.now();
  jxWrite(JX_ACCOUNT,profile);
  console.log('[京喜自营签到] '+(capture?'已获取':'已刷新')+'本插件的'+({query:'查询模板',claim:'领取模板与签名环境',environment:'页面签名环境'}[kind])+'，完整='+!!(profile.query&&profile.signing));
  if(!wasReady&&profile.query&&profile.signing)$notification.post('京喜自营签到','凭据已保存','可关闭获取开关，执行一次手动签到。');
 }catch(e){
  const message=/^(京喜|签名环境|原始签名环境)/.test(String(e.message))?String(e.message).slice(0,140):'凭据获取未完成，请查看页面请求';
  console.log('[京喜自营签到] '+message);
  if(manualCapture)$notification.post('京喜自营签到','凭据获取未完成',message);
 }finally{$done({});}
})();

}
function runFinanceCapture(context){
const {$request,$response,$argument,$persistentStore,$notification,$script,$httpClient,console}=context;
const $done=()=>{};
const ACCOUNT='JD_JR_CHECKIN_ACCOUNT_V1';
const day=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
const read=key=>{try{return JSON.parse($persistentStore.read(key)||'null');}catch(_){return null;}};
const save=(key,value)=>{if(!$persistentStore.write(JSON.stringify(value),key))throw Error('本地记录保存失败');};
const tell=message=>$notification.post('京东金融签到','',message);
  function form(text) {
    const obj = {};
    String(text || '').split('&').forEach(part => { const at = part.indexOf('='); if (at >= 0) obj[decodeURIComponent(part.slice(0, at).replace(/\+/g, ' '))] = decodeURIComponent(part.slice(at + 1).replace(/\+/g, ' ')); });
    return JSON.parse(obj.reqData || '{}');
  }
  function cashScope(params) {
    if(!params||!['JD_JR_APP','H5'].includes(params.site)||typeof params.channelSource!=='string'||!params.channelSource||!Number.isInteger(Number(params.signVersion))||Number(params.signVersion)<=0)return null;
    if(params.site==='JD_JR_APP'&&(!params.clientType||!params.clientVersion))return null;
    // App upgrades do not select another activity. Refresh clientVersion from
    // the latest query when signing, while keeping business/page scopes separate.
    return JSON.stringify(['site','channelSource','channelLv','signVersion','clientType'].map(k=>String(params[k]===undefined||params[k]===null?'':params[k])));
  }
  function loginPin(headers) {
    const cookie=headers&&headers.Cookie||'',pin=/(?:^|;\s*)pt_pin=([^;]+)/.exec(cookie);
    return pin&&/(?:^|;\s*)pt_key=[^;]+/.test(cookie)?pin[1]:null;
  }
  function safeCode(value){return /^[A-Za-z0-9_-]{1,32}$/.test(String(value))?String(value):null;}
  function body(response,trace) {
    if(trace){trace.apiCode=safeCode(response&&response.resultCode);trace.apiSuccess=!!response&&response.success===true;trace.businessCode=safeCode(response&&response.resultData&&response.resultData.resBusiCode);}
    if (!response || Number(response.resultCode) !== 0 || response.success !== true) throw new Error('接口请求失败：' + String(response && response.resultMsg || '查看日志'));
    const data = response.resultData;
    if (!data || Number(data.resBusiCode) !== 0 || !data.resBusiData) throw new Error('业务请求失败：' + String(data && data.resBusiMsg || '查看日志'));
    return data.resBusiData;
  }
  function doublePage(data){
    if(!data||data.hasError===true||!Array.isArray(data.resultList))throw new Error('双签状态结构异常');
    const rows=data.resultList.map(x=>x&&x.templateData&&x.templateData.data).filter(x=>x&&x.businessData&&Object.prototype.hasOwnProperty.call(x.businessData,'signInJd')&&Object.prototype.hasOwnProperty.call(x.businessData,'signInJr'));
    if(rows.length!==1||rows[0].businessCode!=='000sq')throw new Error('双签状态查询失败');
    const state=rows[0].businessData;
    if(String(state.dateTime||'').slice(0,10)!==day())throw new Error('双签状态日期异常');
    if(!['signInJd','signInJr','get'].every(k=>typeof state[k]==='boolean'))throw new Error('双签状态字段不完整');
    if(state.inconsistent===true)throw new Error('双签账号状态不一致，请到活动页检查');
    return state;
  }
  function capture() {
    const url = $request.url || '', endpoint = url.split('?')[0].split('/').pop();
    if($request.method!=='POST'||Number($response.status)!==200)return;
    if(endpoint==='getPageInfoDoubleSignInForH5'){
      if(!/^https:\/\/ms\.jr\.jd\.com\/gw2\/generic\/legogw\/h5\/m\/getPageInfoDoubleSignInForH5(?:\?|$)/.test(url))return;
      const response=JSON.parse($response.body),params=form($request.body);
      if(!response||response.success!==true||Number(response.resultCode)!==0||params.pageId!==11046)return;
      doublePage(response.resultData);
      const lower={};Object.keys($request.headers||{}).forEach(k=>{lower[k.toLowerCase()]=$request.headers[k];});
      const identity=/(?:^|;\s*)pt_pin=([^;]+)/.exec(lower.cookie||'');
      if(!identity||!/(?:^|;\s*)pt_key=[^;]+/.test(lower.cookie||''))throw new Error('双签登录凭据不完整');
      let profile=read(ACCOUNT)||{};if(profile.pin!==identity[1])profile={pin:identity[1]};
      const headers={Cookie:lower.cookie,'User-Agent':lower['user-agent']||'','Content-Type':'application/x-www-form-urlencoded',Origin:'https://member.jr.jd.com',Referer:'https://member.jr.jd.com/'};
      ['x-mlaas-at','sgm-context','x-rp-client'].forEach(k=>{if(lower[k])headers[k]=lower[k];});
      const first=!profile.doubleSign;
      profile.doubleSign={pin:profile.pin,headers,capturedAt:Date.now()};
      if(profile.headers)profile.headers.Cookie=lower.cookie;
      save(ACCOUNT,profile);console.log('[京东金融签到] 双签页面信息已更新');
      if(first)tell('双签页面信息已保存，金融签到后会检查双签礼包。');
      return;
    }
    if (!['queryWeekSignMain', 'queryCashSignSub', 'dailyCashSignReceive'].includes(endpoint)) return;
    if(!/^https:\/\/ms\.jr\.jd\.com\/gw2\/generic\/jrSign\/h5\/m\/(?:queryWeekSignMain|queryCashSignSub|dailyCashSignReceive)(?:\?|$)/.test(url))return;
    const response = JSON.parse($response.body), data = body(response), params = form($request.body);
    const scope=cashScope(params);
    if(!scope||endpoint==='dailyCashSignReceive'&&params.signType!=='sign')return;
    const h = {}; Object.keys($request.headers || {}).forEach(k => { h[k.toLowerCase()] = $request.headers[k]; });
    if (!h.cookie||!loginPin({Cookie:h.cookie})) throw new Error('没有取得完整登录Cookie');
    let profile = read(ACCOUNT) || {};
    const identity = /(?:^|;\s*)pt_pin=([^;]+)/.exec(h.cookie);
    if (!identity) throw new Error('没有取得账号标识');
    if (profile.pin !== identity[1]) profile = {};
    const priorScope=profile.scopeKey||cashScope(profile.query||profile.claim);
    if(priorScope&&priorScope!==scope)profile={pin:identity[1],doubleSign:profile.doubleSign};
    profile.pin = identity[1];
    profile.scopeKey=scope;
    profile.headers = { Cookie: h.cookie, 'User-Agent': h['user-agent'] || '', 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://member.jr.jd.com', Referer: 'https://member.jr.jd.com/activity/new-sign-in/home/' };
    if (endpoint === 'queryWeekSignMain') {
      if (typeof data.sign !== 'boolean') throw new Error('查询响应没有签到状态');
      profile.query = params;
    }
    if (params.riskDeviceParam) {profile.riskDeviceParam = params.riskDeviceParam;profile.riskScope=scope;}
    if (endpoint === 'dailyCashSignReceive') {
      const template = Object.assign({}, params); delete template.signData; delete template.nonce; delete template.signature;
      profile.claim = template;
      if (!profile.query) profile.query = Object.fromEntries(['channelSource', 'site', 'channelLv', 'signVersion', 'clientVersion', 'clientType'].map(k => [k, params[k]]));
    }
    profile.capturedAt = Date.now();
    const wasReady = !!(read(ACCOUNT) || {}).ready;
    profile.ready = !!(profile.query && profile.riskDeviceParam && cashScope(profile.query)===scope && (!profile.riskScope||profile.riskScope===scope));
    save(ACCOUNT, profile);
    console.log('[京东金融签到] 凭据已更新，完整=' + profile.ready);
    if (profile.ready && !wasReady) tell('签到凭据已保存，可手动执行一次验证。');
  }
capture();
}
function runHomeCapture(context){
const {$argument,$persistentStore,$notification,$httpClient,$done,$request,$response,$script,console,setTimeout,clearTimeout}=context;
const module=undefined;
// Capture/refresh this activity only; no requests, independent storage.
const JX_PAGE="2H8G6a7JecjqHH3t1ZWSoJjPtziP";
const JX_CRAFT="69ae8eb86a31c802e19f9f8f";
const JX_SIGN_APP="c50cc";
const JX_ENCODING="qbkgHGHQ8GlOIyVOF6JQ8G1P5WFW3yVSC61T-bEQGGlQI6ZNHuFT-bVR7qUT";
const JX_ACCOUNT='JD_HOME_CHECKIN_ACCOUNT_V1',JX_LAST='JD_HOME_CHECKIN_LAST_RESULT_V1';
const JX_HISTORY='JD_HOME_CHECKIN_HISTORY_V1',JX_LOCK='JD_HOME_CHECKIN_LOCK_V1',JX_ATTEMPT='JD_HOME_CHECKIN_ATTEMPT_V1';
function jxRead(key,fallback){const text=$persistentStore.read(key);if(!text)return fallback;try{return JSON.parse(text);}catch(_){throw new Error('家电家居本地记录无法解析，请重新获取凭据');}}
function jxWrite(key,value){if(!$persistentStore.write(JSON.stringify(value),key))throw new Error('家电家居本地记录保存失败');}
function jxDay(){return new Date(Date.now()+8*3600000).toISOString().slice(0,10);}
function jxCookie(text,name){const m=String(text||'').match(new RegExp('(?:^|;\\s*)'+name+'=([^;]+)'));return m?m[1]:'';}
function jxHeader(headers,name){const key=Object.keys(headers||{}).find(k=>k.toLowerCase()===name.toLowerCase());return key?headers[key]:'';}
function jxForm(params){return Object.keys(params).map(k=>encodeURIComponent(k)+'='+encodeURIComponent(params[k])).join('&');}
function jxParseForm(text){const out={};String(text||'').split('&').forEach(part=>{if(!part)return;const n=part.indexOf('='),decode=s=>decodeURIComponent(s.replace(/\+/g,' '));out[decode(n<0?part:part.slice(0,n))]=decode(n<0?'':part.slice(n+1));});return out;}
function jxEndpoint(url){if(!/^https:\/\/api\.m\.jd\.com\/api(?:\?|$)/.test(String(url)))throw new Error('家电家居签到接口来源不符');return 'https://api.m.jd.com/api';}
function jxReferer(url){return new RegExp('^https://pro\\.m\\.jd\\.com/mall/active/'+JX_PAGE+'/index\\.html(?:\\?|$)').test(String(url||''));}
function jxAccepted(data){return !!data&&String(data.code)==='0'&&!!data.data&&typeof data.data==='object'&&!Array.isArray(data.data);}
function jxMessage(data){return String(data&& (data.msg||data.message||data.errMsg)||'无说明').replace(/https?:\/\/\S+/g,'[链接]').slice(0,120);}
function jxCount(value){const n=Number(value);return value!==null&&value!==undefined&&value!==''&&Number.isInteger(n)&&n>=0&&n<=10000?n:null;}
function jxStatus(data){
 if(!jxAccepted(data))throw new Error('家电家居签到查询失败：'+String(data&&data.code)+' '+jxMessage(data));
 const d=data.data,status=jxCount(d.status),days=jxCount(d.alreadySignDays);
 if(days===null||![1,2].includes(status)||typeof d.itemId!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(d.itemId))throw new Error('家电家居签到状态不明确，请查看日志');
 const list=d.signList;
 if(list!==undefined&&!Array.isArray(list))throw new Error('家电家居签到记录结构变化，请查看日志');
 const today=Array.isArray(list)&&list.some(x=>typeof x==='string'&&x.startsWith(jxDay()+'_'));
 if((status===2&&!today)||(status===1&&today))throw new Error('家电家居签到状态与今日记录不一致，请查看日志');
 return {done:status===2,days,itemId:d.itemId};
}
function jxStateDetails(data){
 const d=data&&data.data||{},list=d.signList;
 return {status:jxCount(d.status),roundDays:jxCount(d.alreadySignDays),totalDays:jxCount(d.totalSignDays),
  todayRecorded:Array.isArray(list)?list.some(x=>typeof x==='string'&&x.startsWith(jxDay()+'_')):false};
}
function jxRewards(data){
 const rows=data&&data.data&&data.data.prizeInfos;
 let beans=0,couponAmount=0,couponCount=0;
 if(Array.isArray(rows))for(const row of rows){
  if(!row||row.discount===null||row.discount===undefined||row.discount==='')continue;
  const amount=Number(row.discount);if(!Number.isFinite(amount)||amount<=0||amount>100000)continue;
  if(Number(row.prizeType)===2&&Number.isInteger(amount))beans+=amount;
  if(Number(row.prizeType)===1){couponAmount+=amount;couponCount++;}
 }
 return {beanQuantity:beans,couponAmount:Number(couponAmount.toFixed(2)),couponCount};
}
function jxSummary(r){
 if(r.status==='signed_confirmed'||r.status==='already_done'){
  let text=r.status==='already_done'?'今天已签到':r.beanQuantity>0?'获得 '+r.beanQuantity+' 京豆':r.couponCount>0?'获得优惠券，面额合计 '+r.couponAmount+' 元':'已签到，奖励见活动页';
  if(r.roundDays>0)text+='，本轮第 '+r.roundDays+' 天';return '签到成功，'+text+'。';
 }
 if(r.status==='claim_success_verify_unconfirmed')return '领取返回成功，状态复查未确认，请查看活动页。';
 if(/签名环境版本不兼容|签名环境结构不完整/.test(r.message||''))return '签到失败，签名环境不兼容，请查看日志。';
 if(/凭据|未登[录陆]|登录|账号/.test(r.message||''))return '签到失败，凭据可能失效或不完整，请重新获取家电家居凭据。';
 return '签到失败，请查看执行日志或最近结果。';
}
function jxCapturedBody(params,kind){
 if(!params||params.appid!=='jx_h5_babel'||params.channel!=='jxh5'||params.client!=='jxh5')throw new Error('家电家居活动请求来源不符');
 const b=JSON.parse(params.body||'{}');
 if(kind==='environment'){
  if(params.functionId!=='jxzy_active_queryActive'||b.pageId!==JX_PAGE)throw new Error('家电家居页面签名环境来源不符');
 }else if(b.source!=='jxzy'||b.craftId!==JX_CRAFT||params.functionId!==(kind==='query'?'jxzy_active_querySign':'jxzy_active_drawSign'))throw new Error('家电家居签到活动模板不符');
 if(Number(b.sceneval)!==2||Number(b.buid)!==325||typeof b.appCode!=='string'||!b.appCode)throw new Error('家电家居页面参数不完整');
 return b;
}
function jxObservedAt(){const value=typeof $script!=='undefined'&&$script.startTime?Number(new Date($script.startTime)):NaN;return Number.isFinite(value)&&value>0&&value<=Date.now()?value:Date.now();}
// Public frontend HMAC-MD5 implementation and parameter ordering.
// Source: https://storage11.360buyimg.com/ifloors/00038951/static/js/main.2eeb94e2.js
function jxBodySign(body){
function Ae(e,t){var n=(65535&e)+(65535&t);return(e>>16)+(t>>16)+(n>>16)<<16|65535&n}function He(e,t,n,r,o,i){return Ae((a=Ae(Ae(t,e),Ae(r,i)))<<(c=o)|a>>>32-c,n);var a,c}function Ne(e,t,n,r,o,i,a){return He(t&n|~t&r,e,t,o,i,a)}function Le(e,t,n,r,o,i,a){return He(t&r|n&~r,e,t,o,i,a)}function Je(e,t,n,r,o,i,a){return He(t^n^r,e,t,o,i,a)}function Be(e,t,n,r,o,i,a){return He(n^(t|~r),e,t,o,i,a)}function Me(e,t){var n,r,o,i,a;e[t>>5]|=128<<t%32,e[14+(t+64>>>9<<4)]=t;var c=1732584193,u=-271733879,s=-1732584194,l=271733878;for(n=0;n<e.length;n+=16)r=c,o=u,i=s,a=l,c=Ne(c,u,s,l,e[n],7,-680876936),l=Ne(l,c,u,s,e[n+1],12,-389564586),s=Ne(s,l,c,u,e[n+2],17,606105819),u=Ne(u,s,l,c,e[n+3],22,-1044525330),c=Ne(c,u,s,l,e[n+4],7,-176418897),l=Ne(l,c,u,s,e[n+5],12,1200080426),s=Ne(s,l,c,u,e[n+6],17,-1473231341),u=Ne(u,s,l,c,e[n+7],22,-45705983),c=Ne(c,u,s,l,e[n+8],7,1770035416),l=Ne(l,c,u,s,e[n+9],12,-1958414417),s=Ne(s,l,c,u,e[n+10],17,-42063),u=Ne(u,s,l,c,e[n+11],22,-1990404162),c=Ne(c,u,s,l,e[n+12],7,1804603682),l=Ne(l,c,u,s,e[n+13],12,-40341101),s=Ne(s,l,c,u,e[n+14],17,-1502002290),c=Le(c,u=Ne(u,s,l,c,e[n+15],22,1236535329),s,l,e[n+1],5,-165796510),l=Le(l,c,u,s,e[n+6],9,-1069501632),s=Le(s,l,c,u,e[n+11],14,643717713),u=Le(u,s,l,c,e[n],20,-373897302),c=Le(c,u,s,l,e[n+5],5,-701558691),l=Le(l,c,u,s,e[n+10],9,38016083),s=Le(s,l,c,u,e[n+15],14,-660478335),u=Le(u,s,l,c,e[n+4],20,-405537848),c=Le(c,u,s,l,e[n+9],5,568446438),l=Le(l,c,u,s,e[n+14],9,-1019803690),s=Le(s,l,c,u,e[n+3],14,-187363961),u=Le(u,s,l,c,e[n+8],20,1163531501),c=Le(c,u,s,l,e[n+13],5,-1444681467),l=Le(l,c,u,s,e[n+2],9,-51403784),s=Le(s,l,c,u,e[n+7],14,1735328473),c=Je(c,u=Le(u,s,l,c,e[n+12],20,-1926607734),s,l,e[n+5],4,-378558),l=Je(l,c,u,s,e[n+8],11,-2022574463),s=Je(s,l,c,u,e[n+11],16,1839030562),u=Je(u,s,l,c,e[n+14],23,-35309556),c=Je(c,u,s,l,e[n+1],4,-1530992060),l=Je(l,c,u,s,e[n+4],11,1272893353),s=Je(s,l,c,u,e[n+7],16,-155497632),u=Je(u,s,l,c,e[n+10],23,-1094730640),c=Je(c,u,s,l,e[n+13],4,681279174),l=Je(l,c,u,s,e[n],11,-358537222),s=Je(s,l,c,u,e[n+3],16,-722521979),u=Je(u,s,l,c,e[n+6],23,76029189),c=Je(c,u,s,l,e[n+9],4,-640364487),l=Je(l,c,u,s,e[n+12],11,-421815835),s=Je(s,l,c,u,e[n+15],16,530742520),c=Be(c,u=Je(u,s,l,c,e[n+2],23,-995338651),s,l,e[n],6,-198630844),l=Be(l,c,u,s,e[n+7],10,1126891415),s=Be(s,l,c,u,e[n+14],15,-1416354905),u=Be(u,s,l,c,e[n+5],21,-57434055),c=Be(c,u,s,l,e[n+12],6,1700485571),l=Be(l,c,u,s,e[n+3],10,-1894986606),s=Be(s,l,c,u,e[n+10],15,-1051523),u=Be(u,s,l,c,e[n+1],21,-2054922799),c=Be(c,u,s,l,e[n+8],6,1873313359),l=Be(l,c,u,s,e[n+15],10,-30611744),s=Be(s,l,c,u,e[n+6],15,-1560198380),u=Be(u,s,l,c,e[n+13],21,1309151649),c=Be(c,u,s,l,e[n+4],6,-145523070),l=Be(l,c,u,s,e[n+11],10,-1120210379),s=Be(s,l,c,u,e[n+2],15,718787259),u=Be(u,s,l,c,e[n+9],21,-343485551),c=Ae(c,r),u=Ae(u,o),s=Ae(s,i),l=Ae(l,a);return[c,u,s,l]}function qe(e){var t,n="",r=32*e.length;for(t=0;t<r;t+=8)n+=String.fromCharCode(e[t>>5]>>>t%32&255);return n}function Ue(e){var t,n=[];for(n[(e.length>>2)-1]=void 0,t=0;t<n.length;t+=1)n[t]=0;var r=8*e.length;for(t=0;t<r;t+=8)n[t>>5]|=(255&e.charCodeAt(t/8))<<t%32;return n}function Fe(e){return qe(Me(Ue(e),8*e.length))}function Ge(e){var t,n,r="";for(n=0;n<e.length;n+=1)t=e.charCodeAt(n),r+="0123456789abcdef".charAt(t>>>4&15)+"0123456789abcdef".charAt(15&t);return r}function Ve(e){return unescape(encodeURIComponent(e))}function ze(e){return Fe(Ve(e))}function Ke(e,t){return function(e,t){var n,r,o=Ue(e),i=[],a=[];for(i[15]=a[15]=void 0,o.length>16&&(o=Me(o,8*e.length)),n=0;n<16;n+=1)i[n]=909522486^o[n],a[n]=1549556828^o[n];return r=Me(i.concat(Ue(t)),512+8*t.length),qe(Me(a.concat(r),640))}(Ve(e),Ve(t))}var $e=function(e,t,n,r){return r?Fe(e):t?n?Ke(t,e):Ge(Ke(t,e)):n?ze(e):Ge(ze(e))};function Xe(e){var t=function(e){var t="";for(var n in e){var r=e[n];r instanceof Object&&(r=JSON.stringify(r)),null!=r&&null!=r&&("number"==typeof r||"boolean"==typeof r||""!=r)&&(t+="&"+r)}return t=t.substring(1,t.length)}(function(e){var t=[],n=0;for(var r in e)t[n]=r,n++;var o=t.sort(),i={};for(var a in o)i[o[a]]=e[o[a]];return i}(e=JSON.parse(e)));return function(e){var t=arguments.length>1&&void 0!==arguments[1]?arguments[1]:{},n=t.key,r=void 0===n?null:n,o=t.raw,i=void 0!==o&&o;return $e(e,r,i)}(t=t.toString(),{key:"xtl_sqg_mall-^&*-damai_(789)_@#$"})}
const clean=Object.assign({},body);delete clean.signStr;return Xe(JSON.stringify(clean));
}
// Decode this SDK's reversed custom Base64 locally. Never log decoded values.
function jxDecodeEnvironment(encoded) {
  const map='rqponmlkjihgfedcbaZYXWVUTSRQPONMLKJIHGFEDCBA-_9876543210zyxwvuts';
  if(typeof encoded!=='string'||encoded.length<16||encoded.length>12000)throw new Error('原始签名环境长度异常');
  let bits=0,value=0,bytes=[];
  for(let i=encoded.length-1;i>=0;i--) {
    const n=map.indexOf(encoded[i]);
    if(n<0)throw new Error('原始签名环境编码不符');
    value=(value<<6)|n;bits+=6;
    if(bits>=8){bits-=8;bytes.push(value>>>bits&255);}
  }
  // encode() appends padding data. Extract only the complete JSON object.
  const first=bytes.indexOf(123),last=bytes.lastIndexOf(125);
  if(first<0||last<=first)throw new Error('原始签名环境不是 JSON');
  const json=decodeURIComponent(bytes.slice(first,last+1).map(b=>'%'+b.toString(16).padStart(2,'0')).join(''));
  const env=JSON.parse(json);
  if(!env||typeof env!=='object'||Array.isArray(env)||!env.extend||typeof env.extend!=='object'||Array.isArray(env.extend)||!env.pp||typeof env.pp!=='object'||Array.isArray(env.pp)||typeof env.fp!=='string')throw new Error('签名环境结构不完整，请保留当前凭据以便排查');
  if(!['h5_file_v5.3.5','h5_file_v5.3.6'].includes(env.v)){
    // Version identifiers are safe to report; never log decoded device/account data.
    const version=typeof env.v==='string'&&/^h5_file_v[0-9.]{1,24}$/.test(env.v)?env.v:'缺失或无法识别';
    throw new Error('签名环境版本不兼容：'+version+'；当前脚本支持h5_file_v5.3.5、h5_file_v5.3.6');
  }
  return env;
}
(function(){
 let manualCapture=false;
 try{
  if(typeof $request==='undefined'||typeof $response==='undefined'||$request.method!=='POST'||Number($response.status)!==200)return;
  let options=typeof $argument==='object'&&$argument&&!Array.isArray($argument)?$argument:{};
  if(typeof $argument==='string'&&$argument.trim().startsWith('{'))options=JSON.parse($argument);
  const enabled=v=>v===true||v==='true',capture=enabled(options.capture),refresh=options.refreshLogin===undefined?true:enabled(options.refreshLogin);
  manualCapture=capture;
  if(!capture&&!refresh)return;
  const endpoint=jxEndpoint($request.url),params=Object.assign(jxParseForm(($request.url.split('?')[1]||'').split('#')[0]),jxParseForm($request.body));
  const kind={jxzy_active_querySign:'query',jxzy_active_drawSign:'claim',jxzy_active_queryActive:'environment'}[params.functionId];
  if(!kind)return;
  const body=jxCapturedBody(params,kind),data=JSON.parse($response.body||'{}');
  if(!jxAccepted(data))return;
  if(typeof body.signStr!=='string'||body.signStr!==jxBodySign(body))throw new Error('家电家居页面签名规则变化，保留原凭据');
  if(kind==='query')jxStatus(data);
  if(kind==='claim'&&(!Array.isArray(data.data.signList)||!data.data.signList.some(x=>typeof x==='string'&&x.startsWith(jxDay()+'_'))))return;
  const headers={};['Cookie','User-Agent','Referer','Origin','x-rp-client','x-referer-page','request-from'].forEach(k=>{const value=jxHeader($request.headers,k);if(value)headers[k]=value;});
  const pin=jxCookie(headers.Cookie,'pt_pin');
  if(!pin||!jxCookie(headers.Cookie,'pt_key')||!headers['User-Agent']||!jxReferer(headers.Referer))throw new Error('家电家居登录或页面凭据不完整');
  const previous=jxRead(JX_ACCOUNT,null);
  if(!capture&&(!previous||previous.pin!==pin))return;
  const observedAt=jxObservedAt();
  if(previous&&previous.pin===pin&&observedAt<Number(previous.updatedAt||0))return;
  const profile=previous&&previous.pin===pin?previous:{pin};
  const wasReady=!!(profile.query&&profile.signing);
  if(kind!=='query'){
   const parts=String(params.h5st||'').split(';'),expected=kind==='claim'?JX_SIGN_APP:'832f1';
   if(parts.length!==10||parts[5]!=='5.3'||parts[2]!==expected||kind==='claim'&&parts[9]!==JX_ENCODING)throw new Error('家电家居签名版本或参数集合变化，保留原凭据');
   const env=jxDecodeEnvironment(parts[7]);
   if(!env.pp.p1||![pin,decodeURIComponent(pin)].includes(env.pp.p1))throw new Error('家电家居签名环境账号不匹配');
   profile.signing={environment:parts[7],capturedAt:Date.now(),source:params.functionId,eidToken:params['x-api-eid-token']||''};
  }
  const clean=Object.assign({},params);delete clean.h5st;delete clean.t;
  delete body.time;delete body.signStr;clean.body=JSON.stringify(body);
  if(kind!=='environment')profile[kind]={endpoint,params:clean,capturedAt:Date.now()};
  profile.headers=headers;profile.updatedAt=observedAt;profile.capturedAt=Date.now();
  jxWrite(JX_ACCOUNT,profile);
  console.log('[家电家居] '+(capture?'已获取':'已刷新')+'本插件的'+({query:'查询模板',claim:'领取模板与签名环境',environment:'页面签名环境'}[kind])+'，完整='+!!(profile.query&&profile.signing));
  if(!wasReady&&profile.query&&profile.signing)$notification.post('家电家居','凭据已保存','可关闭获取开关，执行一次手动签到。');
 }catch(e){
  const message=/^(家电家居|签名环境|原始签名环境)/.test(String(e.message))?String(e.message).slice(0,140):'凭据获取未完成，请查看页面请求';
  console.log('[家电家居] '+message);
  if(manualCapture)$notification.post('家电家居','凭据获取未完成',message);
 }finally{$done({});}
})();

}
// 434 capture: native coupon-centre scene. Independent of the retired Faker clients.
const JC_KEY='JD_COUPON_ACTIVITY_ACCOUNT_V1',JC_JOURNAL='JD_COUPON_ACTIVITY_ATTEMPTS_V1';
const JC_PAGE='2BGmkjr2mbi81R4ozsAR1ragZcyh';
const JC_SCENES={jinquan:JC_PAGE,jinquan3:'2BuMtujoMx1EPnFvUrUpsrYucqUK'};
const JC_APIS=['sh_c_query_task_list','sh_c_query_reward_list','sh_c_do_task'];
const JC_ENCODING='of7rHGHQ8GlOIyVOF6JQ8G1P5WFW3yVSC61T-bEQGGlQI6ZNHuFT-bVR7qUT';
function jcProblem(label,j){const parts=[];for(const [k,v]of [['code',j?.code],['subCode',j?.data?.subCode]])if(/^-?\d{1,10}$/.test(String(v)))parts.push(k+'='+v);return Error(label+(parts.length?'（'+parts.join('，')+'）':''));}
function jcData(j){
 if(!j||String(j.code)!=='0'||j.success!==true||!j.data||typeof j.data!=='object'||Array.isArray(j.data))throw jcProblem('领券中心请求未通过',j);
 return j.data;
}
function jcList(j){const d=jcData(j);if(String(d.subCode)!=='0'||!Array.isArray(d.taskList)||d.taskList.length>100)throw jcProblem('领券中心任务列表变化',j);return d.taskList;}
function jsCouponCapture(host,req,res,decode){
 if(req.method!=='POST'||Number(res.status)!==200||jsHeader(req.headers,'X-Lazing-Activity-Run')==='1'||jsHeader(req.headers,'X-Lazing-Signin-Run')==='1')return false;
 const p=jsParams(req);if(p.functionId!=='sh_c_query_task_list'||p.appid!=='hourly-m'||!['apple','ios'].includes(p.client))return false;
 if(!/^https:\/\/api\.m\.jd\.com\/(?:api|client\.action)(?:\?|$)/.test(String(req.url)))return false;
 const b=JSON.parse(p.body||'{}');if(!Object.prototype.hasOwnProperty.call(JC_SCENES,b.scene)||b.viewStage!=='taskList')return false;
 jcList(JSON.parse(res.body||'{}'));
 const headers={};for(const k of ['Cookie','User-Agent','Referer','Origin','x-rp-client','wg-sdk-token']){const v=jsHeader(req.headers,k);if(v)headers[k]=v;}
 const pair=jsPair(headers.Cookie),sig=String(p.h5st||'').split(';');
 const pages=b.scene==='jinquan3'?[JC_SCENES.jinquan3,JC_PAGE]:[JC_SCENES[b.scene]];
 if(!pair||!headers['User-Agent']||!pages.some(page=>new RegExp('^https://pro\\.m\\.jd\\.com/mall/active/'+page+'/index\\.html(?:\\?|$)').test(headers.Referer||'')))return false;
 const bound=host.read(JS_KEYS.bound,null)||host.read('QL_BRIDGE_ACCOUNT_V1',null),old=host.read(JC_KEY,null);
 if(bound?.pin&&bound.pin!==pair.pin||old?.pin&&old.pin!==pair.pin)throw Error('领券中心账号不一致');
 if(sig.length!==10||sig[2]!=='35fa0'||sig[5]!=='5.3'||sig[9]!==JC_ENCODING||!p['x-api-eid-token'])return false;
 const env=decode(sig[7]);if(![pair.pin,decodeURIComponent(pair.pin)].includes(env.pp?.p1))return false;
 const at=host.observedAt||Date.now();if(at<Number(old?.capturedAt||0))return false;
 // No old signature, timer, item, assignment or completed-action body is retained.
 const params={};for(const k of ['appid','client','clientVersion','loginType','uuid','openudid','x_app_key','eid','x-api-eid-token','lat','lng'])if(p[k]!==undefined)params[k]=p[k];
 params.method='POST';
 const common={scene:b.scene};for(const k of ['lat','lng','area','gcLat','gcLng','lbsParamMap'])if(b[k]!==undefined)common[k]=b[k];
 host.write(JC_KEY,{pin:pair.pin,headers,params,common,signing:{environment:sig[7],encoding:sig[9]},capturedAt:at});return true;
}
function jsActivityTaskCapture(host,req,res,decode){
 if(req?.method!=='POST'||Number(res?.status)!==200||jsHeader(req.headers,'X-Lazing-Activity-Run')==='1')return false;
 if(!/^https:\/\/api\.m\.jd\.com\/(?:api|client\.action)$/.test(String(req.url||'').split('?')[0]))return false;
 const p=jsParams(req);if(p.functionId!=='jxzy_active_task_queryTaskList'||p.appid!=='jx_h5_babel'||p.client!=='jxh5'||p.channel!=='jxh5')return false;
 const b=JSON.parse(p.body||'{}'),j=JSON.parse(res.body||'{}');
 const cfg=b.craftId==='6824629a7c46584759d39b78'?{page:'2iqSwv1JiDHxAkHAikfU6XAECFmo',key:'JXZY_CHECKIN_ACCOUNT_V1'}:b.craftId==='69ae8eb86a31c802e19f9f8f'?{page:'2H8G6a7JecjqHH3t1ZWSoJjPtziP',key:'JD_HOME_CHECKIN_ACCOUNT_V1'}:null;
 if(!cfg||b.source!=='jxzy'||Number(b.sceneval)!==2||Number(b.buid)!==325||!b.appCode||String(j.code)!=='0'||!Array.isArray(j.data?.taskInfoList))return false;
 const headers={};for(const k of ['Cookie','User-Agent','Referer','Origin']){const v=jsHeader(req.headers,k);if(v)headers[k]=v;}
 const pair=jsPair(headers.Cookie);if(!pair||!headers['User-Agent']||!new RegExp('^https://pro\\.m\\.jd\\.com/mall/active/'+cfg.page+'/index\\.html(?:\\?|$)').test(headers.Referer||''))return false;
 const bound=host.read('JD_SIGNIN_ACCOUNT_V1',null)||host.read('QL_BRIDGE_ACCOUNT_V1',null),key=cfg.key,old=host.read(key,null);
 if(bound?.pin&&bound.pin!==pair.pin||old?.pin&&old.pin!==pair.pin)throw Error('京喜账号不一致');
 const at=host.observedAt||Date.now();if(at<Number(old?.updatedAt||0))return false;
 // Store only a verified query; bootstrap missing generic signing material at run time.
 delete p.h5st;delete p.t;delete b.time;delete b.signStr;p.functionId='jxzy_active_querySign';p.body=JSON.stringify(b);
 host.write(key,{...old,pin:pair.pin,headers,query:{endpoint:'https://api.m.jd.com/api',params:p},capturedAt:at,updatedAt:at});return true;
}
// Current JD farm/platform contracts observed in 407/408; no account data.
function farmTools() {
  const FARM='fWWo3YmB983abNOJPR7veg',WHEEL='VssYBUKJOen7HZXpC8dRFA';
  const ACCOUNT='JD_FARM_TASKS_ACCOUNT_V1',PREFIX='JD_FARM_TASKS_V1.';
  const APPS={farm_home:'c57f6',apTaskListBatch:'2e349',apStartTaskTime:'acb1e',apDoLimitTimeTask:'ebecc',apsDoTask:'54ed7',apTaskDrawAward:'f0f3f',wheelsHome:'c06b7',wheelsLottery:'bd6c8',weGameHome:'101aa',weGameLottery:'730a6'};
  const ALLOWED=new Set([...Object.keys(APPS),'apTaskList','apTaskDetail']);
  const MUTATE=new Set(['apStartTaskTime','apDoLimitTimeTask','apsDoTask','apTaskDrawAward','wheelsLottery','weGameLottery']);
  const clone=o=>JSON.parse(JSON.stringify(o));
  const cookie=(s,k)=>{const rows=String(s||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(k+'='));return rows.length===1?rows[0].slice(k.length+1):'';};
  const header=(h,k)=>{const a=Object.keys(h||{}).filter(x=>x.toLowerCase()===k.toLowerCase());return a.map(x=>Array.isArray(h[x])?h[x].join('; '):h[x]).join(k.toLowerCase()==='cookie'?'; ':', ');};
  function form(s){const p={};for(const f of String(s||'').split('&')){if(!f)continue;const i=f.indexOf('='),dec=x=>decodeURIComponent(x.replace(/\+/g,' ')),k=dec(i<0?f:f.slice(0,i));if(Object.prototype.hasOwnProperty.call(p,k))throw Error('农场请求参数重复');p[k]=dec(i<0?'':f.slice(i+1));}return p;}
  const encode=p=>Object.keys(p).map(k=>encodeURIComponent(k)+'='+encodeURIComponent(p[k])).join('&');
  const refOK=(r,scope)=>scope==='farm'?/^https:\/\/pro\.m\.jd\.com\/mall\/active\/42HV4J3Q87B2xFQMJk81PCc1mEs3\/index\.html(?:\?|$)/.test(r):/^https:\/\/lotterydraw-new\.jd\.com\/(?:\?|$)/.test(r);
  const scopeOf=(fn,b)=>fn==='farm_home'?'farm':b.linkId===FARM?'farm':b.linkId===WHEEL?'wheel':null;
  const title=t=>String(t.taskShowTitle||t.taskTitle||t.taskType||'未命名任务').replace(/[\r\n]/g,' ').slice(0,90);
  const identity=t=>t.pipeExt&&t.pipeExt.assignmentId?'assignment:'+t.pipeExt.assignmentId:'id:'+t.id+':'+t.taskType;
  const number=(n,f=0)=>n===null||n===undefined||n===''?f:Number.isFinite(Number(n))?Number(n):f;
  function accepted(j){if(!j||String(j.code)!=='0'||j.success===false||j.data?.success===false||j.data?.bizCode!==undefined&&String(j.data.bizCode)!=='0')return false;return true;}
  function list(data){if(!Array.isArray(data))throw Error('农场任务列表结构变化');for(const t of data){if(!t||typeof t.taskType!=='string'||!Number.isFinite(Number(t.id))||!Number.isFinite(Number(t.taskLimitTimes))||!Number.isFinite(Number(t.taskDoTimes)))throw Error('农场任务状态不完整');if(Number(t.id)===-9999&&!t.pipeExt?.assignmentId)throw Error('农场任务缺少独立标识');}return data;}
  function merge(base,extra){const out=base.slice(),seen=new Map(out.map((t,i)=>[identity(t),i]));for(const t of extra){const k=identity(t);if(!seen.has(k)){seen.set(k,out.length);out.push(t);}}if(out.length>200)throw Error('农场任务数量异常');return out;}
  const ready=t=>number(t.canDrawAwardNum)>0;
  const finished=t=>t.taskFinished===true||number(t.taskLimitTimes)>0&&number(t.taskDoTimes)>=number(t.taskLimitTimes);
  const supported=t=>['BROWSE_CHANNEL','BROWSE_PRODUCT','BROWSE_RTB'].includes(t.taskType);
  function reason(t){if(t.taskType==='CUMULATIVE_TIMES')return '手动浇水，保留水滴';if(['ORDER_MARK','ORDER','PAY'].includes(t.taskType))return '需下单';if(/SHARE|INVITE/.test(t.taskType))return '需邀请';if(/WIDGET/.test(t.taskType))return '需添加组件';if(/FOLLOW|SUBSCRIBE/.test(t.taskType))return '需关注或订阅';return '需App操作';}
  const view=t=>({title:title(t),type:t.taskType,current:number(t.taskDoTimes),total:number(t.taskLimitTimes),claimable:number(t.canDrawAwardNum),state:ready(t)?'待领取':finished(t)?'已完成':supported(t)?'待执行':reason(t)});
  return {FARM,WHEEL,ACCOUNT,PREFIX,APPS,ALLOWED,MUTATE,clone,cookie,header,form,encode,refOK,scopeOf,title,identity,number,accepted,list,merge,ready,finished,supported,reason,view};
}
// Decode this SDK's reversed custom Base64 locally. Never log decoded values.
function farmDecodeEnvironment(encoded) {
  const map='rqponmlkjihgfedcbaZYXWVUTSRQPONMLKJIHGFEDCBA-_9876543210zyxwvuts';
  if(typeof encoded!=='string'||encoded.length<16||encoded.length>12000)throw new Error('原始签名环境长度异常');
  let bits=0,value=0,bytes=[];
  for(let i=encoded.length-1;i>=0;i--) {
    const n=map.indexOf(encoded[i]);
    if(n<0)throw new Error('原始签名环境编码不符');
    value=(value<<6)|n;bits+=6;
    if(bits>=8){bits-=8;bytes.push(value>>>bits&255);}
  }
  // encode() appends padding data. Extract only the complete JSON object.
  const first=bytes.indexOf(123),last=bytes.lastIndexOf(125);
  if(first<0||last<=first)throw new Error('原始签名环境不是 JSON');
  const json=decodeURIComponent(bytes.slice(first,last+1).map(b=>'%'+b.toString(16).padStart(2,'0')).join(''));
  const env=JSON.parse(json);
  if(!env||typeof env!=='object'||Array.isArray(env)||!env.extend||typeof env.extend!=='object'||Array.isArray(env.extend)||!env.pp||typeof env.pp!=='object'||Array.isArray(env.pp)||typeof env.fp!=='string')throw new Error('签名环境结构不完整，请保留当前凭据以便排查');
  if(!['h5_file_v5.3.5','h5_file_v5.3.6'].includes(env.v)){
    // Version identifiers are safe to report; never log decoded device/account data.
    const version=typeof env.v==='string'&&/^h5_file_v[0-9.]{1,24}$/.test(env.v)?env.v:'缺失或无法识别';
    throw new Error('签名环境版本不兼容：'+version+'；当前脚本支持h5_file_v5.3.5、h5_file_v5.3.6');
  }
  return env;
}
// Capture only: response bytes pass through unchanged; no network or task actions.
function farmCapture(host,request,response,decodeEnvironment) {
  const T=farmTools();
  if(request?.method!=='POST'||Number(response?.status)!==200||T.header(request.headers,'X-Lazing-Farm-Run')==='1')return null;
  const m=String(request.url||'').match(/^(https:\/\/api\.m\.jd\.com\/(?:api|client\.action))(?:\?([^#]*))?$/);if(!m)return null;
  const q=T.form(m[2]),p=T.form(request.body);for(const k of Object.keys(p)){if(k in q&&p[k]!==q[k])throw Error('农场请求参数冲突');q[k]=p[k];}
  const fn=q.functionId;if(!T.ALLOWED.has(fn)||fn==='weGameHome'||fn==='weGameLottery')return null;
  const b=JSON.parse(q.body||'{}'),scope=T.scopeOf(fn,b);if(!scope)return null;
  if(scope==='wheel'&&['farm_home','apTaskListBatch'].includes(fn)||scope==='farm'&&fn.startsWith('wheels'))return null;
  const j=JSON.parse(response.body||'{}');if(!T.accepted(j))return null;
  if(fn==='apTaskList')T.list(j.data);
  if(fn==='farm_home'&&(!j.data?.result||!('treeFullStage' in j.data.result)))return null;
  if(fn==='wheelsHome'&&!Number.isInteger(j.data?.lotteryChances))return null;
  if(q.appid!==(fn==='farm_home'?'signed_wh5':fn==='apStartTaskTime'?'activity_platform_se':'activities_platform'))return null;
  const headers={};for(const k of ['Cookie','User-Agent','Referer','Origin','request-from','x-referer-page']){const v=T.header(request.headers,k);if(v)headers[k]=v;}
  const pin=T.cookie(headers.Cookie,'pt_pin');if(!pin||!T.cookie(headers.Cookie,'pt_key')||!headers['User-Agent']||!T.refOK(headers.Referer,scope))return null;
  const old=host.read(T.ACCOUNT,null),bound=host.read('QL_BRIDGE_ACCOUNT_V1',null)||host.read('QL_BRIDGE_CREDENTIAL_V1',null);
  if(old&&old.pin!==pin||bound?.pin&&bound.pin!==pin)throw Error('农场账号与已有凭据不同，已保留原记录');
  const at=host.observedAt||host.now(),store=old||{pin,scopes:{}};store.scopes=store.scopes||{};
  const group=store.scopes[scope]||{templates:{}};group.templates=group.templates||{};
  const wasReady=!!(group.signing&&group.templates.apTaskList);
  if(at<Number(group.templates[fn]?.at||0))return null;
  let signing=null;
  if(T.APPS[fn]){
    const parts=String(q.h5st||'').split(';');if(parts.length!==10||parts[2]!==T.APPS[fn]||parts[5]!=='5.3'||!q['x-api-eid-token'])return null;
    const env=decodeEnvironment(parts[7]);if(![pin,decodeURIComponent(pin)].includes(env.pp.p1))throw Error('农场签名账号不匹配');
    signing={environment:parts[7],encoding:parts[9],at};
  }
  const clean=T.clone(q);delete clean.h5st;delete clean.t;delete clean.body;
  const body=T.clone(b);
  // Keep only query body templates. Actions always use current server task data.
  const query=['farm_home','apTaskList','apTaskListBatch','wheelsHome'].includes(fn);
  if(fn==='wheelsHome'){for(const k of Object.keys(body))if(k!=='linkId')delete body[k];}
  group.templates[fn]={endpoint:m[1],params:clean,headers,body:query?body:{},signing,at};
  if(signing&&at>=Number(group.signing?.at||0))group.signing=signing;
  store.scopes[scope]=group;store.updatedAt=host.now();host.write(T.ACCOUNT,store);
  const complete=!!(group.signing&&group.templates.apTaskList);
  return {scope,complete,firstReady:!wasReady&&complete};
}
// One dispatcher owns capture; all imported parsers receive a private request copy.
// Independent JR coinQuest client. Protocol observed in HAR453 and public jumpmission-v2.
// JD Index: one passive parser shared by sign-in, activity and splash entry points.
const JDI_PAGE='3XzyjnTW4gbEk1BMxafkjP9QEKRw',JDI_CRAFT='6a8270f9a65ae0dacfa38042',JDI_KEY='JD_INDEX_CHECKIN_ACCOUNT_V1';
function jsIndexCapture(host,request,response,decode){
 if(request?.method!=='POST'||Number(response?.status)!==200||['X-Lazing-Signin-Run','X-Lazing-Farm-Run','X-Lazing-Activity-Run'].some(k=>jsHeader(request.headers,k)==='1'))return null;
 if(!/^https:\/\/api\.m\.jd\.com\/(?:api|client\.action)(?:\?|$)/.test(request.url||''))return null;
 const p=jsParams(request),f=p.functionId,b=JSON.parse(p.body||'{}');
 const signed={jxzy_active_queryActive:'832f1',jxzy_active_drawSign:'c50cc',jxzy_active_task_completeTask:'cec1e',jxzy_active_task_rewardTask:'573fe'};
 if(!['jxzy_active_querySign','jxzy_active_task_queryTaskList',...Object.keys(signed)].includes(f)||(f==='jxzy_active_queryActive'?b.pageId!==JDI_PAGE:b.craftId!==JDI_CRAFT))return null;
 if(p.appid!=='jx_h5_babel'||p.channel!=='jxh5'||p.client!=='jxh5'||Number(b.sceneval)!==2||Number(b.buid)!==325||b.appCode!=='ms1888ebbf')return null;
 const ref=jsHeader(request.headers,'Referer'),page='https://pro.m.jd.com/mall/active/'+JDI_PAGE+'/index.html';
 if(typeof ref!=='string'||ref!==page&&!ref.startsWith(page+'?'))return null;
 if(typeof b.signStr!=='string'||b.signStr!==jsIndexBodySign(b))return null;
 const j=JSON.parse(response.body||'{}');if(String(j.code)!=='0'||!j.data||typeof j.data!=='object'||Array.isArray(j.data))return null;
 if(f==='jxzy_active_querySign'&&(![1,2].includes(Number(j.data.status))||typeof j.data.itemId!=='string'||!Number.isInteger(j.data.alreadySignDays)))return null;
 if(f==='jxzy_active_task_queryTaskList'&&(!Array.isArray(j.data.taskInfoList)||j.data.taskInfoList.length>50))return null;
 if(f==='jxzy_active_drawSign'&&!Array.isArray(j.data.signList)||f==='jxzy_active_task_rewardTask'&&!Array.isArray(j.data.prizeInfos))return null;
 const direct=jsPair(jsHeader(request.headers,'Cookie')),canonical=jsLogin(host.read).login,pair=direct||canonical;
 const bound=host.read(JS_KEYS.bound,null)?.pin,old=host.read(JDI_KEY,null);
 if(!pair||bound&&bound!==pair.pin||canonical&&canonical.pin!==pair.pin||old?.pin&&old.pin!==pair.pin)return null;
 const at=host.observedAt||Date.now();if(at<Number(old?.updatedAt||0))return null;
 const headers={};for(const k of ['User-Agent','Referer','Origin','x-rp-client','x-referer-page','request-from']){const v=jsHeader(request.headers,k);if(v)headers[k]=v;}
 if(!headers['User-Agent'])return null;
 const pageCookie=String(jsHeader(request.headers,'Cookie')||'');
 headers.Cookie=(canonical||pair).cookie+pageCookie.split(';').map(x=>x.trim()).filter(x=>x&&!/^pt_(?:pin|key)=/.test(x)).join(';')+';';
 const profile=old?jsClone(old):{pin:pair.pin};
 if(signed[f]){
  const parts=String(p.h5st||'').split(';');
  if(parts.length!==10||parts[2]!==signed[f]||parts[5]!=='5.3'||!p['x-api-eid-token'])return null;
  const env=decode(parts[7]);if(![pair.pin,decodeURIComponent(pair.pin)].includes(env?.pp?.p1))return null;
  profile.signing={environment:parts[7],encoding:parts[9],capturedAt:at,source:f,eidToken:p['x-api-eid-token']};
 }
 // A visited unsigned index query may reuse already verified same-account device
 // material. Missing material is left missing; it is never generated from Cookie.
 if(!profile.signing){
  try{
   const shared=actSharedMaterial(host.read,decode),home=host.read('JD_HOME_CHECKIN_ACCOUNT_V1',null);
   const candidates=[home?.pin===pair.pin?home.signing:null,{...shared.signing,eidToken:shared.signing?.eidToken||shared.params?.['x-api-eid-token']}];
   for(const s of candidates)if(s?.environment&&s.eidToken){
    const env=decode(s.environment);if(![pair.pin,decodeURIComponent(pair.pin)].includes(env?.pp?.p1))continue;
    profile.signing={...s,source:'shared-jd-device',capturedAt:at};break;
   }
  }catch(_){}
 }
 const params={};for(const k of ['appid','client','clientVersion','channel','cthr','loginType','uuid','xAPIRegion','xAPIClientLanguage','xAPIClientMode','xAPITz','xAPICurrency'])if(p[k]!==undefined)params[k]=p[k];
 const base={source:'jxzy',craftId:JDI_CRAFT,sceneval:2,buid:325,appCode:'ms1888ebbf'};
 if(!signed[f]&&typeof b.tttId==='string')base.tttId=b.tttId;
 params.functionId='jxzy_active_querySign';params.body=JSON.stringify(base);
 if(!signed[f]||!profile.query)profile.query={endpoint:'https://api.m.jd.com/api',params,capturedAt:at};
 profile.headers=headers;profile.updatedAt=at;profile.capturedAt=at;
 host.write(JDI_KEY,profile);if(!bound)host.write(JS_KEYS.bound,{pin:pair.pin});
 return {updated:[JDI_KEY],first:!old};
}
function jsIndexBodySign(body){
function Ae(e,t){var n=(65535&e)+(65535&t);return(e>>16)+(t>>16)+(n>>16)<<16|65535&n}function He(e,t,n,r,o,i){return Ae((a=Ae(Ae(t,e),Ae(r,i)))<<(c=o)|a>>>32-c,n);var a,c}function Ne(e,t,n,r,o,i,a){return He(t&n|~t&r,e,t,o,i,a)}function Le(e,t,n,r,o,i,a){return He(t&r|n&~r,e,t,o,i,a)}function Je(e,t,n,r,o,i,a){return He(t^n^r,e,t,o,i,a)}function Be(e,t,n,r,o,i,a){return He(n^(t|~r),e,t,o,i,a)}function Me(e,t){var n,r,o,i,a;e[t>>5]|=128<<t%32,e[14+(t+64>>>9<<4)]=t;var c=1732584193,u=-271733879,s=-1732584194,l=271733878;for(n=0;n<e.length;n+=16)r=c,o=u,i=s,a=l,c=Ne(c,u,s,l,e[n],7,-680876936),l=Ne(l,c,u,s,e[n+1],12,-389564586),s=Ne(s,l,c,u,e[n+2],17,606105819),u=Ne(u,s,l,c,e[n+3],22,-1044525330),c=Ne(c,u,s,l,e[n+4],7,-176418897),l=Ne(l,c,u,s,e[n+5],12,1200080426),s=Ne(s,l,c,u,e[n+6],17,-1473231341),u=Ne(u,s,l,c,e[n+7],22,-45705983),c=Ne(c,u,s,l,e[n+8],7,1770035416),l=Ne(l,c,u,s,e[n+9],12,-1958414417),s=Ne(s,l,c,u,e[n+10],17,-42063),u=Ne(u,s,l,c,e[n+11],22,-1990404162),c=Ne(c,u,s,l,e[n+12],7,1804603682),l=Ne(l,c,u,s,e[n+13],12,-40341101),s=Ne(s,l,c,u,e[n+14],17,-1502002290),c=Le(c,u=Ne(u,s,l,c,e[n+15],22,1236535329),s,l,e[n+1],5,-165796510),l=Le(l,c,u,s,e[n+6],9,-1069501632),s=Le(s,l,c,u,e[n+11],14,643717713),u=Le(u,s,l,c,e[n],20,-373897302),c=Le(c,u,s,l,e[n+5],5,-701558691),l=Le(l,c,u,s,e[n+10],9,38016083),s=Le(s,l,c,u,e[n+15],14,-660478335),u=Le(u,s,l,c,e[n+4],20,-405537848),c=Le(c,u,s,l,e[n+9],5,568446438),l=Le(l,c,u,s,e[n+14],9,-1019803690),s=Le(s,l,c,u,e[n+3],14,-187363961),u=Le(u,s,l,c,e[n+8],20,1163531501),c=Le(c,u,s,l,e[n+13],5,-1444681467),l=Le(l,c,u,s,e[n+2],9,-51403784),s=Le(s,l,c,u,e[n+7],14,1735328473),c=Je(c,u=Le(u,s,l,c,e[n+12],20,-1926607734),s,l,e[n+5],4,-378558),l=Je(l,c,u,s,e[n+8],11,-2022574463),s=Je(s,l,c,u,e[n+11],16,1839030562),u=Je(u,s,l,c,e[n+14],23,-35309556),c=Je(c,u,s,l,e[n+1],4,-1530992060),l=Je(l,c,u,s,e[n+4],11,1272893353),s=Je(s,l,c,u,e[n+7],16,-155497632),u=Je(u,s,l,c,e[n+10],23,-1094730640),c=Je(c,u,s,l,e[n+13],4,681279174),l=Je(l,c,u,s,e[n],11,-358537222),s=Je(s,l,c,u,e[n+3],16,-722521979),u=Je(u,s,l,c,e[n+6],23,76029189),c=Je(c,u,s,l,e[n+9],4,-640364487),l=Je(l,c,u,s,e[n+12],11,-421815835),s=Je(s,l,c,u,e[n+15],16,530742520),c=Be(c,u=Je(u,s,l,c,e[n+2],23,-995338651),s,l,e[n],6,-198630844),l=Be(l,c,u,s,e[n+7],10,1126891415),s=Be(s,l,c,u,e[n+14],15,-1416354905),u=Be(u,s,l,c,e[n+5],21,-57434055),c=Be(c,u,s,l,e[n+12],6,1700485571),l=Be(l,c,u,s,e[n+3],10,-1894986606),s=Be(s,l,c,u,e[n+10],15,-1051523),u=Be(u,s,l,c,e[n+1],21,-2054922799),c=Be(c,u,s,l,e[n+8],6,1873313359),l=Be(l,c,u,s,e[n+15],10,-30611744),s=Be(s,l,c,u,e[n+6],15,-1560198380),u=Be(u,s,l,c,e[n+13],21,1309151649),c=Be(c,u,s,l,e[n+4],6,-145523070),l=Be(l,c,u,s,e[n+11],10,-1120210379),s=Be(s,l,c,u,e[n+2],15,718787259),u=Be(u,s,l,c,e[n+9],21,-343485551),c=Ae(c,r),u=Ae(u,o),s=Ae(s,i),l=Ae(l,a);return[c,u,s,l]}function qe(e){var t,n="",r=32*e.length;for(t=0;t<r;t+=8)n+=String.fromCharCode(e[t>>5]>>>t%32&255);return n}function Ue(e){var t,n=[];for(n[(e.length>>2)-1]=void 0,t=0;t<n.length;t+=1)n[t]=0;var r=8*e.length;for(t=0;t<r;t+=8)n[t>>5]|=(255&e.charCodeAt(t/8))<<t%32;return n}function Fe(e){return qe(Me(Ue(e),8*e.length))}function Ge(e){var t,n,r="";for(n=0;n<e.length;n+=1)t=e.charCodeAt(n),r+="0123456789abcdef".charAt(t>>>4&15)+"0123456789abcdef".charAt(15&t);return r}function Ve(e){return unescape(encodeURIComponent(e))}function ze(e){return Fe(Ve(e))}function Ke(e,t){return function(e,t){var n,r,o=Ue(e),i=[],a=[];for(i[15]=a[15]=void 0,o.length>16&&(o=Me(o,8*e.length)),n=0;n<16;n+=1)i[n]=909522486^o[n],a[n]=1549556828^o[n];return r=Me(i.concat(Ue(t)),512+8*t.length),qe(Me(a.concat(r),640))}(Ve(e),Ve(t))}var $e=function(e,t,n,r){return r?Fe(e):t?n?Ke(t,e):Ge(Ke(t,e)):n?ze(e):Ge(ze(e))};function Xe(e){var t=function(e){var t="";for(var n in e){var r=e[n];r instanceof Object&&(r=JSON.stringify(r)),null!=r&&null!=r&&("number"==typeof r||"boolean"==typeof r||""!=r)&&(t+="&"+r)}return t=t.substring(1,t.length)}(function(e){var t=[],n=0;for(var r in e)t[n]=r,n++;var o=t.sort(),i={};for(var a in o)i[o[a]]=e[o[a]];return i}(e=JSON.parse(e)));return function(e){var t=arguments.length>1&&void 0!==arguments[1]?arguments[1]:{},n=t.key,r=void 0===n?null:n,o=t.raw,i=void 0!==o&&o;return $e(e,r,i)}(t=t.toString(),{key:"xtl_sqg_mall-^&*-damai_(789)_@#$"})}
const clean=Object.assign({},body);delete clean.signStr;return Xe(JSON.stringify(clean));
}

function jbMd5(text){

function Ae(e,t){var n=(65535&e)+(65535&t);return(e>>16)+(t>>16)+(n>>16)<<16|65535&n}function He(e,t,n,r,o,i){return Ae((a=Ae(Ae(t,e),Ae(r,i)))<<(c=o)|a>>>32-c,n);var a,c}function Ne(e,t,n,r,o,i,a){return He(t&n|~t&r,e,t,o,i,a)}function Le(e,t,n,r,o,i,a){return He(t&r|n&~r,e,t,o,i,a)}function Je(e,t,n,r,o,i,a){return He(t^n^r,e,t,o,i,a)}function Be(e,t,n,r,o,i,a){return He(n^(t|~r),e,t,o,i,a)}function Me(e,t){var n,r,o,i,a;e[t>>5]|=128<<t%32,e[14+(t+64>>>9<<4)]=t;var c=1732584193,u=-271733879,s=-1732584194,l=271733878;for(n=0;n<e.length;n+=16)r=c,o=u,i=s,a=l,c=Ne(c,u,s,l,e[n],7,-680876936),l=Ne(l,c,u,s,e[n+1],12,-389564586),s=Ne(s,l,c,u,e[n+2],17,606105819),u=Ne(u,s,l,c,e[n+3],22,-1044525330),c=Ne(c,u,s,l,e[n+4],7,-176418897),l=Ne(l,c,u,s,e[n+5],12,1200080426),s=Ne(s,l,c,u,e[n+6],17,-1473231341),u=Ne(u,s,l,c,e[n+7],22,-45705983),c=Ne(c,u,s,l,e[n+8],7,1770035416),l=Ne(l,c,u,s,e[n+9],12,-1958414417),s=Ne(s,l,c,u,e[n+10],17,-42063),u=Ne(u,s,l,c,e[n+11],22,-1990404162),c=Ne(c,u,s,l,e[n+12],7,1804603682),l=Ne(l,c,u,s,e[n+13],12,-40341101),s=Ne(s,l,c,u,e[n+14],17,-1502002290),c=Le(c,u=Ne(u,s,l,c,e[n+15],22,1236535329),s,l,e[n+1],5,-165796510),l=Le(l,c,u,s,e[n+6],9,-1069501632),s=Le(s,l,c,u,e[n+11],14,643717713),u=Le(u,s,l,c,e[n],20,-373897302),c=Le(c,u,s,l,e[n+5],5,-701558691),l=Le(l,c,u,s,e[n+10],9,38016083),s=Le(s,l,c,u,e[n+15],14,-660478335),u=Le(u,s,l,c,e[n+4],20,-405537848),c=Le(c,u,s,l,e[n+9],5,568446438),l=Le(l,c,u,s,e[n+14],9,-1019803690),s=Le(s,l,c,u,e[n+3],14,-187363961),u=Le(u,s,l,c,e[n+8],20,1163531501),c=Le(c,u,s,l,e[n+13],5,-1444681467),l=Le(l,c,u,s,e[n+2],9,-51403784),s=Le(s,l,c,u,e[n+7],14,1735328473),c=Je(c,u=Le(u,s,l,c,e[n+12],20,-1926607734),s,l,e[n+5],4,-378558),l=Je(l,c,u,s,e[n+8],11,-2022574463),s=Je(s,l,c,u,e[n+11],16,1839030562),u=Je(u,s,l,c,e[n+14],23,-35309556),c=Je(c,u,s,l,e[n+1],4,-1530992060),l=Je(l,c,u,s,e[n+4],11,1272893353),s=Je(s,l,c,u,e[n+7],16,-155497632),u=Je(u,s,l,c,e[n+10],23,-1094730640),c=Je(c,u,s,l,e[n+13],4,681279174),l=Je(l,c,u,s,e[n],11,-358537222),s=Je(s,l,c,u,e[n+3],16,-722521979),u=Je(u,s,l,c,e[n+6],23,76029189),c=Je(c,u,s,l,e[n+9],4,-640364487),l=Je(l,c,u,s,e[n+12],11,-421815835),s=Je(s,l,c,u,e[n+15],16,530742520),c=Be(c,u=Je(u,s,l,c,e[n+2],23,-995338651),s,l,e[n],6,-198630844),l=Be(l,c,u,s,e[n+7],10,1126891415),s=Be(s,l,c,u,e[n+14],15,-1416354905),u=Be(u,s,l,c,e[n+5],21,-57434055),c=Be(c,u,s,l,e[n+12],6,1700485571),l=Be(l,c,u,s,e[n+3],10,-1894986606),s=Be(s,l,c,u,e[n+10],15,-1051523),u=Be(u,s,l,c,e[n+1],21,-2054922799),c=Be(c,u,s,l,e[n+8],6,1873313359),l=Be(l,c,u,s,e[n+15],10,-30611744),s=Be(s,l,c,u,e[n+6],15,-1560198380),u=Be(u,s,l,c,e[n+13],21,1309151649),c=Be(c,u,s,l,e[n+4],6,-145523070),l=Be(l,c,u,s,e[n+11],10,-1120210379),s=Be(s,l,c,u,e[n+2],15,718787259),u=Be(u,s,l,c,e[n+9],21,-343485551),c=Ae(c,r),u=Ae(u,o),s=Ae(s,i),l=Ae(l,a);return[c,u,s,l]}function qe(e){var t,n="",r=32*e.length;for(t=0;t<r;t+=8)n+=String.fromCharCode(e[t>>5]>>>t%32&255);return n}function Ue(e){var t,n=[];for(n[(e.length>>2)-1]=void 0,t=0;t<n.length;t+=1)n[t]=0;var r=8*e.length;for(t=0;t<r;t+=8)n[t>>5]|=(255&e.charCodeAt(t/8))<<t%32;return n}function Fe(e){return qe(Me(Ue(e),8*e.length))}function Ge(e){var t,n,r="";for(n=0;n<e.length;n+=1)t=e.charCodeAt(n),r+="0123456789abcdef".charAt(t>>>4&15)+"0123456789abcdef".charAt(15&t);return r}function Ve(e){return unescape(encodeURIComponent(e))}function ze(e){return Fe(Ve(e))}function Ke(e,t){return function(e,t){var n,r,o=Ue(e),i=[],a=[];for(i[15]=a[15]=void 0,o.length>16&&(o=Me(o,8*e.length)),n=0;n<16;n+=1)i[n]=909522486^o[n],a[n]=1549556828^o[n];return r=Me(i.concat(Ue(t)),512+8*t.length),qe(Me(a.concat(r),640))}(Ve(e),Ve(t))}var $e=function(e,t,n,r){return r?Fe(e):t?n?Ke(t,e):Ge(Ke(t,e)):n?ze(e):Ge(ze(e))};return $e(String(text));
}
function jbBodySign(body){
function Ae(e,t){var n=(65535&e)+(65535&t);return(e>>16)+(t>>16)+(n>>16)<<16|65535&n}function He(e,t,n,r,o,i){return Ae((a=Ae(Ae(t,e),Ae(r,i)))<<(c=o)|a>>>32-c,n);var a,c}function Ne(e,t,n,r,o,i,a){return He(t&n|~t&r,e,t,o,i,a)}function Le(e,t,n,r,o,i,a){return He(t&r|n&~r,e,t,o,i,a)}function Je(e,t,n,r,o,i,a){return He(t^n^r,e,t,o,i,a)}function Be(e,t,n,r,o,i,a){return He(n^(t|~r),e,t,o,i,a)}function Me(e,t){var n,r,o,i,a;e[t>>5]|=128<<t%32,e[14+(t+64>>>9<<4)]=t;var c=1732584193,u=-271733879,s=-1732584194,l=271733878;for(n=0;n<e.length;n+=16)r=c,o=u,i=s,a=l,c=Ne(c,u,s,l,e[n],7,-680876936),l=Ne(l,c,u,s,e[n+1],12,-389564586),s=Ne(s,l,c,u,e[n+2],17,606105819),u=Ne(u,s,l,c,e[n+3],22,-1044525330),c=Ne(c,u,s,l,e[n+4],7,-176418897),l=Ne(l,c,u,s,e[n+5],12,1200080426),s=Ne(s,l,c,u,e[n+6],17,-1473231341),u=Ne(u,s,l,c,e[n+7],22,-45705983),c=Ne(c,u,s,l,e[n+8],7,1770035416),l=Ne(l,c,u,s,e[n+9],12,-1958414417),s=Ne(s,l,c,u,e[n+10],17,-42063),u=Ne(u,s,l,c,e[n+11],22,-1990404162),c=Ne(c,u,s,l,e[n+12],7,1804603682),l=Ne(l,c,u,s,e[n+13],12,-40341101),s=Ne(s,l,c,u,e[n+14],17,-1502002290),c=Le(c,u=Ne(u,s,l,c,e[n+15],22,1236535329),s,l,e[n+1],5,-165796510),l=Le(l,c,u,s,e[n+6],9,-1069501632),s=Le(s,l,c,u,e[n+11],14,643717713),u=Le(u,s,l,c,e[n],20,-373897302),c=Le(c,u,s,l,e[n+5],5,-701558691),l=Le(l,c,u,s,e[n+10],9,38016083),s=Le(s,l,c,u,e[n+15],14,-660478335),u=Le(u,s,l,c,e[n+4],20,-405537848),c=Le(c,u,s,l,e[n+9],5,568446438),l=Le(l,c,u,s,e[n+14],9,-1019803690),s=Le(s,l,c,u,e[n+3],14,-187363961),u=Le(u,s,l,c,e[n+8],20,1163531501),c=Le(c,u,s,l,e[n+13],5,-1444681467),l=Le(l,c,u,s,e[n+2],9,-51403784),s=Le(s,l,c,u,e[n+7],14,1735328473),c=Je(c,u=Le(u,s,l,c,e[n+12],20,-1926607734),s,l,e[n+5],4,-378558),l=Je(l,c,u,s,e[n+8],11,-2022574463),s=Je(s,l,c,u,e[n+11],16,1839030562),u=Je(u,s,l,c,e[n+14],23,-35309556),c=Je(c,u,s,l,e[n+1],4,-1530992060),l=Je(l,c,u,s,e[n+4],11,1272893353),s=Je(s,l,c,u,e[n+7],16,-155497632),u=Je(u,s,l,c,e[n+10],23,-1094730640),c=Je(c,u,s,l,e[n+13],4,681279174),l=Je(l,c,u,s,e[n],11,-358537222),s=Je(s,l,c,u,e[n+3],16,-722521979),u=Je(u,s,l,c,e[n+6],23,76029189),c=Je(c,u,s,l,e[n+9],4,-640364487),l=Je(l,c,u,s,e[n+12],11,-421815835),s=Je(s,l,c,u,e[n+15],16,530742520),c=Be(c,u=Je(u,s,l,c,e[n+2],23,-995338651),s,l,e[n],6,-198630844),l=Be(l,c,u,s,e[n+7],10,1126891415),s=Be(s,l,c,u,e[n+14],15,-1416354905),u=Be(u,s,l,c,e[n+5],21,-57434055),c=Be(c,u,s,l,e[n+12],6,1700485571),l=Be(l,c,u,s,e[n+3],10,-1894986606),s=Be(s,l,c,u,e[n+10],15,-1051523),u=Be(u,s,l,c,e[n+1],21,-2054922799),c=Be(c,u,s,l,e[n+8],6,1873313359),l=Be(l,c,u,s,e[n+15],10,-30611744),s=Be(s,l,c,u,e[n+6],15,-1560198380),u=Be(u,s,l,c,e[n+13],21,1309151649),c=Be(c,u,s,l,e[n+4],6,-145523070),l=Be(l,c,u,s,e[n+11],10,-1120210379),s=Be(s,l,c,u,e[n+2],15,718787259),u=Be(u,s,l,c,e[n+9],21,-343485551),c=Ae(c,r),u=Ae(u,o),s=Ae(s,i),l=Ae(l,a);return[c,u,s,l]}function qe(e){var t,n="",r=32*e.length;for(t=0;t<r;t+=8)n+=String.fromCharCode(e[t>>5]>>>t%32&255);return n}function Ue(e){var t,n=[];for(n[(e.length>>2)-1]=void 0,t=0;t<n.length;t+=1)n[t]=0;var r=8*e.length;for(t=0;t<r;t+=8)n[t>>5]|=(255&e.charCodeAt(t/8))<<t%32;return n}function Fe(e){return qe(Me(Ue(e),8*e.length))}function Ge(e){var t,n,r="";for(n=0;n<e.length;n+=1)t=e.charCodeAt(n),r+="0123456789abcdef".charAt(t>>>4&15)+"0123456789abcdef".charAt(15&t);return r}function Ve(e){return unescape(encodeURIComponent(e))}function ze(e){return Fe(Ve(e))}function Ke(e,t){return function(e,t){var n,r,o=Ue(e),i=[],a=[];for(i[15]=a[15]=void 0,o.length>16&&(o=Me(o,8*e.length)),n=0;n<16;n+=1)i[n]=909522486^o[n],a[n]=1549556828^o[n];return r=Me(i.concat(Ue(t)),512+8*t.length),qe(Me(a.concat(r),640))}(Ve(e),Ve(t))}var $e=function(e,t,n,r){return r?Fe(e):t?n?Ke(t,e):Ge(Ke(t,e)):n?ze(e):Ge(ze(e))};function Xe(e){var t=function(e){var t="";for(var n in e){var r=e[n];r instanceof Object&&(r=JSON.stringify(r)),null!=r&&null!=r&&("number"==typeof r||"boolean"==typeof r||""!=r)&&(t+="&"+r)}return t=t.substring(1,t.length)}(function(e){var t=[],n=0;for(var r in e)t[n]=r,n++;var o=t.sort(),i={};for(var a in o)i[o[a]]=e[o[a]];return i}(e=JSON.parse(e)));return function(e){var t=arguments.length>1&&void 0!==arguments[1]?arguments[1]:{},n=t.key,r=void 0===n?null:n,o=t.raw,i=void 0!==o&&o;return $e(e,r,i)}(t=t.toString(),{key:"xtl_sqg_mall-^&*-damai_(789)_@#$"})}
const clean=Object.assign({},body);delete clean.signStr;return Xe(JSON.stringify(clean));
}
// Independent daily sign-ins observed in HAR480/484/485/487. No browsing or assistance.
const JB_CONFIG={
 fashion:{key:'JD_TEST_FASHION_SIGNIN_V1',label:'服饰美妆',page:'https://pro.m.jd.com/mall/active/jgwurvXVswT7VFuX4S5DG2aaK1T/index.html',appid:'jx_h5_babel',query:'jxzy_active_querySign',claim:'jxzy_active_drawSign',apps:{jxzy_active_drawSign:'c50cc'},craft:'69266d9f129fbf6b80a8b1cd',requireObservedClaim:true},
 trialDaily:{key:'JD_TEST_TRIAL_DAILY_V1',label:'试用领取',page:'https://pro.m.jd.com/mall/active/G7sQ92vWSBsTHzk4e953qUGWQJ4/index.html',appid:'newtry',endpoint:'',query:'qryH5BabelFloors',claim:'common_do_task',apps:{qryH5BabelFloors:'35fa0',common_do_task:'35fa0'},assignment:'2WZdKGbreg4ANJf1SE5mECpxAV8S',activity:'G7sQ92vWSBsTHzk4e953qUGWQJ4',floor:'122572153',pageId:'5366891',channel:'ttt63',requireObservedClaim:true},
 babyHall:{key:'JD_TEST_BABY_HALL_V1',label:'母婴馆',page:'https://pro.m.jd.com/mall/active/3BbAVGQPDd6vTyHYjmAutXrKAos6/index.html',appid:'signed_wh5_ihub',endpoint:'',query:'bean_deliverySign_home',claim:'bean_deliverySign_sign',apps:{bean_deliverySign_home:'c1e85',bean_deliverySign_sign:'987dd'},activity:'4824',requireObservedClaim:true},
 snacksHall:{key:'JD_TEST_SNACKS_HALL_V1',label:'零食广场',page:'https://pro.m.jd.com/mall/active/4P6FHPYc6G8MYwTcfvVUh2TFVKMb/index.html',appid:'jx_h5_babel',query:'jxzy_active_querySign',claim:'jxzy_active_drawSign',apps:{jxzy_active_drawSign:'c50cc'},craft:'6a79bc3514ac70db76cf86dc',requireObservedClaim:true},
 homeEssentials:{key:'JD_TEST_HOME_ESSENTIALS_V1',label:'家庭常备',page:'https://pro.m.jd.com/mall/active/sSFiqWRdzGTU9ByynawT1k5mix4/index.html',appid:'laputa',endpoint:'client.action',query:'mb2capp_ma_queryActivityPageInfo',claim:'mb2capp_ma_doDailyAttendance',apps:{},requireObservedClaim:true},
 phoneHall:{key:'JD_TEST_PHONE_HALL_V1',label:'手机馆',page:'https://pro.m.jd.com/mall/active/Y9FVe619hMoajzqpxky1CQQJAkk/index.html',appid:'jx_h5_babel',query:'jxzy_active_querySign',claim:'jxzy_active_drawSign',apps:{jxzy_active_drawSign:'c50cc'},craft:'6a62024d81c312970b2026ca',requireObservedClaim:true},
 medicalDeviceHall:{key:'JD_TEST_MEDICAL_DEVICE_HALL_V1',label:'医疗器械馆',page:'https://pro.m.jd.com/mall/active/gTZQx9VStunoXz1WTiBKhWGQeZ6/index.html',appid:'jx_h5_babel',query:'jxzy_active_querySign',claim:'jxzy_active_drawSign',apps:{jxzy_active_drawSign:'c50cc'},craft:'6a69cb5eadb0b3433740b0eb',requireObservedClaim:true},
 novelty:{key:'JD_TEST_NOVELTY_V1',label:'新奇集市（拆盲盒）',page:'https://pro.m.jd.com/mall/active/4Va8jNzzHPqgTUhxwiTn9PHyVZCB/index.html',appid:'Bigsale',endpoint:'',query:'common_task_list',claim:'common_do_task',apps:{common_task_list:'7f3ea',common_do_task:'7f3ea'},requireObservedClaim:true},
 jingzao:{key:'JD_TEST_JINGZAO_V1',label:'京东京造',page:'https://pro.m.jd.com/mall/active/WFJKWrVftPmGdDENfVqJU8BCB5c/index.html',appid:'jx_h5_babel',query:'jxzy_active_querySign',claim:'jxzy_active_drawSign',apps:{jxzy_active_drawSign:'c50cc'},craft:'69b020d1ff1c5603295caf86',requireObservedClaim:true},
 outlet:{key:'JD_TEST_OUTLET_V1',label:'大牌奥莱',page:'https://pro.m.jd.com/mall/active/gFkdsmZNGWwvzFTRT76janC1ThJ/index.html',appid:'signed_wh5_ihub',endpoint:'',query:'bean_deliverySign_home',claim:'bean_deliverySign_sign',apps:{bean_deliverySign_home:'c1e85',bean_deliverySign_sign:'987dd'},requireObservedClaim:true},
 housekeeping:{key:'JD_HOUSEKEEPING_DAILY_ACCOUNT_V1',label:'家政签到',page:'https://pro.m.jd.com/mall/active/38E8Wr8zHfU4JZTMTfZ2At5pVKZt/index.html',appid:'JDHOME_TARO',endpoint:'',query:'checkInTaskList',claim:'checkInTaskDo',apps:{checkInTaskList:'35fa0',checkInTaskDo:'35fa0'}},
 healthKit:{key:'JD_HEALTH_KIT_SIGNIN_ACCOUNT_V1',label:'互医签到',page:'https://laputa.jd.com/',appid:'jdh-middle',claimAppid:'laputa',query:'jdh_bm_getKitTask',claim:'jdh_msoa_doTaskGw',apps:{jdh_bm_getKitTask:'f0e57',jdh_msoa_doTaskGw:'f0e57'}},
 gearAI:{key:'JD_GEAR_AI_DAILY_ACCOUNT_V1',label:'AI装备馆签到',page:'https://pro.m.jd.com/mall/active/3skw64E2o8zoGcqm41gsewXHgdvR/index.html',appid:'jx_h5_babel',query:'jxzy_active_querySign',claim:'jxzy_active_drawSign',apps:{jxzy_active_drawSign:'c50cc'},craft:'6a66f5511177f59203da3347',requireObservedClaim:true},
 furnishing:{key:'JD_FURNISHING_DAILY_ACCOUNT_V1',label:'家居馆',page:'https://pro.m.jd.com/mall/active/FxaS5JGmuJH65DB4HxF7rCRRewb/index.html',appid:'home-marketing',query:'jjg_queryInteractiveInfoV3',claim:'jjg_doInteractiveAssignment',apps:{jjg_queryInteractiveInfoV3:'91a93',jjg_doInteractiveAssignment:'91a93'}},
 service:{key:'JD_SERVICE_DAILY_ACCOUNT_V1',label:'京东服务签到',page:'https://pro.m.jd.com/mall/active/jpeZLX5Lb3gpwH98tAaB8Y1HY99/index.html',appid:'JDHOME_TARO',endpoint:'',query:'checkInTaskList',claim:'checkInTaskDo',apps:{checkInTaskList:'35fa0',checkInTaskDo:'35fa0'}},
 campus:{key:'JD_CAMPUS_DAILY_ACCOUNT_V1',label:'京东校园签到',page:'https://pro.m.jd.com/mall/active/3B6CgwugAyBR67P3MSNhykj5Eqyr/index.html',appid:'schoolChannelHome',endpoint:'client.action',query:'campusTask_interact_load',claim:'campusTask_interact_invoke',apps:{}},
 gameDaily:{key:'JD_GAME_DAILY_ACCOUNT_V1',label:'互动游戏签到',page:'https://pro.m.jd.com/mall/active/3fcyrvLZALNPWCEDRvaZJVrzek8v/index.html',appid:'wegame-hub',query:'weGameHome',claim:'weGameLottery',apps:{weGameHome:'101aa',weGameLottery:'730a6'},link:'MWC_-5cWq-JH1wrPPteH4w'},
 used:{key:'JD_USED_DAILY_ACCOUNT_V1',label:'特价二手签到',page:'https://pro.m.jd.com/mall/active/3cH14YvzzeJEicxrjzhz1JqE9jgK/index.html',appid:'jx_h5_babel',query:'jxzy_active_querySign',claim:'jxzy_active_drawSign',apps:{jxzy_active_drawSign:'c50cc'},craft:'69e98e5792e74fba21d62494'},
 gear:{key:'JD_GEAR_DAILY_ACCOUNT_V1',label:'装备馆签到',page:'https://pro.m.jd.com/mall/active/FEtAd86BW8TpiRKshRZX8PPEjpo/index.html',appid:'jx_h5_babel',query:'jxzy_active_querySign',claim:'jxzy_active_drawSign',apps:{jxzy_active_drawSign:'c50cc'},craft:'6a6890eaa0c21743163fe444'},
 wallet:{key:'JD_WALLET_DAILY_ACCOUNT_V1',label:'赚话费签到',page:'https://prodev.m.jd.com/mall/active/eEcYM32eezJB7YX4SBihziJCiGV/index.html',appid:'h5-sep',query:'DATAWALLET_USER_SIGN_INFO',claim:'DATAWALLET_USER_SIGN',apps:{DATAWALLET_USER_SIGN_INFO:'60d0e',DATAWALLET_USER_SIGN:'60d0e'}},
 hardware:{key:'JD_HARDWARE_DAILY_ACCOUNT_V1',label:'五金城签到',page:'https://pro.m.jd.com/mall/active/4RYbb8NtVAegmT35SuM2N3KKYLWt/index.html',appid:'i-home_fe',query:'bom_queryInteractiveInfo',claim:'bom_doInteractiveAssignment',apps:{bom_doInteractiveAssignment:'3c653'},activity:'4RYbb8NtVAegmT35SuM2N3KKYLWt'}
};
const JD_CAMPAIGN_ID = /^[A-Za-z0-9_-]{1,128}$/;
const JD_CAMPAIGN_ID_EXT = /^[A-Za-z0-9_-]{1,256}$/;
const JB_SEPARATE_CONTEXT = ['hardware','service','furnishing','housekeeping','healthKit','outlet','novelty','babyHall','homeEssentials','trialDaily'];
const jbServiceFamily = task => task === 'service' || task === 'housekeeping';

function jbCampusBase(body) {
 return body.interactActId === '93' && body.clientChannel === 0 &&
  /^ttt[0-9]+$/.test(body.babelChannel);
}

function jbCampusResponse(response) {
 const data = response?.data;
 if (response?.success !== true || response.code !== '11000' || data?.businessCode !== '11000') {
  throw Error('校园接口未通过');
 }
 return data;
}

function jbCampusSignState(response) {
 const sign = jbCampusResponse(response).signBeanModule;
 if (sign?.taskType !== 5 || sign.itemId !== '1' || !JD_CAMPAIGN_ID.test(sign.taskId || '') ||
     ![1, 2].includes(sign.todaySignStatus)) throw Error('校园签到状态变化');
 return {done: sign.todaySignStatus === 2, id: sign.taskId, itemId: sign.itemId};
}

function jbHealthKitState(data, day) {
 if (data?.activityId !== 34703 || data.appKey !== '250141600001' || data.channel !== 'jdhapp' ||
     data.taskType !== 10024 ||
     (data.addPrizeName !== '健康币' && !(data.status === 1 && data.addPrizeName == null)) || data.extData?.awardType !== 2 ||
     ![1, 4].includes(data.status) || !JD_CAMPAIGN_ID_EXT.test(data.encodeId || '') ||
     !Number.isSafeInteger(data.dateTime) || new Date(data.dateTime + 8 * 3600000).toISOString().slice(0, 10) !== day) {
  throw Error('互医签到状态变化');
 }
 return {done: data.status === 4, id: data.encodeId};
}
function jbServiceState(response, day, task = 'service') {
 const rows = response.checkInTaskList;
 if (!Array.isArray(rows)) throw Error('服务签到列表结构变化');
 const housekeeping = task === 'housekeeping';
 const name = housekeeping ? '家政频道签到' : '签到得京豆';
 const matches = rows.filter(row => row.assignmentType === 5 && row.assignmentName === name);
 if (matches.length !== 1) throw Error('服务签到项目不明确');
 const row = matches[0];
 const pool = housekeeping ? null : row.rewardsList?.find(x => x.rewardName === '京东服务频道签到活动')?.whtPoolId;
 if (row.assignmentTimesLimit !== 1 || row.itemId !== '1' || !JD_CAMPAIGN_ID.test(row.encryptAssignmentId || '') ||
     (!housekeeping && !Number.isSafeInteger(pool)) || !Array.isArray(row.signList)) throw Error('服务签到字段变化');
 const signed = row.signList.some(x => typeof x === 'string' && x.startsWith(day + '_'));
 if (signed && row.todayCheckInState === 1 && row.completionFlag === true && row.status === 2) return {done: true};
 const notCheckedIn = row.todayCheckInState === null || row.todayCheckInState === 0;
 if (!signed && notCheckedIn && row.completionFlag === false && row.status === 1) {
  const nextDay = housekeeping ? row.continueSignDay + 1 : 1;
  if (housekeeping && (!Number.isSafeInteger(row.continueSignDay) || !Number.isSafeInteger(row.signDays) ||
      nextDay < 1 || nextDay > row.signDays || nextDay > 7)) throw Error('家政签到天数不明确');
  return {done: false, id: row.encryptAssignmentId, itemId: row.itemId, pool, nextDay};
 }
 throw Error('服务签到状态不一致');
}

function jbFurnishingState(response, day) {
 const panel = response.data?.hdInteractiveInfoDtoMap?.firstPageSignID;
 if (panel?.login !== true || panel.hasRisk !== false || !Array.isArray(panel.assignmentList)) {
  throw Error('家居馆签到列表未通过');
 }
 const rows = panel.assignmentList.filter(row => row.assignmentType === 5 && row.assignmentName === '签到' &&
  row.assignmentDesc === '首页签到' && row.ext?.outerTaskType === 13 && row.ext.extraType === 'sign');
 if (rows.length !== 1) throw Error('家居馆签到项目不明确');
 const row = rows[0], sign = row.ext.sign;
 if (!JD_CAMPAIGN_ID.test(row.encryptAssignmentId || '') || row.assignmentTimesLimit !== 1 ||
     sign?.itemId !== '1' || !Array.isArray(sign.signList) ||
     !row.rewards?.some(x => x.rewardType === 3 && x.rewardName === '京豆')) throw Error('家居馆签到字段变化');
 const signed = sign.signList.some(x => typeof x === 'string' && x.startsWith(day + '_'));
 if (signed && row.completionFlag === true && sign.status === 2) return {done: true};
 if (!signed && row.completionFlag === false && sign.status === 1) {
  return {done: false, id: row.encryptAssignmentId, itemId: sign.itemId};
 }
 throw Error('家居馆签到状态不一致');
}

function jbConfig(task,body){
 const c=JB_CONFIG[task];
 return c && (!c.craft || body?.craftId===c.craft) ? c : null;
}
function jbProfile(task,read){
 const c=JB_CONFIG[task], current=read(c.key,null);
 if(!c.craft)return current;
 const matches=p=>p?.templates?.query?.body?.craftId===c.craft || p?.templates?.claim?.body?.craftId===c.craft;
 if(matches(current))return current;
 if(task==='gearAI'){
  const legacy=read(JB_CONFIG.gear.key,null);
  if(matches(legacy))return legacy;
 }
 return null;
}
function jbEndpoint(task,claim){
 return 'https://api.m.jd.com/'+(task==='hardware'&&!claim?'client.action':JB_CONFIG[task].endpoint??'api');
}
function jbBody(p){let b=JSON.parse(p.body||'{}');if(!b||typeof b!=='object'||Array.isArray(b))throw Error('签到参数格式变化');return b;}
function jbInner(b){return typeof b.body==='string'?JSON.parse(b.body):null;}
function jbScope(task,p,b){
 const c=jbConfig(task,b),f=p.functionId;if(!c||![c.query,c.claim].includes(f))return false;
 const claim=f===c.claim;
 if(p.appid!==(claim?(c.claimAppid||c.appid):c.appid))return false;
 if(task==='trialDaily'){
  if(p.client!=='apple')return false;
  if(claim){
   const ext=b.ext,scene=b.extMap;
   return Object.keys(b).length===6&&b.channelId==='20'&&b.itemId==='1'&&b.assignmentId===c.assignment&&b.actionType==='0'&&
    ext?.queryReceiveTimes===1&&((Object.keys(ext).length===1)||(Object.keys(ext).length===2&&ext.doReceiveRewards===1))&&
    scene?.sceneType===1&&scene.babelChannel===c.channel&&Object.keys(scene).length===2;
  }
  const floor=b.queryFloorsParam,floorParams=floor?.floorParams,entry=floorParams?.[c.floor];
  return Object.keys(b).length===5&&b.activityId===c.activity&&b.pageId===c.pageId&&b.siteClient==='m'&&
   b.siteClientVersion===''&&floor?.type==='2'&&Object.keys(floor).length===2&&entry?.babelChannel===c.channel&&
   Object.keys(floorParams).length===1&&Object.keys(entry).length===1;
 }
 if(task==='novelty')return p.client==='apple'&&b.channelId==='8'&&(claim?
  Object.keys(b).length===5&&b.itemId==='1'&&b.actionType===0&&JD_CAMPAIGN_ID_EXT.test(b.assignmentId||'')&&b.ext?.doReceiveRewards===null:
  Object.keys(b).length===3&&b.ext?.queryReceiveTimes===1&&b.extMap?.sceneType===2);
 if(task==='homeEssentials')return p.client==='iOS'&&Object.keys(b).length===2&&
  JD_CAMPAIGN_ID.test(b.encryptProjectId||'')&&JD_CAMPAIGN_ID.test(b.encryptAssignmentId||'');
 if(task==='outlet'||task==='babyHall')return p.client==='ios'&&b.activityId===(c.activity||'5383')&&(claim?Object.keys(b).length===1:b.iHubType==='simple'&&Object.keys(b).length===2);
 if(task==='healthKit'){
  if(p.client!=='wh5'||b.channel!=='jdhapp')return false;
  return claim?b.appKey==='250141600001'&&b.infoId==='kits'&&b.platform===3&&JD_CAMPAIGN_ID_EXT.test(b.encodeId||''):
   b.m_patch_appKey==='250141600001'&&b.groupCode==='openkits';
 }
 if(task==='furnishing'){
  if(b.activityId!=='4'||b.isDistinguishReceivedNewUserAward!==false)return false;
  return f===c.query?b.reqSource===1:b.type===13&&b.itemId==='1'&&
   JD_CAMPAIGN_ID.test(b.encryptAssignmentId||'')&&b.assignId===b.encryptAssignmentId&&b.encryptAssignId===b.encryptAssignmentId;
 }
 if(jbServiceFamily(task)){
  const m=b.checkInTaskParamMap;
  if(task==='housekeeping'){
   if(!JD_CAMPAIGN_ID.test(p.x_app_key||'')||b.source!=='hp39'||b.pageCode!=='service_housekeeping'||
      b.identityCode!=='houseKeeping'||m?.requestScene!==2)return false;
   return !claim?Object.keys(m).length===1:Object.keys(m).sort().join(',')==='encryptAssignmentId,itemId,requestScene,signDays,whtPoolId'&&
    m.itemId==='1'&&/^[1-7]$/.test(m.signDays)&&m.whtPoolId===null&&JD_CAMPAIGN_ID.test(m.encryptAssignmentId||'');
  }
  if(!JD_CAMPAIGN_ID.test(p.x_app_key||'')||b.source!=='38'||b.supportNewChannel!=='2'||m?.requestScene!==0)return false;
  return f===c.query?b.isJdApp===true&&(m.showCustomTaskFlag===undefined||m.showCustomTaskFlag===false):
   Object.keys(m).sort().join(',')==='encryptAssignmentId,itemId,requestScene,signDays,whtPoolId'&&
   m.itemId==='1'&&m.signDays==='1'&&Number.isSafeInteger(m.whtPoolId)&&JD_CAMPAIGN_ID.test(m.encryptAssignmentId||'');
 }
 if(task==='campus'){
  if(!jbCampusBase(b)||p.loginType!=='2'||p.loginWQBiz!==f)return false;
  return b.requestType===0&&(f===c.query||b.optType===0&&b.taskType===5&&b.itemId==='1'&&JD_CAMPAIGN_ID.test(b.taskId||''));
 }
 if(task==='gameDaily')return b.linkId===c.link&&b.envType===1&&(f!==c.claim||b.status===1&&typeof b.markStr==='string'&&b.markStr.length>0&&b.markStr.length<4096);
 if(c.craft)return b.craftId===c.craft&&b.source==='jxzy'&&b.sceneval===2&&b.buid===325&&b.appCode==='ms1888ebbf'&&(f!==c.claim||b.itemId==='1');
 if(task==='wallet')return Object.keys(b).sort().join(',')==='encStr,t'&&Number.isSafeInteger(b.t)&&b.encStr===jbMd5(String(b.t)+'e9c398ffcb2d4824b4d0a703e38yffdd');
 if(f===c.query)return typeof b.client==='string'&&typeof b.clientVersion==='string'&&Object.keys(b).sort().join(',')==='client,clientVersion';
 const x=jbInner(b);return b.appid===c.appid&&b.sign===11&&Number.isSafeInteger(b.t)&&x?.activity_id===c.activity&&x.template_id==='00043621'&&x.floor_id==='133505424'&&x.taskType===0&&typeof x.encryptAssignmentId==='string'&&/^[-_A-Za-z0-9]{1,256}$/.test(x.encryptAssignmentId)&&!Object.prototype.hasOwnProperty.call(x,'actionType')&&x.extParam?.sceneid==='babel_'+c.activity;
}
function jbData(task,j){
 if(task==='novelty'){
  if(j?.data?.bizCode===-106)throw Error('新奇集市接口繁忙（-106），本项停止');
  if(j?.code!==0||j.data?.bizCode!==0||!j.data.result)throw Error('新奇集市签到接口未通过');
  return j.data.result;
 }
 if(task==='homeEssentials'){
  if(j?.code!=='0000'||j.success!==true||!j.data)throw Error('家庭常备签到接口未通过');
  return j.data;
 }
 if(task==='babyHall'&&(j?.code!==0||j.data?.bizCode!==0||!j.data.result))throw Error('母婴馆签到接口未通过');
 if(task==='outlet'&&(j?.data?.bizCode!==0||!j.data.result))throw Error('大牌奥莱签到接口未通过');
 if(task==='furnishing'){
  if(j?.success!==true||j.code!==0||!j.data||j.data.degradeFlag===true)throw Error('家居馆签到接口未通过');
  return j.data;
 }
 if(task==='healthKit'){
  if(j?.code!==0||j.ok!==true||!j.result||typeof j.result!=='object')throw Error('互医签到接口未通过');
  return j.result;
 }
 if(jbServiceFamily(task)){
  if(j?.resultCode!=='0'||j.code!=='0'||j.subCode!=null&&j.subCode!=='0')throw Error('服务签到接口未通过');
  return j;
 }
 if(task==='campus'){
  if(j?.code==='21034'&&j.success===true&&j.data?.businessCode==='21034'&&
     j.data.getRewardStatus===1&&j.data.accomplishTaskStatus===1)return j.data;
  return jbCampusResponse(j);
 }
 const ok=task==='wallet'?j?.code===200:task==='hardware'?j?.success===true&&j.resultCode===0&&j.data?.subCode==='0'&&j.data.hasRisk!==true&&j.data.login!==false:j?.success!==false&&j?.code===0;
 if(!ok||!j.data||typeof j.data!=='object'||Array.isArray(j.data))throw Error('签到接口未通过');return j.data;
}
function trialDailyState(j){
 const c=JB_CONFIG.trialDaily;
 if(String(j?.code)!=='0'||j.isLogin!==true||j.encodeActivityId!==c.activity||
    !j.floorResponse||typeof j.floorResponse!=='object'||Array.isArray(j.floorResponse)){
  throw Error('试用领取福利状态不明确');
 }
 const floor=j.floorResponse[c.floor];
 if(!floor)return {done:null};
 const service=floor.providerData;
 if(String(service?.code)!=='0'||service?.success!==true)throw Error('试用领取福利状态不明确');
 const reply=service.data?.taskReward;
 if(!reply)return {done:null};
 const list=reply.data?.result?.taskInfo?.taskList;
 if(reply.code!==0||reply.data?.bizCode!==0||reply.data.result?.taskInfo?.requestStatusCode!==1||!Array.isArray(list)){
  throw Error('试用领取福利状态不明确');
 }
 const matches=list.filter(task=>task?.encryptAssignmentId===c.assignment);
 if(!matches.length)return {done:null};
 if(matches.length!==1)throw Error('试用领取福利状态不明确');
 const row=matches[0];
 if(row.assignmentType!==0||row.assignmentTimesLimit!==1||row.timesLimitType!==1)throw Error('试用领取福利状态不明确');
 if(row.completionCnt===1&&row.completionFlag===true&&row.canReceiveTimes===0)return {done:true};
 if(row.timeStatus!==1||row.userVerificationInfo?.userQulification!==true||row.userVerificationInfo?.userScore!==true||
    row.preEncryptAssignmentId||row.preEncryptProjectId||row.lotteryEncryptId)return {done:null};
 const rewards=row.rewards;
 if(!Array.isArray(rewards)||rewards.length!==1||rewards[0]?.rewardType!==3||rewards[0].manualReward!==1||
    rewards[0].inSendTime!==1||!Number.isSafeInteger(rewards[0].quantity)||rewards[0].quantity<=0)return {done:null};
 if(row.completionCnt===0&&row.completionFlag===false&&row.canReceiveTimes===0)return {done:false,prepare:true};
 if(row.completionCnt===1&&row.canReceiveTimes===1)return {done:false,prepare:false};
 throw Error('试用领取福利状态不明确');
}
function trialDailyAssignment(j){
 const assignment=j?.data?.result?.assignmentResult;
 if(j?.code!==0||j.data?.bizCode!==0||assignment?.subCode!=='0'||
    assignment.assignmentInfo?.completionCnt!==1||assignment.assignmentInfo?.maxTimes!==1){
  throw Error('试用领取福利接口未通过');
 }
 return assignment;
}
function trialDailyBeans(j){
 const rewards=trialDailyAssignment(j).rewardsInfo;
 const issued=rewards?.successRewards?.['3'];
 if(rewards?.poolRewardZeroStock!==0||!Array.isArray(rewards.failRewards)||rewards.failRewards.length||
    !Array.isArray(issued)||issued.length!==1||issued[0]?.rewardType!==3||
    !Number.isSafeInteger(issued[0].quantity)||issued[0].quantity<=0||issued[0].quantity>100000){
  throw Error('试用领取福利发放状态待确认');
 }
 return issued[0].quantity;
}
function jbState(task,j,day){
 if(task==='trialDaily')return trialDailyState(j);
 const c=JB_CONFIG[task],d=jbData(task,j);
 if(task==='novelty'){
  const list=d.taskInfo?.taskList;
  if(!Array.isArray(list)||list.length>100||d.taskInfo.requestStatusCode!==1)throw Error('新奇集市签到列表结构变化');
  const rows=list.filter(row=>row?.assignmentType===5&&row.assignmentName==='每日签到');
  const row=rows[0];
  if(rows.length!==1||row.assignmentTimesLimit!==1||!JD_CAMPAIGN_ID_EXT.test(row.encryptAssignmentId||''))throw Error('新奇集市签到项目不明确');
  if(row.completionFlag===true&&row.completionCnt===1)return {done:true};
  if(row.completionFlag===false&&row.completionCnt===0&&row.timeStatus===1&&row.canParticipation===true)return {done:false,id:row.encryptAssignmentId};
  throw Error('新奇集市签到状态不明确');
 }
 if(task==='homeEssentials'){
  const info=d.dailySignInfo,list=info?.signList;
  const today=Array.isArray(list)&&list.length<=31?list.filter(row=>row?.todayFlag===true):[];
  if(today.length!==1||typeof today[0].signed!=='boolean'||!JD_CAMPAIGN_ID.test(info.encryptAssignmentId||''))throw Error('家庭常备签到状态不明确');
  return {done:today[0].signed,id:info.encryptAssignmentId};
 }
 if(task==='outlet'||task==='babyHall'){
  const status=d.result?.signButton?.status;
  if(task==='babyHall'&&status===1&&d.result.riskLevel!=='noRisk')throw Error('母婴馆签到状态需在 App 确认');
  if(status===1||status===2)return {done:status===2};
  throw Error(c.label+'签到状态不明确');
 }
 if(task==='furnishing')return jbFurnishingState(j,day);
 if(jbServiceFamily(task))return jbServiceState(d,day,task);
 if(task==='healthKit')return jbHealthKitState(d,day);
 if(task==='campus')return jbCampusSignState(j);
 if(task==='gameDaily'){
  const a=d.signMainVo,list=d.signListVo;if(!a||!Array.isArray(list)||list.length>32||![1,3].includes(a.currentStatus)||a.beforeTaskVo)throw Error('签到状态变化');
  const today=list.filter(x=>x?.todayFlag===1&&x.signDate===day&&x.status===3);
  if(a.currentStatus===3&&today.length===1)return {done:true};
  if(a.currentStatus===1&&today.length===0&&list.filter(x=>x?.signableTodayFlag===1&&x.status===1&&!x.signDate).length===1&&typeof a.markStr==='string'&&a.markStr.length>0&&a.markStr.length<4096)return {done:false,markStr:a.markStr};
  throw Error('签到状态不一致');
 }
 if(c.craft){
  const signed=Array.isArray(d.signList)&&d.signList.some(s=>typeof s==='string'&&s.startsWith(day+'_'));
  if(d.status===2&&signed&&d.itemId==='1')return {done:true};
  if(d.status===1&&!signed&&d.itemId==='1'&&(!d.signList||Array.isArray(d.signList)))return {done:false};throw Error('签到状态不一致');
 }
 if(task==='wallet'){
  if(d.noLogin||![0,1].includes(d.signInfo?.signStatus)||!Number.isFinite(d.totalNum)||!Number.isInteger(d.signInfo.continueDay))throw Error('签到状态变化');
  return {done:d.signInfo.signStatus===1,total:d.totalNum};
 }
 if(!Array.isArray(d.assignmentList)||d.assignmentList.length>100)throw Error('签到列表结构变化');
 const rows=d.assignmentList.filter(t=>t?.assignmentType===5&&t.assignmentTypeEnum===0&&t.assignmentName==='签到领京豆');
 if(!rows.length)return {done:null};if(rows.length!==1)throw Error('签到项目不明确');const t=rows[0];
 if(t.assignmentTimesLimit!==1||!/^[-_A-Za-z0-9]{1,256}$/.test(t.encryptAssignmentId)||!t.rewards?.some(x=>x.rewardType===3&&x.rewardName==='五金城每日签到领京豆'))throw Error('签到任务结构变化');
 if(t.completionFlag===true||t.completionCnt===1)return {done:true,id:t.encryptAssignmentId};
 if(t.completionFlag===false&&t.completionCnt===0&&t.canParticipation===true&&!t.reachUpperLimit&&t.status===1)return {done:false,id:t.encryptAssignmentId};throw Error('签到状态不一致');
}
function jbReward(task,j){
 const c=JB_CONFIG[task],d=jbData(task,j),num=v=>{if(typeof v==='string'&&!/^\d+(?:\.\d+)?$/.test(v))return null;const n=Number(v);return (typeof v==='number'||typeof v==='string')&&Number.isFinite(n)&&n>=0&&n<=100000?n:null;};
 if(task==='healthKit'){
  const r=d.result;
  if(d.code!==0||d.ok!==true||r?.bizCode!==2||r.signType!==1||r.extResult?.status!==4)throw Error('互医签到领取结果未通过');
  const prizes=r.prizeInfovo;
  if(!Array.isArray(prizes)||prizes.length!==1||prizes[0].prizeType!==2)return {};
  const healthCoins=num(prizes[0].money);
  return Number.isSafeInteger(healthCoins)&&healthCoins>0?{healthCoins}:{};
 }
 if(jbServiceFamily(task)||task==='furnishing'||task==='campus'){
  const rows=task==='furnishing'?d.rewardsInfo?.successRewards?.['3']:jbServiceFamily(task)?d.doTaskJdList:[d.rewardInfo];
  if(!Array.isArray(rows)||rows.length>20)return {};
  const beans=rows.filter(row=>row?.rewardType===3&&(row.rewardName==='京豆'||
   task==='housekeeping'&&/^\d+京豆$/.test(row.rewardName))).map(row=>num(row.quantity??row.rewardNum));
  if(!beans.length||beans.some(x=>!Number.isSafeInteger(x)))return {};
  const sum=beans.reduce((a,b)=>a+b,0);
  return sum<=100000?{beanQuantity:sum}:{};
 }
 if(task==='gameDaily'){
  const a=d.awardVo,b=d.awardResultVO,n=num(b?.amount);return a?.awardName==='BEAN'&&b?.prizeType===3&&b.sendResult===true&&n!==null&&Number.isInteger(n)&&num(a.awardGivenNumber)===n?{beanQuantity:n}:{};
 }
 if(c.craft){
  if(!Array.isArray(d.prizeInfos)||!d.prizeInfos.length)return {};let n=0,found=false;for(const x of d.prizeInfos){if(x.prizeType!==2)continue;const v=num(x.discount);if(v===null||!Number.isInteger(v))return {};n+=v;found=true;}return found&&n<=100000?{beanQuantity:n}:{};
 }
 if(task==='hardware'){
  if(d.subCode!=='0'||!d.successReward||typeof d.successReward!=='object'||Array.isArray(d.successReward))return {};let n=0,found=false;
  for(const k of ['五金城每日签到领京豆','五金城连续签到领京豆'])if(Object.prototype.hasOwnProperty.call(d.successReward,k)){const v=num(d.successReward[k]);if(v===null||!Number.isInteger(v))return {};n+=v;found=true;}
  return found&&n<=100000?{beanQuantity:n}:{};
 }
 return {};
}

function jbCapture(host,request,response,decode){
 if(!['POST','GET'].includes(request.method)||Number(response.status)!==200)return null;
 const p=jsParams(request),b=jbBody(p),f=p.functionId;
 const task=Object.keys(JB_CONFIG).find(k=>jbScope(k,p,b));if(!task)return null;
 if(request.method==='GET'&&(task!=='hardware'||f!==JB_CONFIG.hardware.claim))return null;
 const c=JB_CONFIG[task],claim=f===c.claim;
 const endpoint=String(request.url).split('?')[0];
 const familyQueryAlias=task==='homeEssentials'&&!claim&&endpoint==='https://api.m.jd.com/api';
 if(endpoint!==jbEndpoint(task,claim)&&!familyQueryAlias&&[...JB_SEPARATE_CONTEXT,'gear','gearAI','campus','jingzao','outlet','phoneHall','medicalDeviceHall','snacksHall','fashion'].includes(task))return null;
 const j=JSON.parse(response.body||'{}');
 if(task==='trialDaily'){
  if(claim){if(b.ext.doReceiveRewards!==1)return null;trialDailyBeans(j);}
 }else jbData(task,j);
 if(!claim){
  const state=jbState(task,j,jsDay());
  if(task==='homeEssentials'&&state.id!==b.encryptAssignmentId)return null;
 }else if(task==='homeEssentials'){
  const {encryptAssignmentId,signList}=j.data;
  if(encryptAssignmentId!==b.encryptAssignmentId||!Array.isArray(signList))return null;
  const today=signList.filter(row=>row?.todayFlag===true);
  if(today.length!==1||today[0].signed!==true)return null;
 }else if(task==='babyHall'&&j.data.result.rewardSuccess!==true)return null;
 else if(task==='novelty'&&(j.data.result.assignmentResult?.assignmentInfo?.encryptAssignmentId!==b.assignmentId||j.data.result.assignmentResult?.assignmentInfo?.completionCnt!==1))return null;
 else if(task==='campus'&&j.code!=='21034')return null;
 const referer=jsHeader(request.headers,'Referer');
 const ref=jsHeader(request.headers,'x-referer-page')||referer;
 if(typeof ref!=='string'||ref.split('?')[0]!==c.page)return null;
 const diagnostic=message=>{if(JB_SEPARATE_CONTEXT.includes(task))host.diagnostic?.(c.label+'：'+message);};
 const rawCookie=String(jsHeader(request.headers,'Cookie')||''),direct=jsPair(rawCookie),canonical=jsLogin(host.read).login;
 if(!direct&&rawCookie.split(';').some(s=>/^\s*pt_key=/.test(s)))return null;
 const pair=direct||canonical;
 if(!pair){diagnostic('尚未获取京东主账号 Cookie，请先打开京东首页');return null;}
 if(canonical&&canonical.pin!==pair.pin){diagnostic('账号不一致，保留原凭据');return null;}
 const pins=rawCookie.split(';').map(x=>x.trim()).filter(x=>x.startsWith('pt_pin='));if(pins.length>1||pins.length===1&&pins[0].slice(7)!==pair.pin)return null;
 const bound=host.read(JS_KEYS.bound,null)?.pin,old=jbProfile(task,host.read),at=host.observedAt||Date.now();
 const slot=claim?'claim':'query';
 // 各馆的查询与提交响应可能先后抵达，分别保留各自最新的模板。
 const independentTemplates=['jingzao','phoneHall','medicalDeviceHall','snacksHall','homeEssentials','fashion','trialDaily'].includes(task);
 const previousTemplate=old?.templates?.[slot];
 const lastCapture=independentTemplates?(previousTemplate?.capturedAt??(previousTemplate?old.capturedAt:0)):old?.capturedAt;
 if(bound&&bound!==pair.pin||old?.pin&&old.pin!==pair.pin||at<Number(lastCapture||0))return null;
 const h={};for(const k of ['User-Agent','Referer','Origin','x-referer-page','request-from','x-rp-client','wg-sdk-token',...(JB_SEPARATE_CONTEXT.includes(task)?['Accept']:[])]){const v=jsHeader(request.headers,k);if(v)h[k]=v;}
 if(!h['User-Agent'])return null;
 const fresh=direct&&(!canonical||at>=canonical.time);
 h.Cookie=(fresh?direct:canonical||pair).cookie+rawCookie.split(';').map(x=>x.trim()).filter(x=>x&&!/^pt_(?:key|pin)=/.test(x)).join(';')+';';
 const profile=old?jsClone(old):{pin:pair.pin,templates:{}};
 const isReady=profile=>{
  const {query,claim}=profile?.templates||{};
  return !!(query&&(!Object.keys(c.apps).length||profile.signing)&&
   (!(c.requireObservedClaim||task==='hardware')||claim));
 };
 const wasReady=isReady(old);
 let signing;
 if(c.apps[f]){
  const sig=String(p.h5st||'').split(';');
  const appId=sig[2], validApp=appId===c.apps[f]||task==='hardware'&&f===c.claim&&appId==='b4c9d';
  if(sig.length!==10||!validApp||sig[5]!=='5.3')return null;
  const env=decode(sig[7]);
  if(![pair.pin,decodeURIComponent(pair.pin)].includes(env?.pp?.p1)){diagnostic('签名账号与主账号不一致，保留原凭据');return null;}
  signing={environment:sig[7],encoding:sig[9],eidToken:p['x-api-eid-token']||'',capturedAt:at,...(task==='hardware'?{appId}:{})};
  if(!independentTemplates||at>=Number(profile.signing?.capturedAt||0))profile.signing=signing;
 }
 if(c.craft&&typeof b.signStr==='string'&&b.signStr!==jbBodySign(b))return null;
 if(!profile.signing&&c.craft&&!c.requireObservedClaim){
  for(const k of ['JD_HOME_CHECKIN_ACCOUNT_V1','JD_INDEX_CHECKIN_ACCOUNT_V1',JB_CONFIG.gear.key]){const v=host.read(k,null);if(v?.pin!==pair.pin||!v.signing?.environment)continue;const env=decode(v.signing.environment);if([pair.pin,decodeURIComponent(pair.pin)].includes(env?.pp?.p1)){profile.signing=jsClone(v.signing);break;}}
 }
 const params={};for(const k of ['appid','client','clientVersion','platform','loginType','loginWQBiz','uuid','build','screen','networkType','d_brand','d_model','lang','osVersion','partner','wg-sdk-token','ext','cthr','channel'])if(p[k]!==undefined)params[k]=p[k];
 if(task==='furnishing'||jbServiceFamily(task)){
  for(const k of ['openudid','area','gpsArea','x_app_key'])if(p[k]!==undefined)params[k]=p[k];
 }
 let body;
 if(task==='trialDaily'){
  for(const k of ['area','xAPIClientLanguage'])if(p[k]!==undefined)params[k]=p[k];
  if(!p['x-api-eid-token'])return null;
  body=b;
 }else if(task==='novelty'){
  for(const k of ['area','xAPIClientLanguage','model'])if(p[k]!==undefined)params[k]=p[k];
  body=claim?{channelId:'8',itemId:'1',actionType:0,ext:{doReceiveRewards:null}}:{channelId:'8',ext:{queryReceiveTimes:1},extMap:{sceneType:2}};
 }else if(task==='homeEssentials'){
  for(const k of ['model','eid','x-api-eid-token'])if(p[k]!==undefined)params[k]=p[k];
  if(!params.eid||!params['x-api-eid-token'])return null;
  body={encryptProjectId:b.encryptProjectId,encryptAssignmentId:b.encryptAssignmentId};
 }else if(task==='outlet'||task==='babyHall'){
  for(const k of ['rfs','eid','appBuild'])if(p[k]!==undefined)params[k]=p[k];
  const activityId=c.activity||'5383';
  body=claim?{activityId}:{iHubType:'simple',activityId};
 }else if(task==='furnishing')body=claim?{}:{activityId:'4',isDistinguishReceivedNewUserAward:false,reqSource:1};
 else if(task==='housekeeping'||task==='healthKit'){
  // Use the live task ID and sign-in progress when submitting.
  if(task==='housekeeping'){
   body={source:b.source,gcLat:b.gcLat,gcLng:b.gcLng,lbsParamMap:b.lbsParamMap,pageCode:b.pageCode,identityCode:b.identityCode};
   if(!claim)body.checkInTaskParamMap={requestScene:2};
  }else body=claim?{}:{m_patch_appKey:b.m_patch_appKey,groupCode:b.groupCode,channel:b.channel};
 }
 else if(task==='service'){
  body={gcLat:b.gcLat,gcLng:b.gcLng,lbsParamMap:b.lbsParamMap,supportNewChannel:'2',source:'38'};
  if(!claim)Object.assign(body,{isJdApp:true,checkInTaskParamMap:{...b.checkInTaskParamMap}});
 }else if(task==='campus')body={interactActId:'93',clientChannel:0,requestType:0,babelChannel:b.babelChannel};
 else if(task==='gameDaily')body=f===c.query?{envType:1,linkId:c.link,babelChannel:typeof b.babelChannel==='string'?b.babelChannel:''}:{};
 else if(c.craft){body={source:'jxzy',craftId:c.craft,sceneval:2,buid:325,appCode:'ms1888ebbf'};if(typeof b.tttId==='string')body.tttId=b.tttId;}
 else if(task==='wallet')body={};
 else if(f===c.query)body={client:b.client,clientVersion:b.clientVersion};
 else {const x=jbInner(b);body={};for(const k of ['client','clientVersion','extParam','activity_id','template_id','floor_id','enc'])if(x[k]!==undefined)body[k]=x[k];if(typeof body.enc!=='string'||body.enc.length>4096)return null;}
 const template={params,body,...(independentTemplates?{capturedAt:at}:{})};
 if(JB_SEPARATE_CONTEXT.includes(task)){
  template.headers={...h};
  delete template.headers.Cookie;
  if(template.headers.Referer?.split('?')[0]!==c.page)delete template.headers.Referer;
  if(signing)template.signing=signing;
 }
 profile.templates=profile.templates||{};profile.templates[slot]=template;
 if(!independentTemplates||at>=Number(old?.capturedAt||0)){
  profile.headers=h;profile.capturedAt=at;
 }
 profile.captureVersion='2026-11-08.1';
 if(task==='gear'){
  const legacy=host.read(c.key,null);
  if(legacy?.pin===pair.pin && jbConfig('gearAI',legacy.templates?.query?.body||legacy.templates?.claim?.body) &&
     !host.read(JB_CONFIG.gearAI.key,null))host.write(JB_CONFIG.gearAI.key,legacy);
 }
 host.write(c.key,profile);if(!bound)host.write(JS_KEYS.bound,{pin:pair.pin});
 const updated=[c.key],previous=host.read(JS_KEYS.login,null);
 if(fresh&&(!previous||at>=Number(previous.capturedAt||0))){
  host.write(JS_KEYS.login,{...direct,headers:h,capturedAt:at});
  host.write('QL_BRIDGE_CREDENTIAL_V1',{...direct,capturedAt:at,source:'combined-signin'});
  if(previous?.cookie!==direct.cookie)updated.push(JS_KEYS.login);
 }
 const becameReady=(JB_SEPARATE_CONTEXT.includes(task)||independentTemplates)&&!wasReady&&isReady(profile);
 return {updated,first:!old||old.captureVersion!=='2026-11-08.1'||becameReady};
}

function jsMedicalCapture(host,request,response,decode){
 const p=jsParams(request),b=JSON.parse(p.body||'{}');if(!jsMedicalScope(p,b))return null;
 const page=jsHeader(request.headers,'x-referer-page')||jsHeader(request.headers,'Referer');
 if(String(page).split('?')[0]!==JSM_PAGE)return null;
 const j=JSON.parse(response.body||'{}');if(p.functionId===JSM_QUERY)jsMedicalTask(j);else jsMedicalData(j);
 const cookie=String(jsHeader(request.headers,'Cookie')||''),parts=cookie.split(';').map(x=>x.trim()).filter(Boolean);
 const direct=jsPair(cookie),login=jsLogin(host.read).login,identity=direct||login;
 // A partial webview Cookie may use the existing login only after the signature
 // account is checked. Ambiguous or conflicting login fields are never merged.
 if(!identity||!direct&&parts.some(x=>x.startsWith('pt_key=')))return null;
 const pins=parts.filter(x=>x.startsWith('pt_pin='));if(pins.length>1||pins.length===1&&pins[0].slice(7)!==identity.pin)return null;
 const bound=host.read(JS_KEYS.bound,null),old=host.read(JSM_KEY,null);
 if(bound?.pin&&bound.pin!==identity.pin||login&&login.pin!==identity.pin||old?.pin&&old.pin!==identity.pin)return null;
 const sig=String(p.h5st||'').split(';');if(sig.length!==10||sig[2]!=='4b818'||sig[5]!=='5.3'||typeof p['x-api-eid-token']!=='string'||!p['x-api-eid-token'])return null;
 const env=decode(sig[7]);if(![identity.pin,decodeURIComponent(identity.pin)].includes(env?.pp?.p1))return null;
 const headers={};for(const k of ['User-Agent','Origin','Referer','x-referer-page','x-rp-client','x-babel-ihub']){const v=jsHeader(request.headers,k);if(v)headers[k]=v;}
 if(!headers['User-Agent'])return null;
 headers.Cookie=identity.cookie+parts.filter(x=>!/^pt_(?:key|pin)=/.test(x)).join(';')+';';
 const at=host.observedAt||Date.now();if(at<Number(old?.capturedAt||0))return null;
 host.write(JSM_KEY,{pin:identity.pin,headers,environment:sig[7],eidToken:p['x-api-eid-token'],capturedAt:at});
 const updated=[JSM_KEY];
 if(direct){
  const previous=host.read(JS_KEYS.login,null);
  if(!previous||at>=Number(previous.capturedAt||0)){
   host.write(JS_KEYS.login,{...direct,headers,capturedAt:at});
   host.write('QL_BRIDGE_CREDENTIAL_V1',{...direct,capturedAt:at,source:'combined-signin'});
   if(!previous||previous.cookie!==direct.cookie)updated.push(JS_KEYS.login);
  }
 }
 if(!bound)host.write(JS_KEYS.bound,{pin:identity.pin});
 return {updated,first:!old};
}

// HAR510: planting activity. Task progress and green bubbles are separate.
const PL_KEY='JD_PLANT_ACTIVITY_ACCOUNT_V2',PL_PREFIX='JD_PLANT_ACTIVITY_V1.',PL_LINK='4HcenxuZM4XiHesOb1HG4g';
const PL_PAGE='https://pro.m.jd.com/mall/active/4Gck3RiwkxFEyA9ztVmQ2zwqjNRr/index.html';
const PL_APPS={plantBeanIndex:'d246a',apStartTaskTime:'acb1e',apDoLimitTimeTask:'ebecc'};
const PL_ENCODING={root:'of7rHGHQ8GlOIyVOF6JQ8G1P5WFW3yVSC61T-bEQGGlQI6ZNHuFT-bVR7qUT',platform:'qbkgHGHQ8GlOIyVOF6JQ8G1P5WFW3yVSC61T-bEQGGlQI6ZNHuFT-bVR7qUT'};
const plClone=o=>JSON.parse(JSON.stringify(o));
const plHeader=(h,k)=>{const keys=Object.keys(h||{}).filter(x=>x.toLowerCase()===k.toLowerCase());return keys.map(x=>String(h[x])).join(k.toLowerCase()==='cookie'?'; ':', ');};
const plCookie=(s,k)=>{const a=String(s||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(k+'='));return a.length===1?a[0].slice(k.length+1):'';};
function plForm(s){const o={};for(const v of String(s||'').split('&')){if(!v)continue;const i=v.indexOf('='),d=x=>decodeURIComponent(x.replace(/\+/g,' ')),k=d(i<0?v:v.slice(0,i));if(Object.prototype.hasOwnProperty.call(o,k)||['__proto__','constructor','prototype'].includes(k))throw Error('种豆请求参数重复');o[k]=d(i<0?'':v.slice(i+1));}return o;}
const plEncode=p=>Object.keys(p).map(k=>encodeURIComponent(k)+'='+encodeURIComponent(p[k])).join('&');
const plAccepted=j=>!!j&&String(j.code)==='0'&&j.success!==false&&j.data?.success!==false;
const plRef=r=>r===PL_PAGE||String(r||'').startsWith(PL_PAGE+'?');
const plText=s=>String(s||'未命名任务').replace(/[\r\n]/g,' ').slice(0,80);
const plId=t=>String(t?.pipeExt?.assignmentId||'');
function plList(d){if(!Array.isArray(d)||d.length>200)throw Error('种豆任务列表结构变化');const seen=new Set();for(const t of d){if(!t||!plId(t)||seen.has(plId(t))||!Number.isInteger(t.taskDoTimes)||t.taskDoTimes<0||!Number.isInteger(t.taskLimitTimes)||t.taskLimitTimes<1||t.taskDoTimes>t.taskLimitTimes||typeof t.taskType!=='string')throw Error('种豆任务状态不完整');seen.add(plId(t));}return d;}
const plFinished=t=>t.taskFinished===true||t.taskDoTimes>=t.taskLimitTimes;
function plCredentialStatus(a){
 const t=a?.templates||{},s=a?.signing||{};
 const parts=[['主页',!!(t.plantBeanIndex&&s.plantBeanIndex?.environment)],['任务列表',!!t['apTaskList:0']],
  ['开始计时',!!(t.apStartTaskTime&&s.apStartTaskTime?.environment)],['提交计时',!!(t.apDoLimitTimeTask&&s.apDoLimitTimeTask?.environment)]];
 return {ready:parts.every(x=>x[1]),missing:parts.filter(x=>!x[1]).map(x=>x[0]),text:parts.map(x=>x[0]+'：'+(x[1]?'有':'缺')).join('；')};
}
function plCaptureResult(host,record,fn,result,updated=false,first=false){
 const s=plCredentialStatus(record),message=result+'；'+s.text,key=PL_KEY+'.capture',old=host.read(key,null);
 host.write(key,{at:host.observedAt||Date.now(),fn,result,status:s});
 return {updated:updated?[PL_KEY]:[],first,plantStatus:message,plantNotify:old?.status?.text!==s.text||old?.result!==result};
}
function plCapture(host,request,response,decode){
 if(request?.method!=='POST'||Number(response?.status)!==200||['X-Lazing-Plant-Run','X-Lazing-Signin-Run','X-Lazing-Farm-Run','X-Lazing-Activity-Run'].some(k=>plHeader(request.headers,k)==='1'))return null;
 const m=String(request.url||'').match(/^(https:\/\/api\.m\.jd\.com\/(?:api|client\.action)?)(?:\?([^#]*))?$/);if(!m)return null;
 const q=plForm(m[2]),p=plForm(request.body);for(const k of Object.keys(p)){if(k in q&&q[k]!==p[k])throw Error('种豆请求参数冲突');q[k]=p[k];}
 const f=q.functionId;if(!['apTaskList',...Object.keys(PL_APPS)].includes(f))return null;
 const b=JSON.parse(q.body||'{}'),platform=f.startsWith('ap'),kind=platform?'platform':'root';
 if(platform&&(b.linkId!==PL_LINK||q.appid!==(f==='apStartTaskTime'?'activity_platform_se':'activities_platform'))||!platform&&(q.appid!=='signed_wh5'||b.monitor_source!=='plant_m_plant_index'))return null;
 if(platform&&!['https://api.m.jd.com/api','https://api.m.jd.com/client.action'].includes(m[1])||!platform&&m[1]!=='https://api.m.jd.com/')return null;
 if(!plRef(plHeader(request.headers,'Referer'))&&!(platform&&plHeader(request.headers,'Referer')==='https://pro.m.jd.com/'))return plCaptureResult(host,host.read(PL_KEY,null),f,'页面来源未通过检查');
 if(f==='apTaskList'&&b.queryType!==0)return null;
 const j=JSON.parse(response.body||'{}');if(!plAccepted(j)&&!(f==='apDoLimitTimeTask'&&String(j.code)==='2031'))return null;if(f==='apTaskList')plList(j.data);if(f==='plantBeanIndex')plRound(j);
 let ck=plHeader(request.headers,'Cookie');const canonical=host.read('JD_SIGNIN_LOGIN_V1',null)||host.read('QL_BRIDGE_CREDENTIAL_V1',null);
 const directPin=plCookie(ck,'pt_pin'),directKey=plCookie(ck,'pt_key');
 // The native webview in HAR492 sends only its page cookie. Reuse a captured
 // canonical login; a signed environment must still match that account below.
 if(!directPin&&!directKey&&canonical?.cookie){ck=canonical.cookie.replace(/;?\s*$/,'; ')+ck;}
 const pin=plCookie(ck,'pt_pin');if(!pin||!plCookie(ck,'pt_key')||!plHeader(request.headers,'User-Agent'))return plCaptureResult(host,host.read(PL_KEY,null),f,'Cookie或设备信息缺失');
 const old=host.read(PL_KEY,null),bound=host.read('JD_SIGNIN_ACCOUNT_V1',null)||host.read('QL_BRIDGE_ACCOUNT_V1',null);
 if(old?.pin&&old.pin!==pin||bound?.pin&&bound.pin!==pin||canonical?.pin&&canonical.pin!==pin)return null;
 const at=host.observedAt||Date.now(),record=old?plClone(old):{pin,templates:{},signing:{}};record.templates=record.templates||{};record.signing=record.signing||{};
 const key=f==='apTaskList'?f+':'+b.queryType:f;if(at<Number(record.templates[key]?.at||0))return null;
 const headers={Cookie:ck};for(const k of ['User-Agent','Referer','Origin','request-from','x-referer-page','x-rp-client']){const v=plHeader(request.headers,k);if(v)headers[k]=v;}
 if(PL_APPS[f]){const parts=String(q.h5st||'').split(';');if(parts.length!==10||parts[2]!==PL_APPS[f]||parts[5]!=='5.3'||parts[9]!==PL_ENCODING[kind])return plCaptureResult(host,old,f,'签名格式未通过检查');if(!q['x-api-eid-token'])return plCaptureResult(host,old,f,'签名设备标识缺失');let env;try{env=decode(parts[7]);}catch(_){return plCaptureResult(host,old,f,'签名环境未通过检查');}if(![pin,decodeURIComponent(pin)].includes(env?.pp?.p1))return null;
  if(at>=Number(record.signing[f]?.at||0))record.signing[f]={environment:parts[7],encoding:parts[9],at,eidToken:q['x-api-eid-token']};
 }
 const params=plClone(q);if(PL_APPS[f])delete params.h5st;delete params.t;delete params.body;
 // Never preserve round IDs, action item IDs or referral data as new actions.
 let base={};if(f==='apTaskList')base={linkId:PL_LINK,queryType:b.queryType,channel:4,...(typeof b.area==='string'?{area:b.area}:{})};
 if(f==='plantBeanIndex')base={wxHeadImgUrl:'',shareUuid:'',channel:String(b.channel||''),plantUpdateV1:'v1',monitor_source:'plant_m_plant_index',version:b.version,busiVersion:b.busiVersion,appType:b.appType};
 record.templates[key]={endpoint:m[1],params,headers,body:base,at};record.updatedAt=Math.max(at,Number(record.updatedAt||0));host.write(PL_KEY,record);
 return plCaptureResult(host,record,f,plCredentialStatus(record).ready?'凭据已齐':'已保存部分凭据',true,!old);
}
function plRound(j){
 const rounds=j?.data?.roundList;
 if(!Array.isArray(rounds))throw Error('种豆主页面结构变化');
 const current=rounds.filter(x=>String(x?.roundState)==='2');
 const r=current[0];
 if(current.length!==1||typeof r.roundId!=='string'||!r.roundId)throw Error('种豆本轮进度不明确');
 return r;
}

const JD_BENEFIT_STORE = 'JD_SUPERMARKET_GIFTS_TEST_V1';
const JD_BENEFIT_API = 'https://api.m.jd.com';
const JD_BENEFIT_MARKET_CODE = 'cn_retail_jdsupermarket';
const JD_BENEFITS = [
 {
  key:'market', name:'京东超市', app:'jd-super-market', signer:'35fa0', client:'m',
  page:'https://pro.m.jd.com/mall/active/3xhqjGH1wMz5FaMgrfYhR22sFvqz/index.html',
  query:'atop_channel_sign_tab', claim:'atop_channel_sign_in'
 },
 {
  key:'card', name:'礼品卡', app:'mygiftcard', signer:'aea58', client:'apple',
  page:'https://o.jd.com/', query:'personalCenterBuyHolderInfo', claim:'personalCenterReceiveHolderEquity'
 },
 {
  key:'gifts', name:'京东好礼', app:'Bigsale', signer:'7f3ea', client:'apple',
  page:'https://pro.m.jd.com/mall/active/fvgEmgFdUtWmm1EwDAobGSX5XME/index.html',
  query:'interact_pre_executor', claim:'interact_executor'
 }
];
const jdBenefitKey = key => JD_BENEFIT_STORE+'.'+key;
const jdBenefitHasKey = (obj,key) => Object.prototype.hasOwnProperty.call(obj,key);
const jdBenefitOnlyKeys = (obj,keys) => Object.keys(obj).length===keys.length && keys.every(k=>jdBenefitHasKey(obj,k));
const jdBenefitCampaignId = v => typeof v==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const jdBenefitNumericId = v => /^(?:[1-9]\d{0,14})$/.test(String(v));
const jdBenefitOpaque = (value,max=4096) => typeof value==='string' && value.length>0 && value.length<=max && !/\s/.test(value);
const jdBenefitStop = text => { throw new JDBenefitStop(text); };
class JDBenefitStop extends Error {}

function jdBenefitLogin(host){
 const item=host.read(JS_KEYS.login,null);
 const pair=jsPair(item?.cookie);
 return pair?.pin===item?.pin ? pair : null;
}

function jdBenefitURL(channel,fn,form){
 if(channel.key==='market')return JD_BENEFIT_API+'/'+fn;
 if(channel.key==='card')return JD_BENEFIT_API+'/api?functionId='+encodeURIComponent(fn);
 return JD_BENEFIT_API+'/?'+jsEncode(form);
}

function jdBenefitScope(channel,role,p,b){
 if(p.appid!==channel.app || p.client!==channel.client || p.functionId!==channel[role])return false;
 if(channel.key==='market'){
  const common=['bizCode','scenario','babelChannel','isJdApp','isWx'];
  if(b.bizCode!==JD_BENEFIT_MARKET_CODE||b.scenario!=='sign'||b.babelChannel!=='ttt9'||b.isJdApp!=='1'||b.isWx!=='0')return false;
  return role==='query'
   ?jdBenefitOnlyKeys(b,[...common,'babelActivityId','source'])&&b.babelActivityId==='01462716'&&b.source==='0'
   :jdBenefitOpaque(b.signToken,256)&&(jdBenefitOnlyKeys(b,[...common,'signToken'])||
     jdBenefitOnlyKeys(b,[...common,'signToken','babelActivityId','channelFollowStatus'])&&
     b.babelActivityId==='01462716'&&b.channelFollowStatus===1);
 }
 if(channel.key==='card'){
  return role==='query'
   ?jdBenefitOnlyKeys(b,['type'])&&b.type==='2'
   :jdBenefitOnlyKeys(b,['ruleId','pid','eid'])&&jdBenefitNumericId(b.ruleId)&&jdBenefitNumericId(b.pid)&&jdBenefitOpaque(b.eid);
 }
 if(p.channelCode!=='gift'||p.loginType!=='2'||p.sceneCode!==(role==='query'?'sign_floor':'sign'))return false;
 return role==='query'?jdBenefitOnlyKeys(b,[]):jdBenefitOnlyKeys(b,['assignmentId','itemId','actionType'])&&
  b.itemId==='1'&&b.actionType===0&&jdBenefitCampaignId(b.assignmentId);
}

function jdBenefitState(channel,json,day){
 const d=json?.data;
 if(channel.key==='market'){
  const floor=d?.floorData;
  const info=floor?.items?.length===1&&floor.items[0]?.signTabInfo;
  if(String(json?.code)!=='0'||json.success!==true||floor?.floorType!=='SIGN_FLOOR'||
   info?.today!==day||![0,1].includes(info?.signStatus))jdBenefitStop('超市签到日历状态待确认');
  if(info.signStatus===0&&!jdBenefitOpaque(info.signToken,256))jdBenefitStop('超市签到日历缺少本次签到凭据');
  return {done:info.signStatus===1,token:info.signToken,channelFollowStatus:info.channelFollowStatus};
 }
 if(channel.key==='card'){
  const info=d?.holderInfo;
  if(json?.code!=='000000'||d?.type!==2||!Array.isArray(info?.equityInfo)||info.equityInfo.length>100)jdBenefitStop('礼品卡权益状态待确认');
  if(!/^V\d{1,2}$/.test(info.holdLevel))jdBenefitStop('持卡等级待确认');
  const grade=Number(info.holdLevel.slice(1));
  const matches=info.equityInfo.filter(r=>r?.type===1&&/^天天(?:抢|领)\d{1,4}京豆$/.test(r.name)&&
   Number.isSafeInteger(r.grade)&&r.grade>=1&&r.grade<=grade&&[0,1,3].includes(r.status));
  const row=matches[0];
  if(matches.length!==1||!jdBenefitNumericId(row.pid)||!jdBenefitNumericId(row.ruleId))jdBenefitStop('未确认唯一可用的每日京豆权益');
  return {done:row.status===1||row.status===3,pid:String(row.pid),ruleId:String(row.ruleId),label:row.name};
 }
 const taskInfo=d?.result?.taskInfo;
 if(json?.code!==0||d?.bizCode!==0||taskInfo?.requestStatusCode!==1||
  !Array.isArray(taskInfo.taskList)||taskInfo.taskList.length>100)jdBenefitStop('京东好礼连签列表待确认');
 const matches=taskInfo.taskList.filter(r=>r?.assignmentType===5&&r.ext?.extraType==='sign');
 if(matches.length!==1)jdBenefitStop('未确认唯一的京东好礼连签');
 const row=matches[0], sign=row.ext.sign;
 const dates=sign?.signList??[];
 if(!jdBenefitCampaignId(row.encryptAssignmentId)||sign?.itemId!=='1'||row.assignmentTimesLimit!==1||
  !Array.isArray(dates)||dates.length>366||dates.some(x=>typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}_\d+(?:\.\d+)?$/.test(x)))jdBenefitStop('京东好礼连签结构已变化');
 const signedToday=dates.some(x=>x.startsWith(day+'_'));
 const identity={assignmentId:row.encryptAssignmentId,itemId:sign.itemId};
 if(signedToday&&sign.status===2&&row.completionFlag===true&&row.completionCnt===1)return {done:true,...identity};
 if(!signedToday&&sign.status===1&&row.completionFlag===false&&row.completionCnt===0&&row.timeStatus===1&&row.canParticipation===true)
  return {done:false,...identity};
 jdBenefitStop('京东好礼今日连签状态待确认');
}

function jdBenefitReward(channel,json,day,action){
 const d=json?.data;
 if(channel.key==='market'){
  if(String(json?.code)!=='0'||json.success!==true||d?.date!==day||d?.signStatus!==1)jdBenefitStop('超市提交结果待确认');
  if(!Array.isArray(d.rewards)||d.rewards.length>20)return '';
  return d.rewards.map(r=>{
   const amount=String(r?.rewardValue);
   if(!/^\d{1,6}(?:\.\d{1,4})?$/.test(amount)||!/^\d{1,5}$/.test(String(r.rewardType)))return '';
   const label=typeof r.rewardDesc==='string'&&/^[\u3400-\u9fff]{1,24}$/.test(r.rewardDesc)?r.rewardDesc:'奖励类型 '+r.rewardType;
   return label+' '+amount;
  }).filter(Boolean).join('、');
 }
 if(channel.key==='card'){
  if(json?.code!=='000000'||d?.success!==true)jdBenefitStop('礼品卡领取结果待确认');
  return action.label||'';
 }
 const result=d?.result?.assignmentResult, info=result?.assignmentInfo;
 if(json?.code!==0||d?.bizCode!==0||result?.subCode!=='0'||info?.encryptAssignmentId!==action.assignmentId||
  info?.assignmentType!==5||info?.completionCnt!==1||!Array.isArray(info.signList)||
  !info.signList.some(x=>typeof x==='string'&&x.startsWith(day+'_')))jdBenefitStop('京东好礼提交结果待确认');
 const beans=result.rewardsInfo?.successRewards?.['3'];
 if(!Array.isArray(beans)||beans.length>20||beans.some(r=>r?.rewardType!==3||!Number.isSafeInteger(r.quantity)||r.quantity<1||r.quantity>10000))return '';
 const count=beans.reduce((sum,r)=>sum+r.quantity,0);
 return count>0?count+' 京豆':'';
}

function jdBenefitCapture(host,crypto,req,res){
 if(req?.method!=='POST'||Number(res?.status)!==200||jsHeader(req.headers,'X-Lazing-Signin-Run'))return null;
 const ref=String(jsHeader(req.headers,'Referer')||'').split('?')[0];
 const channel=JD_BENEFITS.find(c=>c.page===ref);
 if(!channel)return null;
 const [base,query='']=String(req.url||'').split('?');
 if(query.includes('#')||!base.startsWith(JD_BENEFIT_API+'/'))return null;
 const form=jsForm(req.body), urlParams=jsForm(query);
 const p=jsParams(req), role=channel.query===p.functionId?'query':channel.claim===p.functionId?'claim':null;
 if(!role||jdBenefitURL(channel,p.functionId,urlParams).split('?')[0]!==base)return null;
 const body=JSON.parse(p.body||'{}');
 if(!body||Array.isArray(body)||typeof body!=='object'||!jdBenefitScope(channel,role,p,body))return null;
 const refPage=jsHeader(req.headers,'x-referer-page');
 if(channel.key!=='card'&&String(refPage).split('?')[0]!==channel.page)return null;
 const queryKeys=channel.key==='gifts'?['area','clientVersion','client','loginType','t','appid','xAPIClientLanguage','functionId','channelCode','sceneCode']:
  channel.key==='card'?['functionId']:[];
 const formKeys=channel.key==='gifts'?['body','h5st','x-api-eid-token']:
  channel.key==='card'?['cthr','client','clientVersion','t','loginWQBiz','appid','functionId','body','h5st','x-api-eid-token']:
  ['appid','t','functionId','client','uuid','body','h5st','x-api-eid-token'];
 const shortCardQuery=channel.key==='card'&&role==='query'&&
  jdBenefitOnlyKeys(form,formKeys.filter(k=>!['clientVersion','loginWQBiz'].includes(k)));
 if(!jdBenefitOnlyKeys(urlParams,queryKeys)||(!jdBenefitOnlyKeys(form,formKeys)&&!shortCardQuery)||!jdBenefitOpaque(p['x-api-eid-token']))return null;
 const json=JSON.parse(res.body), day=jsDay();
 const state=role==='query'?jdBenefitState(channel,json,day):null;
 if(role==='claim')jdBenefitReward(channel,json,day,body);
 const sig=String(p.h5st).split(';');
 if(sig.length!==10||sig[2]!==channel.signer||sig[5]!=='5.3')return null;
 const env=crypto.decodeEnvironment(sig[7]);
 const rawCookie=String(jsHeader(req.headers,'Cookie')||'');
 const direct=jsPair(rawCookie), shared=jdBenefitLogin(host);
 const pin=env.pp?.p1;
 if(!jdBenefitOpaque(pin,256))return null;
 const pinMatches=value=>pin===value||pin===decodeURIComponent(value);
 const bound=host.read(JS_KEYS.bound,null)?.pin;
 if(direct&&!pinMatches(direct.pin)||shared&&!pinMatches(shared.pin)||bound&&!pinMatches(bound))jdBenefitStop('签到页账号与已有京东账号不一致');
 const pageCookieParts=rawCookie.split(';').map(x=>x.trim()).filter(Boolean);
 const pagePin=pageCookieParts.filter(x=>x.startsWith('pt_pin='));
 if(pagePin.length>1||pagePin.length===1&&!pinMatches(pagePin[0].slice(7)))return null;
 const headers={};
 for(const key of ['User-Agent','Origin','Content-Type','Accept','x-rp-client','x-referer-page','request-from','x-babel-ihub','scenario','bizcode']){
  const value=jsHeader(req.headers,key);
  if(value)headers[key]=value;
 }
 if(!headers['User-Agent']||headers.Origin!==channel.page.split('/').slice(0,3).join('/'))return null;
 headers.Referer=String(jsHeader(req.headers,'Referer'));
 const old=host.read(jdBenefitKey(channel.key),null);
 const capturedAt=host.observedAt||Date.now();
 const profile=old?.pin===pin?old:{pin};
 const pending=channel.key==='card'?profile.pendingClaim:null;
 const oldTime=Math.max(Number(profile[role]?.capturedAt||0),role==='claim'?Number(pending?.snapshot?.capturedAt||0):0);
 if(oldTime>capturedAt)return null;
 const ready=!!(profile.query&&profile.claim);
 const equity=profile.query?.equity;
 const cardClaim=channel.key==='card'&&role==='claim';
 const matchesEquity=(expected,actual)=>expected?.day===actual?.day&&expected?.pid===actual?.pid&&expected?.ruleId===actual?.ruleId;
 const claimEquity=cardClaim?{day,pid:body.pid,ruleId:body.ruleId}:null;
 if(cardClaim&&equity?.day===day&&!matchesEquity(equity,claimEquity))return null;
 const {h5st,'x-api-eid-token':eidToken,...safeForm}=form;
 delete safeForm.body;
 // Rebuild one-time tokens and assignment/benefit IDs from the live query.
 const savedBody=role==='query'?body:channel.key==='market'
  ?Object.fromEntries(Object.entries(body).filter(([k])=>k!=='signToken'))
  :channel.key==='card'?{eid:body.eid}:{};
 const snapshot={
  urlParams, form:safeForm, body:savedBody, eidToken, environment:sig[7], headers, capturedAt,
  cookie:direct?.cookie||'',
  ...(channel.key==='card'&&state?{equity:{day,pid:state.pid,ruleId:state.ruleId}}:{}),
  extraCookie:pageCookieParts.filter(x=>!/^pt_(?:pin|key)=/.test(x)).join(';')
 };
 const next={...profile};
 if(cardClaim&&equity?.day!==day){
  // A successful claim can arrive before the daily equity query. Keep it
  // separate until the account's exact day, PID and rule ID have been verified.
  next.pendingClaim={equity:claimEquity,snapshot};
 }else{
  next[role]=snapshot;
  if(channel.key==='card'){
   if(role==='claim')delete next.pendingClaim;
   else if(pending){
    if(matchesEquity(snapshot.equity,pending.equity)&&pending.snapshot.capturedAt>=Number(next.claim?.capturedAt||0))
     next.claim=pending.snapshot;
    delete next.pendingClaim;
   }
  }
 }
 host.write(jdBenefitKey(channel.key),next);
 return {benefitLabel:channel.name,benefitReady:!ready&&!!(next.query&&next.claim)};
}

async function jsCapture(host,request,response,parsers,decode){
 if((request?.method!=='POST'&&!(request?.method==='GET'&&/[?&]functionId=bom_doInteractiveAssignment(?:&|$)/.test(String(request.url||''))))||Number(response?.status)!==200||jsHeader(request.headers,'X-Lazing-Signin-Run')==='1'||jsHeader(request.headers,'X-Lazing-Farm-Run')==='1'||jsHeader(request.headers,'X-Lazing-Activity-Run')==='1')return null;
 const url=String(request.url||'');
 if(/^https:\/\/api\.m\.jd\.com\/(?:atop_channel_sign_(?:tab|in)$|(?:api)?\?(?:[^#]*&)?functionId=(?:personalCenterBuyHolderInfo|personalCenterReceiveHolderEquity|interact_(?:pre_)?executor)(?:&|$))/.test(url)){
  return jdBenefitCapture(host,{decodeEnvironment:decode},request,response);
 }
 if(url==='https://api.m.jd.com/')return plCapture(host,request,response,decode);
 const jd=/^https:\/\/api\.m\.jd\.com\/(?:api|client\.action)(?:\?[^#]*)?$/.test(url);
 const finance=/^https:\/\/ms\.jr\.jd\.com\/gw2\/generic\/(?:jrSign\/h5\/m\/(?:queryWeekSignMain|queryCashSignSub|dailyCashSignReceive)|legogw\/h5\/m\/getPageInfoDoubleSignInForH5)(?:\?|$)/.test(url);
 const service=/^https:\/\/api\.m\.jd\.com\/\?(?:[^#]*&)?functionId=checkInTask(?:List|Do)(?:&[^#]*)?$/.test(url);
 const added=/^https:\/\/api\.m\.jd\.com\/\?(?:[^#]*&)?functionId=(?:bean_deliverySign_(?:home|sign)|common_(?:task_list|do_task)|qryH5BabelFloors)(?:&[^#]*)?$/.test(url);
 if(added){
  const params=jsParams(request),body=jbBody(params);
  if(['outlet','novelty','babyHall','trialDaily'].some(task=>jbScope(task,params,body)))return jbCapture(host,request,response,decode);
  return null;
 }
 if(!jd&&!finance&&!service)return null;
 const p=jd||service?jsParams(request):{},f=p.functionId,body=jd||service?JSON.parse(p.body||'{}'):{};
 if(jd&&body.linkId===PL_LINK&&['apTaskList','apStartTaskTime','apDoLimitTimeTask'].includes(f))return plCapture(host,request,response,decode);
 if(Object.entries(JB_CONFIG).some(([k,c])=>c.craft?typeof body.craftId==='string'&&jbConfig(k,body)?.craft===body.craftId:[c.query,c.claim].includes(f)))return jbCapture(host,request,response,decode);
 if(body.craftId===JDI_CRAFT||body.pageId===JDI_PAGE)return jsIndexCapture(host,request,response,decode);
 if(f==='start')return null; // Leave the splash rewrite to its own plugin.
 if([JSM_QUERY,JSM_CLAIM].includes(f))return jsMedicalCapture(host,request,response,decode);
 let pair=jsPair(jsHeader(request.headers,'Cookie'));
 // These native webviews omit login cookies in the captured H5 request. Use
 // an existing same-account canonical login; signed environments still bind pin.
 const nativeTask=f==='jxzy_active_task_queryTaskList'&&['69ae8eb86a31c802e19f9f8f','6824629a7c46584759d39b78'].includes(body.craftId);
 const scopedNative=jd&&(jdcPlusQuery(p,body,jsHeader(request.headers,'Referer'))||nativeTask||['jxzy_active_querySign','jxzy_active_drawSign','jxzy_active_queryActive'].includes(f)&&(body.craftId==='69ae8eb86a31c802e19f9f8f'||body.pageId==='2H8G6a7JecjqHH3t1ZWSoJjPtziP')||f==='sh_c_query_task_list'&&p.appid==='hourly-m'&&Object.prototype.hasOwnProperty.call(JC_SCENES,body.scene));
 if(!pair&&scopedNative){
  const login=jsLogin(host.read).login;if(!login)return null;
  pair=jsPair(login.cookie);if(!pair)return null;
  const headers={...request.headers},pageCookie=jsHeader(headers,'Cookie');for(const k of Object.keys(headers))if(k.toLowerCase()==='cookie')delete headers[k];
  headers.Cookie=login.cookie+String(pageCookie||'').split(';').map(x=>x.trim()).filter(x=>x&&!/^pt_(?:pin|key)=/.test(x)).join(';')+';';request={...request,headers};
 }
 if(!pair)return null;
 const existing=jsLogin(host.read);if(existing.pin&&existing.pin!==pair.pin)return {ignored:true};
 let data;try{data=JSON.parse(response.body);}catch(_){return null;}
 const retail=['findBeanSceneNew','bff_rightsCenter_jdInteractTask','bff_rightsCenter_interaction','bff_marketing_interaction'].includes(f);
 const home=['jxzy_active_querySign','jxzy_active_drawSign','jxzy_active_queryActive'].includes(f)&&(body.craftId==='69ae8eb86a31c802e19f9f8f'||body.pageId==='2H8G6a7JecjqHH3t1ZWSoJjPtziP');
 const jx=['jxzy_active_querySign','jxzy_active_drawSign','jxzy_active_queryActive'].includes(f);
 const daily=['startup','logConfig','queryPagePopWindow','babelGetGuideTips'].includes(f);
 const accepted=data?.success!==false&&(data?.code===0||data?.code==='0'||data?.code===200||data?.code==='200'||data?.success===true||retail&&String(data?.code)==='1711000'&&data?.msg==='成功'&&!!data?.rs);
 if(!finance&&!accepted)return null;
 const changed=[],allowed=new Set(['JD_CHECKIN_TEST_ACCOUNT_V1','JXZY_CHECKIN_ACCOUNT_V1','JD_JR_CHECKIN_ACCOUNT_V1','JD_FARM_TASKS_ACCOUNT_V1','JD_HOME_CHECKIN_ACCOUNT_V1']);
 const headers={};for(const k of ['Cookie','User-Agent','Referer','Origin','x-rp-client','wg-sdk-token','x-referer-page','request-from']){const v=jsHeader(request.headers,k);if(v)headers[k]=v;}
 const normalized={...request,headers:{...request.headers}};
 if(jd&&!jsForm(url.split('?')[1]||'').functionId&&f)normalized.url=url+(url.includes('?')?'&':'?')+'functionId='+encodeURIComponent(f);
 const context={$request:normalized,$response:response,$script:{startTime:new Date(host.observedAt||Date.now()).toISOString()},$argument:{capture:true,refreshLogin:true},
  $persistentStore:{read:host.rawRead,write:(v,k)=>{
   if(!allowed.has(k))throw Error('凭据入口写入范围不符');const value=JSON.parse(v);if(value.pin!==pair.pin)throw Error('账号不一致');
   const old=host.rawRead(k),ok=host.rawWrite(v,k);if(!ok)throw Error('本地记录保存失败');if(old!==v)changed.push(k);return ok;
  }},$notification:{post:()=>{}},$httpClient:{post:()=>{throw Error('凭据入口禁止请求');}},console:{log:()=>{}},$done:()=>{}};
 if(retail)parsers.retail(context);else if(home)parsers.home(context);else if(jx)parsers.jxzy(context);else if(finance)parsers.finance(context);
 const activityTask=nativeTask&&jsActivityTaskCapture(host,request,response,decode);if(activityTask)changed.push(body.craftId==='69ae8eb86a31c802e19f9f8f'?'JD_HOME_CHECKIN_ACCOUNT_V1':'JXZY_CHECKIN_ACCOUNT_V1');
 const coupon=f==='sh_c_query_task_list'&&jsCouponCapture(host,request,response,decode);if(coupon)changed.push(JC_KEY);
 let farm=null;if(jd&&!activityTask&&!coupon&&!home&&!retail&&!jx&&!daily)farm=parsers.farm({...host,write:(k,v)=>{if(!allowed.has(k)||v.pin!==pair.pin)throw Error('凭据写入范围不符');host.write(k,v);changed.push(k);},now:()=>Date.now()},normalized,response,decode);
 // Finance keeps its independent Cookie. Only validated retail/native activity
 // traffic may update the generic JD login pair.
 const validSource=daily||farm||changed.some(k=>k!=='JD_JR_CHECKIN_ACCOUNT_V1');
 if(validSource&&accepted&&headers['User-Agent']){
  const old=host.read(JS_KEYS.login,null),at=host.observedAt||Date.now();
  if(!old||at>=Number(old.capturedAt||0)){
   host.write(JS_KEYS.login,{...pair,headers,capturedAt:at});
   // Maintain compatibility with manual activity scripts which already read QL's
   // generic local login key. This does not contact Qinglong or upload anything.
   host.write('QL_BRIDGE_CREDENTIAL_V1',{...pair,capturedAt:at,source:'combined-signin'});
   if(!old||old.cookie!==pair.cookie)changed.push(JS_KEYS.login);
  }
 }
 if(changed.length&&!host.read(JS_KEYS.bound,null))host.write(JS_KEYS.bound,{pin:pair.pin});
 return changed.length?{updated:[...new Set(changed)],first:!existing.pin}:null;
}
if(typeof $request!=='undefined'&&typeof $persistentStore!=='undefined'){
 (async()=>{
  const read=(k,f)=>{const v=$persistentStore.read(k);if(!v)return f;return JSON.parse(v);};
  const write=(k,v)=>{if(!$persistentStore.write(JSON.stringify(v),k))throw Error('本地记录保存失败');};
  try{
   const names={...Object.fromEntries(Object.values(JB_CONFIG).map(c=>[c.key,c.label])),[JSM_KEY]:'看病买药签到',[JDI_KEY]:'京东指数','JD_CHECKIN_TEST_ACCOUNT_V1':'京东签到','JXZY_CHECKIN_ACCOUNT_V1':'京喜','JD_JR_CHECKIN_ACCOUNT_V1':'金融','JD_FARM_TASKS_ACCOUNT_V1':'农场','JD_HOME_CHECKIN_ACCOUNT_V1':'家电家居',[JC_KEY]:'领券中心',[JS_KEYS.extra]:'新增签到',[JS_KEYS.login]:'Cookie'};
   const at=typeof $script!=='undefined'&&Number(new Date($script.startTime));
   const r=await jsCapture({read,write,rawRead:k=>$persistentStore.read(k),rawWrite:(v,k)=>$persistentStore.write(v,k),diagnostic:message=>console.log('[签到凭据] '+message),observedAt:Number.isFinite(at)&&at>0&&at<=Date.now()?at:Date.now()},$request,$response,{retail:runRetailCapture,jxzy:runJxCapture,home:runHomeCapture,finance:runFinanceCapture,farm:farmCapture},farmDecodeEnvironment);
   if(r?.benefitLabel){
    console.log('[京东统一凭据 2026-12-13.1] '+r.benefitLabel+'凭据已更新');
    if(r.benefitReady)$notification.post('京东签到','凭据已齐全',r.benefitLabel);
   }else if(r?.plantStatus){
    console.log('[种豆凭据] '+r.plantStatus);
    if(r.plantNotify)$notification.post('种豆得豆','凭据获取',r.plantStatus);
   }else if(r?.updated?.length){const text=r.updated.map(k=>names[k]||'凭据').join('、');console.log('[京东统一凭据 2026-12-13.1] 已更新：'+text);
    for(const task of ['gear','gearAI','jingzao','phoneHall','medicalDeviceHall','snacksHall','fashion',...JB_SEPARATE_CONTEXT])if(r.updated.includes(JB_CONFIG[task].key)){const p=read(JB_CONFIG[task].key,null),c=jbConfig(task,p?.templates?.query?.body||p?.templates?.claim?.body);console.log('[签到凭据] '+(c?.label||names[JB_CONFIG[task].key])+'：查询'+(p?.templates?.query?'已保存':'缺少')+'，签到参数'+(p?.templates?.claim?'已保存':JB_SEPARATE_CONTEXT.includes(task)&&task!=='hardware'&&!c?.requireObservedClaim&&p?.templates?.query?'可由查询补齐':'待获取')+'，签名'+(c&&!Object.keys(c.apps).length?'无需':p?.signing?'已保存':'待获取'));}
    if(r.updated.includes(JS_KEYS.login)||r.first)$notification.post('京东签到','凭据已更新',text);}
  }catch(_){console.log('[京东统一凭据 2026-12-13.1] 获取未完成，保留原记录');}
  finally{$done({});}
 })();
}

if(typeof module!=="undefined")module.exports={PL_KEY,plCapture,plCredentialStatus,JB_CONFIG,jbConfig,jbBody,jbScope,jbData,jbState,jbReward,jbMd5,jbBodySign,jbCapture,JSM_KEY,JSM_PAGE,jsMedicalCapture,jsIndexCapture,jsIndexBodySign,JDI_KEY,JDI_PAGE,JDI_CRAFT,jsCapture,farmDecodeEnvironment,runRetailCapture,runJxCapture,runHomeCapture,jsCouponCapture,jsActivityTaskCapture,runFinanceCapture,farmCapture};

// Save only browse destinations from activity lists opened by the JD App.
function jdNativeBrowseCapture(request, response, store, now) {
  const host = /^https:\/\/api\.m\.jd\.com\/(?:api|client\.action)?(?:\?([^#]*))?$/;
  const hit = host.exec(request.url || '');
  if (!hit || request.method !== 'POST' || Number(response.status || response.statusCode) !== 200) return;
  const entries = Object.entries(request.headers || {});
  if (entries.some(([name]) => /^x-lazing-(?:plant|farm|activity|signin)-run$/i.test(name))) return;
  const referer = entries.find(([name]) => /^referer$/i.test(name))?.[1] || '';
  const route = /^https:\/\/pro\.m\.jd\.com\/mall\/active\/(42HV4J3Q87B2xFQMJk81PCc1mEs3|4Gck3RiwkxFEyA9ztVmQ2zwqjNRr)\/index\.html(?:\?|$)/.exec(referer);
  if (!route) return;
  const group = route[1].startsWith('42HV') ? 'farm' : 'plant';
  const params = Object.create(null);
  for (const query of [hit[1] || '', request.body || '']) {
    for (const segment of String(query).split('&')) {
      const sep = segment.indexOf('=');
      if (sep < 1) continue;
      const key = segment.slice(0, sep);
      if (['functionId', 'body'].includes(key)) params[key] = decodeURIComponent(segment.slice(sep + 1).replace(/\+/g, ' '));
    }
  }
  const batch = params.functionId === 'apTaskListBatch';
  if (params.functionId !== 'apTaskList' && (!batch || group !== 'farm')) return;
  const input = JSON.parse(params.body || '{}');
  if (input.linkId !== (group === 'farm' ? 'fWWo3YmB983abNOJPR7veg' : '4HcenxuZM4XiHesOb1HG4g')) return;
  if (!batch && Number(input.queryType ?? 0) !== 0) return;
  if (typeof response.body !== 'string' || response.body.length > 4 * 1024 * 1024) return;
  const result = JSON.parse(response.body);
  if (String(result.code) !== '0' || result.success === false) return;
  const rows = batch
    ? (Array.isArray(result.data?.modules) ? result.data.modules.flatMap(m => Number(m?.code) === 0 && Array.isArray(m.tasks) ? m.tasks : []) : null)
    : result.data;
  if (!Array.isArray(rows) || rows.length > 300) return;

  const links = new Map();
  for (const task of rows) {
    if (!task || !['BROWSE_CHANNEL', 'BROWSE_PRODUCT'].includes(task.taskType) || task.taskFinished === true) continue;
    const title = String(task.taskShowTitle || task.taskTitle || '').trim();
    if (!title || /双签|发帖|上传|评论|分享|助力|邀请|浇水|组件|提醒|关注|加购|下单|游戏|直播|视频|小程序|玩AI/.test(title)) continue;
    const remaining = Number(task.taskLimitTimes) - Number(task.taskDoTimes);
    const seconds = Number(task.timeLimitPeriod || 0);
    if (!Number.isInteger(remaining) || remaining <= 0 || !Number.isInteger(seconds) || seconds < 0 || seconds > 15 ||
        !Array.isArray(task.taskItemList)) continue;
    const used = new Set();
    for (const item of task.taskItemList) {
      if (used.size >= remaining) break;
      if (!item || item.taskFinished === true || item.finished === true || item.clickUrl || item.exposalUrl) continue;
      let url = item.itemId;
      if (task.taskType === 'BROWSE_PRODUCT' && /^\d{6,20}$/.test(String(url))) url = 'https://item.m.jd.com/product/' + url + '.html';
      if (typeof url !== 'string' || url.length > 2048 ||
          !/^https:\/\/(?:pro\.m|m|plus\.m|u\.jr|h5\.m|mitem|item\.m|shop\.m|so\.m|lps)\.jd\.com\/[^\x00-\x20\x7f\\]*$/i.test(url) ||
          /[?&](?:redirect(?:Url|_url)?|targetUrl|jumpUrl|callback|returnUrl)=/i.test(url) || used.has(url)) continue;
      used.add(url);
      if (!links.has(url) || links.get(url).seconds < seconds) links.set(url, {title: title.slice(0, 100), url, seconds});
    }
  }
  store.write(JSON.stringify({at:now, links:[...links.values()]}), 'JD_NATIVE_BROWSE_V1.' + group + (batch ? '.batch' : '.main'));
}

if (typeof $request !== 'undefined' && typeof $response !== 'undefined' && typeof $persistentStore !== 'undefined') {
  try { jdNativeBrowseCapture($request, $response, $persistentStore, Date.now()); } catch (_) {}
}
