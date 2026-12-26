(() => {
  const result = {};
  try {
    const url = typeof $request === "undefined" ? "" : $request.url;
    const match = /^https:\/\/api\.m\.jd\.com\/(?:api|client\.action)\?(?:[^&#]*&)*functionId=(basicConfig|welcomeHome)(?:&|$)/.exec(url);
    if (!match || typeof $response === "undefined" || Number($response.status ?? $response.statusCode) !== 200) return;
    const ids = url.split("?")[1].split("#")[0].split("&").filter(part => part.startsWith("functionId="));
    if (ids.length !== 1) return;
    const body = $response.body;
    const prefetchKey = "mp-close-ad-pre-req";
    if (typeof body !== "string" || body.length > 2 * 1024 * 1024) return;
    if (!body.includes("degradeSplashAD") && !(match[1] === "basicConfig" && body.includes(prefetchKey))) return;
    const object = x => x !== null && typeof x === "object" && !Array.isArray(x);
    const doc = JSON.parse(body);
    if (!object(doc)) return;
    const source = match[1];
    let nodes = 0, changes = 0, prefetchChanges = 0, decoded = 0;
    const isNamed = (value, name, keys) => keys.some(key => value[key] === name);

    const scopeKeys = ["spaceName", "namespace", "groupName"];
    const configContainers = new Set(["data", "content", "config", "configs", "configData", "configValue", "value"]);
    const hasIntegrityField = value => Object.keys(value).some(key =>
      /^(?:sign|signature|configSign|contentSign|checksum|md5|sha256|digest|contentMd5|contentHash)$/i.test(key) &&
      value[key] != null && value[key] !== "");

    function validate(value, depth) {
      if (++nodes > 20000 || depth > 32) throw Error("limit");
      if (typeof value === "number" && (!Number.isFinite(value) || Number.isInteger(value) && !Number.isSafeInteger(value))) throw Error("precision");
      if (value && typeof value === "object") for (const child of Object.values(value)) validate(child, depth + 1);
    }

    function closePrefetch(value, home, depth) {
      if (depth > 32) throw Error("limit");
      if (Array.isArray(value)) {
        for (const item of value) closePrefetch(item, home, depth + 1);
        return;
      }
      if (!object(value) || hasIntegrityField(value)) return;
      const names = scopeKeys.filter(key => typeof value[key] === "string");
      if (names.length) home = names.every(key => value[key] === "JDApp-home");
      for (const key of Object.keys(value)) {
        const child = value[key];
        if (home && key === prefetchKey) {
          if (child === false) value[key] = true;
          else if (child === 0) value[key] = 1;
          else if (child === "0") value[key] = "1";
          else if (child === "false") value[key] = "true";
          if (value[key] !== child) prefetchChanges++;
        }
        const scoped = home || key === "JDApp-home";
        if (scoped && (key === "JDApp-home" || key === prefetchKey || configContainers.has(key)) &&
            typeof child === "string" && child.includes(prefetchKey) && /^\s*[\[{]/.test(child)) {
          decoded += child.length;
          if (decoded > 2 * 1024 * 1024) throw Error("limit");
          let config;
          try { config = JSON.parse(child); } catch (_) { continue; }
          const before = prefetchChanges;
          validate(config, depth + 1);
          closePrefetch(config, true, depth + 1);
          if (prefetchChanges !== before) value[key] = JSON.stringify(config);
        } else if (child && typeof child === "object") {
          closePrefetch(child, scoped, depth + 1);
        }
      }
    }

    function walk(value, scoped, depth) {
      if (++nodes > 20000 || depth > 32) throw Error("limit");
      if (typeof value === "number" && (!Number.isFinite(value) || Number.isInteger(value) && !Number.isSafeInteger(value))) throw Error("precision");
      if (Array.isArray(value)) {
        value.forEach(child => walk(child, scoped, depth + 1));
        return;
      }
      if (!object(value)) return;
      if (source === "basicConfig") {
        const keys = ["spaceName", "namespace", "groupName"];
        if (keys.some(key => typeof value[key] === "string")) scoped = isNamed(value, "JDApp-home", keys);
      }
      for (const key of Object.keys(value)) {
        const child = value[key];
        if (scoped && key === "extSwitch" && typeof child === "string" && child.includes("degradeSplashAD")) {
          let config;
          try { config = JSON.parse(child); } catch (_) { continue; }
          walk(config, false, depth + 1);
          if (object(config) && typeof config.degradeSplashAD === "string" && config.degradeSplashAD.length) {
            config.degradeSplashAD = "";
            value[key] = JSON.stringify(config);
            changes++;
          }
        } else {
          const next = source === "welcomeHome" ? key === "appConfig" : scoped || key === "JDApp-home";
          walk(child, next, depth + 1);
        }
      }
    }

    walk(doc, false, 0);
    if (source === "basicConfig" && body.includes(prefetchKey)) closePrefetch(doc, false, 0);
    if (changes || prefetchChanges) {
      result.body = JSON.stringify(doc);
      const messages = [];
      if (prefetchChanges) messages.push("已设置 mp-close-ad-pre-req，关闭开屏预请求");
      if (changes) messages.push("已置空 degradeSplashAD，交由京东检查本机设置");
      console.log("[京东开屏] " + source + " · " + messages.join("。"));
      try { $notification.post("京东开屏", source, messages.join("。")); } catch (_) {}
    }
  } catch (_) {
  } finally {
    $done(result);
  }
})();
