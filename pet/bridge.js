/* 宠物端事件桥：接收学习事件、回执去重、向学习端广播状态快照 */
(function () {
  function sameHost(origin) {
    try { return new URL(origin).hostname === location.hostname; } catch (e) { return false; }
  }
  function send(payload) {
    try {
      if (window.opener && !window.opener.closed) window.opener.postMessage(payload, '*');
    } catch (e) {}
  }
  function broadcast(userId) {
    if (!userId) return;
    const snap = window.PetCore.snapshot(userId);
    if (snap) send({ type: 'pet.state.snapshot', snapshot: snap });
  }
  window.addEventListener('message', function (e) {
    const d = e.data || {};
    if (!sameHost(e.origin)) return;
    if (d.type === 'pet.events' && Array.isArray(d.events)) {
      const ids = [];
      d.events.forEach(function (ev) {
        const r = window.PetCore.applyEvent(ev);
        if (r.ok) ids.push(ev.id);
      });
      try { e.source.postMessage({ type: 'pet.acked', ids: ids }, e.origin); } catch (err) {}
      const uid = d.events.length ? d.events[d.events.length - 1].userId : null;
      broadcast(uid);
      if (window.PetUI && uid) window.PetUI.refresh();
    }
    if (d.type === 'pet.state.request' && d.userId) broadcast(d.userId);
    if (d.type === 'pet.hello' && d.userId) {
      window.PetCore.setLastUser(d.userId);
      if (window.PetUI) window.PetUI.refresh();
      broadcast(d.userId);
    }
  });
  try {
    if (window.opener && !window.opener.closed) window.opener.postMessage({ type: 'pet.ready' }, '*');
  } catch (e) {}
  window.PetBridgeServer = { broadcast: broadcast, send: send, sameHost: sameHost };
})();
