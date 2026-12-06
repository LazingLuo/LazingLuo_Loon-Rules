// Intercept only the HTTPS splash online decision request.
(function () {
  const route = /^https:\/\/splash-online-decision\.xiaohongshu\.com(?::443)?\/api\/sns\/v2\/system_service\/splash_online_decision\/?(?:\?|$)/;
  if (!route.test($request.url || "")) {
    $done({});
    return;
  }

  try {
    $notification.post("小红书开屏", "命中在线决策", "Loon 已拦截本次在线决策请求。");
  } catch (_) {
    console.log("[小红书开屏] 已命中在线决策，通知发送失败。");
  }

  $done({ response: { status: 204, headers: { "Cache-Control": "no-store" }, body: "" } });
})();
