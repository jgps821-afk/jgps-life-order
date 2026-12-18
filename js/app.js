/* 中港國小 生活秩序評分系統 — 前端程式（不需修改，設定請改 js/config.js） */
(function () {
  "use strict";
  var CFG = window.LOS_CONFIG, DATA = window.LOS_DATA;
  var DEMO = !CFG.API_URL;
  var ITEMS = {
    "秩序": "學生有禮貌、不邊走邊吃、不亂丟垃圾、走廊通道不奔跑、不說髒話、不大聲喧嘩、或其他。",
    "整潔": "班級走廊無散落物或垃圾、掃具擺放整齊、教室外飲水機上蓋及水盤。",
    "外掃": "外掃區域無散落物或垃圾、掃具擺放整齊、教室外飲水機上蓋及水盤。"
  };
  var ITEM_LABEL = { "秩序": "秩序", "整潔": "整潔（教室）", "外掃": "整潔（外掃區）" };
  var CHOICES = [[2, "大部分做到"], [1, "一半做到"], [0, "少部分做到"]];
  var ZOOMS = [1, 1.5, 2, 3];
  var CN = ["", "一", "二", "三", "四", "五", "六"];

  var $ = function (id) { return document.getElementById(id); };
  var classById = {};
  DATA.classes.forEach(function (c) { classById[c.id] = c; });

  var DEMO_ACCOUNTS = [
    ["admin", "管理員", "管理員", ""],
    ["guard-low", "導護老師（低年級・交通隊指導）", "評分者", "低年級"],
    ["guard-mid", "導護老師（中年級・東門）", "評分者", "中年級"],
    ["guard-high", "導護老師（高年級・西門）", "評分者", "高年級"],
    ["sa1", "學務處 1", "評分者", ""], ["co1", "輔導處 1", "評分者", ""], ["ac1", "教務處 1", "評分者", ""],
    ["ga1", "總務處 1", "評分者", ""], ["principal", "校長", "評分者", ""]
  ];
  var GROUP_CODE = { "低年級": "low", "中年級": "mid", "高年級": "high" };

  var state = {
    token: localStorage.getItem("los_token") || "",
    user: null,        // {account, name, role, group, mustChange}
    week: 1, layer: "room", group: "all", zoom: 0,
    mine: {},          // "班級|項目" -> 分數（目前評分者、目前週次）
    stats: null,       // [[週, 班級, 項目, 總分, 次數], ...]
    range: "week", sheet: null
  };

  /* ---------- 週次 ---------- */
  function weekStart(n) {
    var p = CFG.SEMESTER_START.split("-").map(Number);
    return new Date(p[0], p[1] - 1, p[2] + (n - 1) * 7);
  }
  function md(d) { return (d.getMonth() + 1) + "/" + d.getDate(); }
  function weekLabel(n) {
    var s = weekStart(n), e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 4);
    return "第" + n + "週（" + md(s) + "–" + md(e) + "）";
  }
  function currentWeek() {
    var now = new Date(), t = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var diff = Math.floor((t - weekStart(1)) / 86400000);
    return Math.min(CFG.WEEKS, Math.max(1, Math.floor(diff / 7) + 1));
  }
  function weekMonth(n) { // 以該週星期三所在月份歸月
    var s = weekStart(n); var w = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 2);
    return w.getFullYear() + "-" + (w.getMonth() + 1);
  }

  /* ---------- 資料存取 ---------- */
  function load(key, def) { try { return JSON.parse(localStorage.getItem(key)) || def; } catch (e) { return def; } }
  function demoAccounts() {
    var acc = load("los_demo_acc", null);
    if (!acc) {
      acc = DEMO_ACCOUNTS.map(function (d) { return { account: d[0], name: d[1], role: d[2], group: d[3], status: "啟用", mustChange: false, pw: "1234", lastLogin: "" }; });
      localStorage.setItem("los_demo_acc", JSON.stringify(acc));
    }
    return acc;
  }
  function demoUser(a) { return { account: a.account, name: a.name, role: a.role, group: GROUP_CODE[a.group] || "", mustChange: a.mustChange }; }
  function demoTemp() { return Math.random().toString(36).slice(2, 10); }
  // 示範模式：在這台裝置模擬 Apps Script 的行為
  function demoApi(action, p) {
    var acc = demoAccounts(), rows = load("los_demo", []);
    var saveAcc = function () { localStorage.setItem("los_demo_acc", JSON.stringify(acc)); };
    var find = function (id) { return acc.filter(function (x) { return x.account.toLowerCase() === String(id || "").trim().toLowerCase(); })[0]; };
    if (action === "login") {
      var u = find(p.account);
      if (!u || u.pw !== p.password) return { ok: false, error: "帳號或密碼不正確" };
      if (u.status !== "啟用") return { ok: false, error: "這個帳號已停用，請洽管理員" };
      u.lastLogin = new Date().toLocaleString("zh-TW"); saveAcc();
      return { ok: true, token: "demo:" + u.account, user: demoUser(u) };
    }
    var me = find(String(p.token || "").replace(/^demo:/, ""));
    if (!me || me.status !== "啟用") return { ok: false, error: "login" };
    if (action === "me") return { ok: true, user: demoUser(me) };
    if (action === "changePassword") {
      if (p.oldPassword !== me.pw) return { ok: false, error: "目前的密碼不正確" };
      if (!p.newPassword || p.newPassword.length < 6) return { ok: false, error: "新密碼需要 6 到 40 個字" };
      if (p.newPassword === p.oldPassword) return { ok: false, error: "新密碼不能和舊密碼一樣" };
      me.pw = p.newPassword; me.mustChange = false; saveAcc();
      return { ok: true, token: "demo:" + me.account, user: demoUser(me) };
    }
    if (me.mustChange) return { ok: false, error: "mustChange" };
    if (action === "mine") {
      return { ok: true, rows: rows.filter(function (r) { return r.week == p.week && r.account === me.account; }).map(function (r) { return [r.cls, r.item, r.score]; }) };
    }
    if (action === "save") {
      p.entries.forEach(function (en) {
        rows = rows.filter(function (r) { return !(r.week == p.week && r.account === me.account && r.cls === en.cls && r.item === en.item); });
        rows.push({ week: p.week, account: me.account, rater: me.name, cls: en.cls, item: en.item, score: en.score, note: p.note, ts: Date.now() });
      });
      localStorage.setItem("los_demo", JSON.stringify(rows));
      return { ok: true };
    }
    if (me.role !== "管理員") return { ok: false, error: "只有管理員可以管理帳號" };
    if (action === "adminList") {
      return { ok: true, accounts: acc.map(function (x) { return { account: x.account, name: x.name, role: x.role, group: x.group, status: x.status, mustChange: x.mustChange, hasPassword: true, lastLogin: x.lastLogin }; }) };
    }
    if (action === "adminSave") {
      if (!/^[A-Za-z0-9_\-.]{3,30}$/.test(p.account || "")) return { ok: false, error: "帳號只能用英文、數字和 - _ .，3 到 30 個字" };
      if (!p.name) return { ok: false, error: "請填名稱" };
      if (me.account.toLowerCase() === p.account.toLowerCase() && (p.role !== "管理員" || p.status !== "啟用")) return { ok: false, error: "不能把自己改成非管理員或停用，避免沒有人能管理帳號" };
      var x = find(p.account), temp = null;
      if (x) { if (p.isNew) return { ok: false, error: "這個帳號已經有人用了" }; x.name = p.name; x.role = p.role; x.group = p.group; x.status = p.status; }
      else { temp = demoTemp(); acc.push({ account: p.account, name: p.name, role: p.role, group: p.group, status: p.status, mustChange: true, pw: temp, lastLogin: "" }); }
      saveAcc(); return { ok: true, tempPassword: temp };
    }
    if (action === "adminReset") {
      var y = find(p.account); if (!y) return { ok: false, error: "找不到這個帳號" };
      y.pw = demoTemp(); y.mustChange = true; saveAcc(); return { ok: true, tempPassword: y.pw };
    }
    return { ok: false, error: "不明的動作" };
  }

  // 需要登入的動作都用 POST；token 自動帶上
  function api(action, payload) {
    var body = Object.assign({ action: action, token: state.token }, payload || {});
    var p = DEMO ? Promise.resolve(demoApi(action, body))
      : fetch(CFG.API_URL, { method: "POST", body: JSON.stringify(body) }).then(function (r) { return r.json(); });
    return p.then(function (res) {
      if (!res.ok && res.error === "login" && action !== "login") { logout(true); throw new Error("登入已過期，請重新登入"); }
      if (!res.ok && res.error === "mustChange") { showPwCard(true); throw new Error("請先修改密碼"); }
      if (!res.ok) throw new Error(res.error || "發生錯誤");
      return res;
    }, function () { throw new Error("連不上伺服器，請檢查網路後再試一次"); });
  }
  // 公開的成績統計
  function getStats() {
    if (DEMO) {
      var agg = {};
      load("los_demo", []).forEach(function (r) {
        var k = r.week + "|" + r.cls + "|" + r.item;
        agg[k] = agg[k] || [r.week, r.cls, r.item, 0, 0];
        agg[k][3] += r.score; agg[k][4] += 1;
      });
      return Promise.resolve({ ok: true, rows: Object.keys(agg).map(function (k) { return agg[k]; }) });
    }
    return fetch(CFG.API_URL + "?action=stats").then(function (r) { return r.json(); });
  }

  /* ---------- 共用 ---------- */
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var toastTimer;
  function toast(msg, err) {
    var t = $("toast"); t.textContent = msg; t.className = "toast" + (err ? " err" : ""); t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, err ? 5000 : 2500);
  }
  function itemsFor(c, layer) { return layer === "zone" ? (c.grade >= 3 ? ["外掃"] : []) : ["秩序", "整潔"]; }
  function groupInfo(c) { return CFG.GROUPS[c.group]; }

  /* ---------- 評分頁 ---------- */
  function initControls() {
    var ws = $("week");
    for (var n = 1; n <= CFG.WEEKS; n++) {
      var o = document.createElement("option"); o.value = n; o.textContent = weekLabel(n); ws.appendChild(o);
    }
    state.week = currentWeek(); ws.value = state.week;
    ws.addEventListener("change", function () { state.week = +ws.value; loadMine(); });

    segment("layerSeg", "layer", function (v) { state.layer = v; drawHotspots(); });
    $("groupFilter").addEventListener("change", function (e) { state.group = e.target.value; drawHotspots(); });

    $("findClass").addEventListener("input", function (e) {
      var v = e.target.value.trim();
      if (v.length === 3 && classById[v]) { findClass(v); e.target.value = ""; e.target.blur(); }
    });

    $("zoomIn").onclick = function () { setZoom(state.zoom + 1); };
    $("zoomOut").onclick = function () { setZoom(state.zoom - 1); };
    $("zoomReset").onclick = function () { setZoom(0); };
  }
  function segment(id, key, onChange) {
    var seg = $(id);
    seg.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      Array.prototype.forEach.call(seg.querySelectorAll("button"), function (x) { x.classList.toggle("on", x === b); });
      onChange(b.dataset[key]);
    });
  }
  function setZoom(i) {
    i = Math.max(0, Math.min(ZOOMS.length - 1, i));
    var wrap = $("mapWrap"), inner = $("mapInner");
    var cx = (wrap.scrollLeft + wrap.clientWidth / 2) / inner.offsetWidth;
    var cy = (wrap.scrollTop + wrap.clientHeight / 2) / inner.offsetHeight;
    state.zoom = i; inner.style.width = (ZOOMS[i] * 100) + "%";
    wrap.scrollLeft = cx * inner.offsetWidth - wrap.clientWidth / 2;
    wrap.scrollTop = cy * inner.offsetHeight - wrap.clientHeight / 2;
  }

  function classStatus(c, layer) {
    var items = itemsFor(c, layer), n = 0;
    items.forEach(function (it) { if (state.mine[c.id + "|" + it] !== undefined) n++; });
    return n === 0 ? "" : (n === items.length ? "done" : "part");
  }

  function drawHotspots() {
    var box = $("hotspots"); box.innerHTML = "";
    box.className = "hotspots" + (state.layer === "zone" ? " zone-layer" : "");
    var spots = state.layer === "room"
      ? DATA.classes.map(function (c) { return { c: c.id, rect: c.rect }; })
      : DATA.zones;
    spots.forEach(function (s) {
      var c = classById[s.c]; if (!c) return;
      var b = document.createElement("button");
      b.type = "button";
      b.className = "hs " + classStatus(c, state.layer) + (state.group !== "all" && c.group !== state.group ? " dim" : "");
      b.style.left = s.rect[0] + "%"; b.style.top = s.rect[1] + "%";
      b.style.width = s.rect[2] + "%"; b.style.height = s.rect[3] + "%";
      b.dataset.cls = c.id;
      b.setAttribute("aria-label", c.id + "班" + (state.layer === "room" ? "教室" : "外掃區"));
      b.title = c.id + "班" + (state.layer === "room" ? "（" + c.room + "）" : "外掃區");
      if (classStatus(c, state.layer) === "done") {
        var tag = document.createElement("span"); tag.className = "tag"; tag.textContent = "✓"; b.appendChild(tag);
      }
      b.addEventListener("click", function () { openSheet(c.id, state.layer); });
      if (state.layer === "zone") {
        b.addEventListener("mouseenter", function () { pickSame(c.id, true); });
        b.addEventListener("mouseleave", function () { pickSame(c.id, false); });
      }
      box.appendChild(b);
    });
    updateProgress();
  }
  function pickSame(cls, on) {
    Array.prototype.forEach.call(document.querySelectorAll('.hs[data-cls="' + cls + '"]'), function (x) { x.classList.toggle("pick", on); });
  }
  function updateProgress() {
    var list = DATA.classes.filter(function (c) {
      return (state.group === "all" || c.group === state.group) && itemsFor(c, state.layer).length;
    });
    var done = list.filter(function (c) { return classStatus(c, state.layer) === "done"; }).length;
    $("progress").textContent = state.user
      ? "本週你已評完 " + done + " / " + list.length + " 班（" + (state.layer === "room" ? "教室" : "外掃區") + "）"
      : "請先登入";
  }
  function findClass(id) {
    var c = classById[id];
    if (state.layer === "zone" && c.grade < 3) {
      toast(id + "班沒有外掃區，已切到教室圖層");
      state.layer = "room";
      Array.prototype.forEach.call($("layerSeg").querySelectorAll("button"), function (x) { x.classList.toggle("on", x.dataset.layer === "room"); });
      drawHotspots();
    }
    var el = document.querySelector('.hs[data-cls="' + id + '"]');
    if (el) { el.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" }); pickSame(id, true); setTimeout(function () { pickSame(id, false); }, 1800); }
    openSheet(id, state.layer);
  }

  function loadMine() {
    state.mine = {};
    drawHotspots();
    if (!state.user || state.user.mustChange) return;
    var week = state.week;
    api("mine", { week: week }).then(function (res) {
      if (week !== state.week) return;
      res.rows.forEach(function (r) { state.mine[r[0] + "|" + r[1]] = r[2]; });
      drawHotspots();
    }).catch(function (err) { toast("讀不到你本週的評分紀錄：" + err.message, true); });
  }

  /* ---------- 評分視窗 ---------- */
  function openSheet(id, layer) {
    var c = classById[id];
    if (!state.user) { toast("請先登入", true); return; }
    var items = itemsFor(c, layer);
    if (!items.length) { toast(id + "班沒有外掃區"); return; }
    var g = groupInfo(c);
    state.sheet = { cls: id, items: items, picks: {} };
    $("sheetTitle").textContent = id + "班　" + (layer === "room" ? "教室（" + c.room + "）" : "外掃區");
    $("sheetSub").textContent = CN[c.grade] + "年級・" + g.name + "（導護：" + g.guard + "）・" + weekLabel(state.week) +
      (layer === "zone" ? "\n外掃區：" + c.outdoor : "");
    $("sheetSub").style.whiteSpace = "pre-line";
    var html = "";
    items.forEach(function (it) {
      var was = state.mine[id + "|" + it];
      if (was !== undefined) state.sheet.picks[it] = was;
      html += '<div class="item"><h3>' + esc(ITEM_LABEL[it]) +
        (was !== undefined ? '<span class="was">本週已評 ' + was + " 分，可修改</span>" : "") + "</h3>" +
        '<p class="crit">' + esc(ITEMS[it]) + '</p><div class="choices" data-item="' + esc(it) + '">';
      CHOICES.forEach(function (ch) {
        html += '<button type="button" data-score="' + ch[0] + '"' + (was === ch[0] ? ' class="sel"' : "") +
          "><b>" + ch[0] + "</b>" + ch[1] + "</button>";
      });
      html += "</div></div>";
    });
    $("sheetItems").innerHTML = html;
    $("sheetNote").value = "";
    $("sheetSubmit").disabled = false;
    $("sheet").hidden = false;
  }
  function closeSheet() { $("sheet").hidden = true; state.sheet = null; }
  function initSheet() {
    $("sheetItems").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-score]"); if (!b) return;
      var box = b.parentNode;
      Array.prototype.forEach.call(box.children, function (x) { x.classList.toggle("sel", x === b); });
      state.sheet.picks[box.dataset.item] = +b.dataset.score;
    });
    $("sheetClose").onclick = closeSheet; $("sheetCancel").onclick = closeSheet;
    $("sheet").addEventListener("click", function (e) { if (e.target.id === "sheet") closeSheet(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("sheet").hidden) closeSheet(); });
    $("sheetSubmit").onclick = submitSheet;
  }
  function submitSheet() {
    var s = state.sheet; if (!s) return;
    var entries = s.items.filter(function (it) { return s.picks[it] !== undefined; })
      .map(function (it) { return { cls: s.cls, item: it, score: s.picks[it] }; });
    if (!entries.length) { toast("請至少點選一個分數", true); return; }
    var btn = $("sheetSubmit"); btn.disabled = true; btn.textContent = "送出中…";
    var send = function () { return api("save", { week: state.week, note: $("sheetNote").value.trim(), entries: entries }); };
    send().then(function () {
      entries.forEach(function (en) { state.mine[en.cls + "|" + en.item] = en.score; });
      toast("已送出 " + s.cls + "班：" + entries.map(function (en) { return ITEM_LABEL[en.item] + " " + en.score + " 分"; }).join("、"));
      closeSheet(); drawHotspots(); state.stats = null;
    }).catch(function (err) {
      toast("送出失敗：" + err.message, true);
    }).then(function () { btn.disabled = false; btn.textContent = "送出"; });
  }

  /* ---------- 成績公告 ---------- */
  function initBoard() {
    segment("rangeSeg", "range", function (v) { state.range = v; fillRangePick(); renderBoard(); });
    $("rangePick").addEventListener("change", renderBoard);
    $("gradeFilter").addEventListener("change", renderBoard);
    $("reload").onclick = function () { state.stats = null; loadStats(); };
    $("csv").onclick = downloadCsv;
    var cp = $("classPick");
    DATA.classes.forEach(function (c) { var o = document.createElement("option"); o.value = c.id; o.textContent = c.id + "班"; cp.appendChild(o); });
    cp.addEventListener("change", renderClass);
    fillRangePick();
  }
  function fillRangePick() {
    var p = $("rangePick"); p.innerHTML = "";
    $("rangePickWrap").hidden = state.range === "term";
    if (state.range === "week") {
      for (var n = 1; n <= CFG.WEEKS; n++) { var o = document.createElement("option"); o.value = n; o.textContent = weekLabel(n); p.appendChild(o); }
      p.value = currentWeek();
    } else if (state.range === "month") {
      var seen = {};
      for (var m = 1; m <= CFG.WEEKS; m++) {
        var k = weekMonth(m); if (seen[k]) continue; seen[k] = 1;
        var o2 = document.createElement("option"); o2.value = k; o2.textContent = k.split("-")[1] + "月（" + k.split("-")[0] + "）"; p.appendChild(o2);
      }
      var cur = weekMonth(currentWeek()); if (seen[cur]) p.value = cur;
    }
  }
  function weeksInRange() {
    var all = []; for (var n = 1; n <= CFG.WEEKS; n++) all.push(n);
    if (state.range === "week") return [+$("rangePick").value];
    if (state.range === "month") return all.filter(function (n) { return weekMonth(n) === $("rangePick").value; });
    return all;
  }
  function loadStats() {
    $("rankTable").innerHTML = '<tr><td class="empty">讀取中…</td></tr>';
    return getStats().then(function (res) {
      if (!res.ok) throw new Error(res.error);
      state.stats = res.rows; renderBoard(); renderClass();
    }).catch(function () { $("rankTable").innerHTML = '<tr><td class="empty">暫時讀不到成績，請稍後按「重新整理」。</td></tr>'; });
  }
  function summarize(weeks) {
    var set = {}; weeks.forEach(function (w) { set[w] = 1; });
    var agg = {};
    (state.stats || []).forEach(function (r) {
      if (!set[r[0]]) return;
      var a = agg[r[1]] = agg[r[1]] || {};
      var it = a[r[2]] = a[r[2]] || [0, 0];
      it[0] += Number(r[3]); it[1] += Number(r[4]);
    });
    return DATA.classes.map(function (c) {
      var a = agg[c.id] || {}, avgs = {}, parts = [], cnt = 0;
      ["秩序", "整潔", "外掃"].forEach(function (it) {
        if (a[it] && a[it][1]) { avgs[it] = a[it][0] / a[it][1]; parts.push(avgs[it]); cnt += a[it][1]; }
      });
      var rate = parts.length ? parts.reduce(function (x, y) { return x + y; }, 0) / parts.length / 2 * 100 : null;
      return { c: c, avgs: avgs, rate: rate, count: cnt };
    });
  }
  function f2(v) { return v === undefined || v === null ? "—" : (Math.round(v * 100) / 100).toFixed(2); }
  function pct(v) { return v === null ? "—" : (Math.round(v * 10) / 10).toFixed(1) + "%"; }
  function rankedRows() {
    var gf = $("gradeFilter").value;
    var rows = summarize(weeksInRange()).filter(function (r) { return gf === "all" || String(r.c.grade) === gf; });
    var byGrade = {};
    rows.forEach(function (r) { (byGrade[r.c.grade] = byGrade[r.c.grade] || []).push(r); });
    Object.keys(byGrade).forEach(function (g) {
      var list = byGrade[g].slice().sort(function (a, b) { return (b.rate === null ? -1 : b.rate) - (a.rate === null ? -1 : a.rate) || a.c.id.localeCompare(b.c.id); });
      var rank = 0, prev = null;
      list.forEach(function (r, i) { if (r.rate === null) { r.rank = "—"; return; } if (r.rate !== prev) rank = i + 1; prev = r.rate; r.rank = rank; });
      byGrade[g] = list;
    });
    return byGrade;
  }
  function renderBoard() {
    if (!state.stats) { loadStats(); return; }
    var byGrade = rankedRows();
    var h = '<tr><th>名次</th><th>班級</th><th>秩序</th><th>整潔（教室）</th><th>整潔（外掃）</th><th>得分率</th><th>評分次數</th></tr>';
    Object.keys(byGrade).sort().forEach(function (g) {
      h += '<tr class="gradehead"><td colspan="7">' + CN[g] + "年級</td></tr>";
      byGrade[g].forEach(function (r) {
        h += "<tr><td>" + r.rank + "</td><td>" + r.c.id + "</td><td>" + f2(r.avgs["秩序"]) + "</td><td>" + f2(r.avgs["整潔"]) +
          "</td><td>" + (r.c.grade < 3 ? "—" : f2(r.avgs["外掃"])) + "</td><td><b>" + pct(r.rate) + "</b></td><td>" + r.count + "</td></tr>";
      });
    });
    $("rankTable").innerHTML = h;
  }
  function renderClass() {
    if (!state.stats) return;
    var id = $("classPick").value, c = classById[id];
    var h = '<tr><th class="left">週次</th><th>秩序</th><th>整潔（教室）</th><th>整潔（外掃）</th><th>得分率</th><th>評分次數</th></tr>';
    for (var n = 1; n <= CFG.WEEKS; n++) {
      var r = summarize([n]).filter(function (x) { return x.c.id === id; })[0];
      h += '<tr><td class="left">' + weekLabel(n) + "</td><td>" + f2(r.avgs["秩序"]) + "</td><td>" + f2(r.avgs["整潔"]) + "</td><td>" +
        (c.grade < 3 ? "—" : f2(r.avgs["外掃"])) + "</td><td>" + pct(r.rate) + "</td><td>" + r.count + "</td></tr>";
    }
    var all = []; for (var m = 1; m <= CFG.WEEKS; m++) all.push(m);
    var t = summarize(all).filter(function (x) { return x.c.id === id; })[0];
    h += '<tr class="gradehead"><td>學期合計</td><td>' + f2(t.avgs["秩序"]) + "</td><td>" + f2(t.avgs["整潔"]) + "</td><td>" +
      (c.grade < 3 ? "—" : f2(t.avgs["外掃"])) + "</td><td>" + pct(t.rate) + "</td><td>" + t.count + "</td></tr>";
    $("classTable").innerHTML = h;
  }
  function downloadCsv() {
    if (!state.stats) return;
    var label = state.range === "term" ? "學期" : $("rangePick").selectedOptions[0].textContent;
    var lines = [["區間", "年級", "名次", "班級", "秩序平均", "教室整潔平均", "外掃整潔平均", "得分率(%)", "評分次數"].join(",")];
    var byGrade = rankedRows();
    Object.keys(byGrade).sort().forEach(function (g) {
      byGrade[g].forEach(function (r) {
        lines.push([label, g, r.rank, r.c.id, f2(r.avgs["秩序"]), f2(r.avgs["整潔"]), r.c.grade < 3 ? "" : f2(r.avgs["外掃"]),
          r.rate === null ? "" : (Math.round(r.rate * 10) / 10), r.count].map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(","));
      });
    });
    var blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "生活秩序成績_" + label + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* ---------- 分頁 ---------- */
  function initTabs() {
    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (t) {
      t.addEventListener("click", function () {
        Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (x) { x.classList.toggle("active", x === t); });
        $("tab-score").hidden = t.dataset.tab !== "score";
        $("tab-board").hidden = t.dataset.tab !== "board";
        $("tab-admin").hidden = t.dataset.tab !== "admin";
        if (t.dataset.tab === "admin") loadAccounts();
        if (t.dataset.tab === "board") { if (state.stats) { renderBoard(); renderClass(); } else loadStats(); }
      });
    });
  }

  /* ---------- 登入與密碼 ---------- */
  function showView() {
    var u = state.user;
    $("loginCard").hidden = !!u;
    $("pwCard").hidden = !(u && u.mustChange);
    $("scoreArea").hidden = !(u && !u.mustChange);
    $("adminTab").hidden = !(u && u.role === "管理員" && !u.mustChange);
    if (!u || u.mustChange || u.role !== "管理員") {
      if (!$("tab-admin").hidden) document.querySelector('.tab[data-tab="score"]').click();
    }
    if (u) {
      $("userName").textContent = u.name;
      if (u.group) { state.group = u.group; $("groupFilter").value = u.group; }
    }
  }
  function setSession(res) {
    state.token = res.token; state.user = res.user;
    localStorage.setItem("los_token", res.token);
    showView();
    if (!res.user.mustChange) loadMine();
    else showPwCard(true);
  }
  function logout(expired) {
    state.token = ""; state.user = null; state.mine = {};
    localStorage.removeItem("los_token");
    showView(); drawHotspots();
    if (expired) toast("登入已過期，請重新登入", true);
  }
  function showPwCard(forced) {
    $("pwCard").hidden = false; $("scoreArea").hidden = true; $("loginCard").hidden = true;
    $("pwCancel").hidden = !!forced;
    $("pwHint").textContent = forced ? "第一次登入或密碼剛被重設，請改成只有你知道的密碼。" : "";
    $("pwMsg").hidden = true;
    ["pwOld", "pwNew", "pwNew2"].forEach(function (id) { $(id).value = ""; });
    $("pwOld").focus();
  }
  function initAuth() {
    $("loginForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var btn = $("loginBtn"); btn.disabled = true; btn.textContent = "登入中…"; $("loginMsg").hidden = true;
      api("login", { account: $("loginAccount").value.trim(), password: $("loginPassword").value }).then(function (res) {
        $("loginPassword").value = "";
        setSession(res);
        if (!res.user.mustChange) toast(res.user.name + "，歡迎");
      }).catch(function (err) {
        $("loginMsg").textContent = err.message; $("loginMsg").hidden = false;
      }).then(function () { btn.disabled = false; btn.textContent = "登入"; });
    });
    $("pwForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var msg = $("pwMsg"); msg.hidden = true;
      if ($("pwNew").value !== $("pwNew2").value) { msg.textContent = "兩次輸入的新密碼不一樣"; msg.hidden = false; return; }
      var btn = $("pwBtn"); btn.disabled = true;
      api("changePassword", { oldPassword: $("pwOld").value, newPassword: $("pwNew").value }).then(function (res) {
        setSession(res); toast("密碼已更新");
      }).catch(function (err) { msg.textContent = err.message; msg.hidden = false; })
        .then(function () { btn.disabled = false; });
    });
    $("pwCancel").onclick = function () { showView(); };
    $("changePwBtn").onclick = function () { showPwCard(false); };
    $("logoutBtn").onclick = function () { logout(false); };
  }
  function restoreSession() {
    showView();
    if (!state.token) return;
    api("me").then(function (res) {
      state.user = res.user; showView();
      if (res.user.mustChange) showPwCard(true); else loadMine();
    }).catch(function (err) {
      if (state.token) { $("loginMsg").textContent = err.message; $("loginMsg").hidden = false; }
    });
  }

  /* ---------- 帳號管理 ---------- */
  var accEditing = null;
  function loadAccounts() {
    $("accountTable").innerHTML = '<tr><td class="empty">讀取中…</td></tr>';
    api("adminList").then(function (res) {
      var h = '<tr><th class="left">帳號</th><th class="left">名稱</th><th>角色</th><th>年段</th><th>狀態</th><th>最後登入</th><th>操作</th></tr>';
      res.accounts.forEach(function (a) {
        var off = a.status !== "啟用" ? ' class="off"' : "";
        h += "<tr><td class=\"left\">" + esc(a.account) + '</td><td class="left">' + esc(a.name) + "</td><td>" + esc(a.role) + "</td><td>" +
          esc(a.group || "不限") + "</td><td" + off + ">" + esc(a.status) + (a.mustChange ? "<br><small>待改密碼</small>" : "") + "</td><td>" + esc(a.lastLogin || "—") +
          '</td><td><button class="link" data-edit="' + esc(a.account) + '">編輯</button>　<button class="link" data-reset="' + esc(a.account) + '">重設密碼</button></td></tr>';
      });
      $("accountTable").innerHTML = h;
      state.accounts = res.accounts;
    }).catch(function (err) { $("accountTable").innerHTML = '<tr><td class="empty">' + esc(err.message) + "</td></tr>"; });
  }
  function openAccModal(a) {
    accEditing = a || null;
    $("accTitle").textContent = a ? "編輯帳號" : "新增帳號";
    $("accId").value = a ? a.account : ""; $("accId").disabled = !!a;
    $("accName").value = a ? a.name : "";
    $("accRole").value = a ? a.role : "評分者";
    $("accGroup").value = a ? (a.group || "") : "";
    $("accStatus").value = a ? a.status : "啟用";
    $("accMsg").hidden = true;
    $("accModal").hidden = false;
    (a ? $("accName") : $("accId")).focus();
  }
  function showTemp(account, pw) {
    $("tempWho").textContent = "帳號：" + account;
    $("tempPw").textContent = pw;
    $("tempModal").hidden = false;
  }
  function initAdmin() {
    $("addAccountBtn").onclick = function () { openAccModal(null); };
    $("reloadAccounts").onclick = loadAccounts;
    $("accClose").onclick = $("accCancel").onclick = function () { $("accModal").hidden = true; };
    $("tempOk").onclick = function () { $("tempModal").hidden = true; $("tempPw").textContent = ""; };
    $("accountTable").addEventListener("click", function (e) {
      var ed = e.target.getAttribute("data-edit"), rs = e.target.getAttribute("data-reset");
      if (ed) openAccModal((state.accounts || []).filter(function (a) { return a.account === ed; })[0]);
      if (rs && window.confirm("要重設 " + rs + " 的密碼嗎？舊密碼會立刻失效。")) {
        api("adminReset", { account: rs }).then(function (res) { showTemp(rs, res.tempPassword); loadAccounts(); })
          .catch(function (err) { toast(err.message, true); });
      }
    });
    $("accForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var p = { isNew: !accEditing, account: $("accId").value.trim(), name: $("accName").value.trim(),
        role: $("accRole").value, group: $("accGroup").value, status: $("accStatus").value };
      var btn = $("accSave"); btn.disabled = true;
      api("adminSave", p).then(function (res) {
        $("accModal").hidden = true;
        if (res.tempPassword) showTemp(p.account, res.tempPassword); else toast("已儲存 " + p.account);
        if (state.user && p.account.toLowerCase() === state.user.account.toLowerCase()) { state.user.name = p.name; showView(); }
        loadAccounts();
      }).catch(function (err) { $("accMsg").textContent = err.message; $("accMsg").hidden = false; })
        .then(function () { btn.disabled = false; });
    });
  }

  $("demoBanner").hidden = !DEMO;
  initTabs(); initControls(); initSheet(); initBoard(); initAuth(); initAdmin();
  drawHotspots();
  restoreSession();
})();
