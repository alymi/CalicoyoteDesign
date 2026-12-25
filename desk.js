/* The studio screen: the developer's side of the portal. It opens only when the backend says the signed-in address is the developer's. */
window.PortalDesk = ({ $, el, call, show, trail, talk, uploader, state, showPics, livePage, drawMail }) => {
  const SAY = { "Received": "New", "In progress": "In progress", "Needs your answer": "Waiting for an answer", "Ready for your review": "Waiting for a yes", "Approved": "Approved: put it live", "Done": "Finished" };
  const WAITING = ["Needs your answer", "Ready for your review"];
  let items = [], clients = [], asks = [], mails = [], job = null, held = {}, timer = 0, loaded = false, armed = 0;
  const before = uploader("beforeFile", "beforeThumb", "jobMsg", 1), after = uploader("afterFile", "afterThumb", "jobMsg", 1);

  async function load() {
    clearTimeout(timer); timer = setTimeout(() => document.hidden ? 0 : load(), 45000);
    if (!loaded) $("deskMsg").textContent = "Loading\u2026";
    try { const r = await call({ action: "board" }); if (!r.ok) throw 0; ({ items, clients, asks } = r); mails = r.messages || []; loaded = true; drawBoard(r.services || []); drawMail(); }
    catch { $("deskMsg").textContent = "Couldn't load. Please try again in a minute."; }
  }
  function drawBoard(services) {
    const row = i => { const li = el("li", WAITING.includes(i.status) || i.status === "Done" ? "" : "ready"), b = el("button"), d = el("div"), s = el("small", "", i.client + " \u00b7 " + (SAY[i.status] || i.status));
      if (/^urgent/i.test(i.when) && i.status !== "Done") s.prepend(el("b", "urgent", "Urgent \u00b7 "));
      d.append(el("b", "", i.title), s); b.append(d, trail(state(i).k)); b.onclick = () => show("job", true, i.id); li.append(b); return li; };
    const fill = (id, list) => { $(id + "List").replaceChildren(...list.map(row)); $(id).hidden = !list.length; }, urgent = i => /^urgent/i.test(i.when);
    const mine = items.filter(i => i.status !== "Done" && !WAITING.includes(i.status)).reverse().sort((a, b) => urgent(b) - urgent(a));
    fill("deskMine", mine); fill("deskWait", items.filter(i => WAITING.includes(i.status))); fill("deskDone", items.filter(i => i.status === "Done").slice(0, 30));
    const newest = c => mails.filter(m => m.client === c.name).at(-1), fresh = c => mails.some(m => m.client === c.name && !m.us && !m.seen), folk = clients.slice().sort((a, b) => fresh(b) - fresh(a) || (newest(b)?.id || "").localeCompare(newest(a)?.id || ""));
    $("deskMail").hidden = !folk.length;
    $("deskMailList").replaceChildren(...folk.map(c => { const li = el("li", fresh(c) ? "ready" : ""), b = el("button"), d = el("div"), m = newest(c);
      d.append(el("b", "", c.name + (c.site ? " (" + c.site + ")" : "")), el("small", "", !m ? "Write to them" : (m.us ? "You: " : fresh(c) ? "New: " : "") + (m.text.length > 70 ? m.text.slice(0, 68) + "\u2026" : m.text))); b.append(d); b.onclick = () => show("mail", true, c.name); li.append(b); return li; }));
    const open = asks.filter(a => ["Asked", "Ready"].includes(a.status));
    $("deskAsks").hidden = !open.length;
    $("deskAskList").replaceChildren(...open.map(a => { const li = el("li", a.status === "Ready" ? "ready" : ""), r = el("div", "row"), d = el("div"), b = el("button", "side", "All set"), live = a.how === "approve" || a.how === "number"; b.type = "button";
      d.append(el("b", "", a.client + ": " + a.service), el("small", "", a.status === "Ready" ? !live ? "They say it's done. Check it worked." : a.number ? "Showing them " + a.number : "They're ready now. Start the sign-in." : "Asked, waiting"));
      b.onclick = async () => { b.disabled = true; try { await call({ action: "finish", id: a.id }); } catch {} load(); }; r.append(d, b); li.append(r);
      if (a.status === "Ready" && live) { const f = el("form", "row"), i = el("input"), go = el("button", "side", "Show number"); i.inputMode = "numeric"; i.maxLength = 3; i.placeholder = "Number, if it shows one"; i.setAttribute("aria-label", "Number to show them"); i.id = "num-" + a.id; i.value = held[a.id] || ""; i.oninput = () => { held[a.id] = i.value; };
        f.onsubmit = async e => { e.preventDefault(); if (!/^\d{1,3}$/.test(i.value.trim())) return i.focus(); go.disabled = true; try { await call({ action: "step", id: a.id, number: i.value.trim() }); held[a.id] = ""; } catch {} load(); }; f.append(i, go); li.append(f); }
      return li; }));
    $("deskMsg").textContent = mine.length ? "" : items.length ? "All caught up." : "No requests yet.";
    const who = $("askWho").value; $("askWho").replaceChildren(...clients.filter(c => c.email).map(c => new Option(c.name))); if (who) $("askWho").value = who;
    $("services").replaceChildren(...services.map(x => new Option(x)));
  }

  function draw(id) {
    const same = job?.id === id; job = items.find(i => i.id === id); if (!job) return false;
    const st = job.status;
    $("jobTitle").textContent = job.title; $("jobState").textContent = SAY[st] || st; $("jobTrail").replaceChildren(trail(state(job).k, true));
    $("jobWho").textContent = job.client + " asked"; $("jobAsk").textContent = job.details; $("jobMeta").textContent = [job.id, job.date, job.type, job.page.split(":")[0], job.when].filter(Boolean).join(" \u00b7 ");
    $("jobPics").replaceChildren(); $("jobPicsBtn").hidden = !(job.pics > 0 || /\(\d+ pictures?\)/.test(job.notes)); $("jobPicsBtn").onclick = showPics($("jobPics"), job.id, "sent", $("jobPicsBtn"));
    const said = talk(job.notes, true); $("jobTalk").replaceChildren(...said); $("jobTalkBox").hidden = !said.length;
    const r = job.review || {}, view = clients.find(c => c.name === job.client)?.views[job.page.split(":")[0]];
    const at = /(\d+)% across, (\d+)px down/.exec(job.page), spot = $("jobSpot"); if (!same) { spot.replaceChildren(); spot.hidden = true; }
    $("jobSpotBtn").hidden = !view || !spot.hidden; $("jobSpotBtn").textContent = at ? "Show the spot they tapped" : "Show the page";
    $("jobSpotBtn").onclick = () => { $("jobSpotBtn").hidden = true; spot.hidden = false; spot.replaceChildren(livePage({ ...view, x: at ? Math.round(at[1] * 3.9) : 0, y: at ? +at[2] : 0 }, spot.clientWidth)); spot.scrollTop = at ? Math.max(0, at[2] * spot.clientWidth / 390 - 200) : 0; };
    if (!same) { $("jobReply").value = ""; $("jobBefore").value = r.before || ""; $("jobAfter").value = r.after || ""; before.clear(); after.clear(); $("jobLive").checked = !!r.url; $("jobShow").open = false; }
    $("jobHave").textContent = r.shots?.length ? "Already saved: " + r.shots.join(" and ") + " picture. A new one replaces it." : ""; $("jobLiveBox").hidden = !view;
    $("jobMsg").textContent = ""; $("jobMsg").className = "msg"; armed = 0; $("jobErase").textContent = "Private details in here? Erase them";
    const B = { work: ["Start working", "In progress"], ask: ["Ask a question", "Needs your answer"], send: ["Send for review", "Ready for your review"], done: ["Mark finished", "Done"], back: ["Take it back", "In progress"], say: ["Send message", null] };
    const which = { "Received": ["work", "send", "ask", "done"], "In progress": ["send", "ask", "done"], "Needs your answer": ["back"], "Ready for your review": ["back"], "Approved": ["done", "back"], "Done": ["back"] }[st] || ["send"];
    $("jobForm").hidden = WAITING.includes(st) || st === "Done";
    $("jobBtns").replaceChildren(...which.map((k, n) => { const b = el("button", "btn" + (n ? " lite" : ""), st === "Done" ? "Open it again" : B[k][0]); b.type = "button"; b.onclick = () => save(k, B[k][1], b); return b; }));
    return true;
  }
  const say = (t, soft) => { $("jobMsg").className = soft ? "msg soft" : "msg"; $("jobMsg").textContent = t; };
  async function save(k, status, b) {
    const reply = $("jobForm").hidden ? "" : $("jobReply").value.trim(), form = !$("jobForm").hidden, was = job.status, id = job.id;
    if (k === "ask" && !reply) { say("Type your question first."); return $("jobReply").focus(); }
    if (k === "done" && was !== "Approved" && !reply) { say("Type a short message first, so they know what was done."); return $("jobReply").focus(); }
    const text = $("jobBefore").value.trim() + $("jobAfter").value.trim(), live = $("jobLive").checked && !$("jobLiveBox").hidden, shown = text || before.list.length || after.list.length || live || job.review;
    if (k === "send" && !reply && !shown) { say("Add a message, or show what changed, so they know what to look at."); return $("jobReply").focus(); }
    [...$("jobBtns").children].forEach(x => { x.disabled = true; }); say("Saving\u2026", true);
    const body = { action: "update", id, was, status }; if (reply) body.reply = reply;
    if (form && shown) {
      const v = clients.find(c => c.name === job.client)?.views[job.page.split(":")[0]], at = /(\d+)% across, (\d+)px down/.exec(job.page), pictures = {};
      if (before.list[0]) pictures.before = before.list[0].small; if (after.list[0]) pictures.after = after.list[0].small;
      body.review = { before: $("jobBefore").value.trim(), after: $("jobAfter").value.trim(), pictures, url: live && v ? v.url : "", h: live && v ? v.h : 0, x: at ? Math.round(at[1] * 3.9) : 0, y: at ? +at[2] : 0 };
    }
    let out = "", soft = true;
    try {
      const r = await call(body);
      if (r.error === "stale") { out = "They just did something on this one. Here is the latest. Your message is still here."; soft = false; }
      else if (!r.ok) throw 0;
      else {
        $("jobReply").value = ""; before.clear(); after.clear();
        out = r.mailed ? "Done. I emailed them." : r.problem === "address" ? "Saved, but this client has no email in the Sheet, so nobody was told." : r.problem ? "Saved, but the email didn't go out. Please tell them yourself." : "Saved."; soft = !r.problem;
      }
      await load(); if (job?.id === id && !$("job").hidden) draw(id);
    } catch { out = "That didn't go through. Nothing you typed was lost. Please try again in a minute."; soft = false; }
    if (job?.id === id) say(out, soft); [...$("jobBtns").children].forEach(x => { x.disabled = false; });
  }
  $("jobForm").addEventListener("submit", e => e.preventDefault());
  $("jobErase").onclick = async () => {
    if (Date.now() - armed > 8000) { armed = Date.now(); $("jobErase").textContent = "Tap again to erase their words and pictures for good"; return; }
    armed = 0; const id = job.id;
    try { const r = await call({ action: "erase", id }); if (!r.ok) throw 0; $("jobBefore").value = $("jobAfter").value = ""; await load(); draw(id); say("Erased here. Please also delete the email about it.", true); }
    catch { say("That didn't go through. Please try again in a minute."); }
  };
  $("askOpen").onclick = () => { const on = $("askForm").hidden; $("askForm").hidden = !on; $("askOpen").setAttribute("aria-expanded", on); };
  $("askForm").addEventListener("submit", async e => {
    e.preventDefault(); const m = $("askFormMsg"); m.className = "msg"; m.textContent = "";
    if (!$("askWho").value) { m.textContent = "Add a client's email in the Sheet first."; return; }
    if (!$("askWhat").value.trim() || !$("askWhy").value.trim()) { m.textContent = "Please fill in the service and why."; return; }
    $("askSend").disabled = true;
    try { const r = await call({ action: "ask", client: $("askWho").value, service: $("askWhat").value, why: $("askWhy").value, how: $("askHowPick").value });
      if (r.ok) { $("askWhat").value = $("askWhy").value = $("askHowPick").value = ""; m.className = "msg soft"; m.textContent = r.how === "request" ? "Asked. Make sure you requested access at that service too." : "Asked. You'll get an email when they're ready."; load(); }
      else m.textContent = r.error === "open" ? "You already asked for that one." : r.error === "busy" ? "That's today's limit for this client." : "That didn't go through."; }
    catch { m.textContent = "That didn't go through. Please try again in a minute."; }
    $("askSend").disabled = false;
  });
  return { load, draw, messages: who => mails.filter(m => m.client === who), stop: () => { clearTimeout(timer); items = []; mails = []; job = null; loaded = false; } };
};
