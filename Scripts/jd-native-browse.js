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
// End capture hook.

function jdNativeBrowseRead(request, argument, store, now, random) {
  const base = 'http://example.com/loon-jd-native-browse/v1/';
  const ready = value => ({response:{status:200,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'},body:JSON.stringify(value)}});
  const stop = message => ready({ok:'no',message});
  const raw = typeof argument === 'object' && argument ? argument.pairing : argument;
  const [key, proof, extra] = String(raw || '').trim().split('|');
  if (extra !== undefined || !/^[a-f0-9]{64}$/.test(key || '') || !/^[a-f0-9]{64}$/.test(proof || '')) return stop('请在 Loon 插件填入配对码。');
  const headers = Object.entries(request.headers || {});
  if (request.method !== 'GET' || headers.some(([name]) => /^(origin|referer)$/i.test(name))) return stop('请通过配套快捷指令读取。');
  if (request.url === base + 'probe') return ready({proof});
  if (request.url !== base + 'pages') return stop('本机入口不匹配。');
  const auth = headers.filter(([name]) => /^x-lazing-jd-browse-key$/i.test(name));
  if (auth.length !== 1 || auth[0][1] !== key) return stop('插件与快捷指令的配对码不一致。');
  const native = url => 'openApp.jdMobile://virtual?params=' + encodeURIComponent(JSON.stringify({category:'jump',des:'m',url}));
  const sources = [
    ['farm', '东东农场', 'https://pro.m.jd.com/mall/active/42HV4J3Q87B2xFQMJk81PCc1mEs3/index.html?babelChannel=ttt6'],
    ['plant', '种豆得豆', 'https://pro.m.jd.com/mall/active/4Gck3RiwkxFEyA9ztVmQ2zwqjNRr/index.html']
  ];
  const pages = [];
  for (const [group, name, origin] of sources) {
    const targets = new Map();
    for (const layer of group === 'farm' ? ['main','batch'] : ['main']) {
      let snapshot;
      try { snapshot = JSON.parse(store.read('JD_NATIVE_BROWSE_V1.' + group + '.' + layer) || 'null'); } catch (_) { continue; }
      if (!snapshot || now - snapshot.at < 0 || now - snapshot.at > 3600000 || !Array.isArray(snapshot.links)) continue;
      for (const item of snapshot.links) {
        if (item && (!targets.has(item.url) || targets.get(item.url).seconds < item.seconds)) targets.set(item.url, item);
      }
    }
    for (const item of targets.values()) {
      const draw = Math.floor(random() * 4995);
      const pause = (10001 + draw + Math.floor(draw / 999)) / 1000;
      const waitSeconds = item.seconds > 0 ? Math.max(pause, item.seconds + 1.125) : pause;
      pages.push({title:name+' · '+item.title,url:native(item.url),returnUrl:native(origin),waitSeconds});
    }
  }
  if (!pages.length) return stop('没有可跳转的任务。请先在京东打开东东农场和种豆得豆的任务列表。');
  return ready({ok:'yes',message:'本轮有 '+pages.length+' 个待访问页面。',pages});
}

if (typeof module !== 'undefined') module.exports = {jdNativeBrowseCapture, jdNativeBrowseRead};
if (typeof $request !== 'undefined' && typeof $persistentStore !== 'undefined') {
  let result = {};
  try {
    result = jdNativeBrowseRead($request, typeof $argument === 'undefined' ? '' : $argument, $persistentStore, Date.now(), Math.random);
  } catch (_) {}
  $done(result);
}
