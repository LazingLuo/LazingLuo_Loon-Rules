// Capture the article IDs from the feed already loaded by Bing.
(function () {
  'use strict';
  const STORAGE_KEY = 'LAZING_BING_NEWS_READER_V1';
  const FEED = /^https:\/\/assets\.msn\.cn\/service\/news\/feed\/pages\/startmhp(?:\?|$)/;
  const BRIDGE = 'http://example.com/loon-bing-news/v1/';
  const APP_ARTICLE = 'sapphire://article?appId=b17b7ca25c5843c794a90bbfda409de3&action=requestNativePage&articleId=';
  const ARTICLE_ID = /^AA[A-Za-z0-9]{5,12}$/;
  const MAX_ITEMS = 50;

  function localDay(time) {
    const date = new Date(time);
    return [date.getFullYear(), date.getMonth(), date.getDate()].join('/');
  }

  function latest(items) {
    return [...items].sort((left, right) => left[1] - right[1]).slice(-MAX_ITEMS);
  }

  function recent(now) {
    let entries;
    try {
      entries = JSON.parse($persistentStore.read(STORAGE_KEY) || '[]');
    } catch (_) {
      return new Map();
    }
    const items = new Map();
    if (!Array.isArray(entries)) return items;
    const today = localDay(now);
    for (const entry of entries) {
      if (!Array.isArray(entry)) continue;
      const [id, time] = entry;
      if (typeof id === 'string' && ARTICLE_ID.test(id) &&
          Number.isFinite(time) && time <= now && localDay(time) === today) {
        items.set(id, time);
      }
    }
    return new Map(latest(items));
  }

  function capture(response, now) {
    if (Number(response.status || response.statusCode) !== 200 ||
        typeof response.body !== 'string' || response.body.length > 8 * 1024 * 1024) return;
    const document = JSON.parse(response.body);
    if (!document || !Array.isArray(document.sections)) return;
    const ids = new Set();
    for (const section of document.sections) {
      if (!section || !Array.isArray(section.cards)) continue;
      for (const card of section.cards) {
        if (card && card.type === 'article' && typeof card.id === 'string' && ARTICLE_ID.test(card.id)) {
          ids.add(card.id);
        }
      }
    }
    if (!ids.size) return;
    const items = recent(now);
    for (const id of ids) items.set(id, now);
    const saved = latest(items);
    if (!$persistentStore.write(JSON.stringify(saved), STORAGE_KEY)) {
      console.log('[Bing 新闻] 本地保存失败');
      return;
    }
    console.log('[Bing 新闻] 本页 ' + ids.size + ' 篇，本机共 ' + saved.length + ' 篇');
  }

  function reply(data) {
    return {response: {status: 200, headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }, body: JSON.stringify(data)}};
  }

  function bridge(request, now) {
    const argument = typeof $argument === 'undefined' ? '' : $argument;
    const pairing = argument && typeof argument === 'object' ? argument.pairing : argument;
    const [key, proof, extra] = String(pairing || '').trim().split('|');
    const deny = message => reply({ok: 'no', message});
    if (extra !== undefined || !/^[0-9a-f]{64}$/.test(key) || !/^[0-9a-f]{64}$/.test(proof || '')) {
      return deny('请使用同一套插件和快捷指令。');
    }
    const headers = Object.entries(request.headers || {});
    const clearing = request.url === BRIDGE + 'clear';
    if (request.method !== (clearing ? 'POST' : 'GET') || headers.some(([name]) => /^(origin|referer)$/i.test(name))) {
      return deny('请通过配套快捷指令操作。');
    }
    if (request.url === BRIDGE + 'probe') return reply({proof, clearSupported: 'yes'});
    const supplied = headers.filter(([name]) => /^x-lazing-bing-key$/i.test(name));
    if (supplied.length !== 1 || supplied[0][1] !== key) return deny('插件和快捷指令的配对不一致。');
    if (clearing) {
      return $persistentStore.write('[]', STORAGE_KEY)
        ? reply({ok: 'yes', message: '本轮结束，Bing 新闻记录已清空。'})
        : deny('本轮已结束，但 Loon 未能清空新闻记录。');
    }
    const articles = [...recent(now).keys()].map(id => {
      // Uniformly pick one of the 4995 non-integer millisecond durations.
      const pick = Math.floor(Math.random() * 4995);
      const waitSeconds = (5001 + pick + Math.floor(pick / 999)) / 1000;
      return {url: APP_ARTICLE + id, waitSeconds};
    });
    if (!articles.length) return deny('还没收集到文章。请在 Bing 首页刷新或下滑，再运行快捷指令。');
    return reply({ok: 'yes', message: '已读取 Bing 新闻列表。', articles});
  }

  let result = {};
  try {
    const now = Date.now();
    if (typeof $request === 'undefined') {
      const action = typeof $argument === 'undefined' ? '' : $argument;
      if (action === 'clear-manual' || action === 'clear-midnight') {
        // A delayed scheduled run preserves any cards captured after midnight.
        const entries = action === 'clear-manual' ? [] : [...recent(now)];
        const saved = $persistentStore.write(JSON.stringify(entries), STORAGE_KEY);
        console.log('[Bing 新闻] ' + (saved
          ? (action === 'clear-manual' ? '记录已清空' : '前一天的记录已清空')
          : '记录清空失败'));
      } else {
        console.log('[Bing 新闻] 本机可打开 ' + recent(now).size + ' 篇普通文章');
      }
    } else if (typeof $response !== 'undefined' && FEED.test($request.url) && $request.method === 'GET') {
      capture($response, now);
    } else if ([BRIDGE + 'probe', BRIDGE + 'articles', BRIDGE + 'clear'].includes($request.url)) {
      result = bridge($request, now);
    }
  } catch (_) {
    console.log('[Bing 新闻] 本次处理失败');
  } finally {
    $done(result);
  }
})();
