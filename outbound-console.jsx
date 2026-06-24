import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Shield, Activity, Users, ListChecks, Target, BarChart3, Settings as SettingsIcon,
  Plus, Send, Copy, Sparkles, Check, X, AlertTriangle, Trash2, Clock,
  RefreshCw, Calendar, TrendingUp, Inbox, ChevronRight
} from "lucide-react";

/* ---------------------------------- palette --------------------------------- */
const C = {
  shell: "#16181d",
  shell2: "#1e2128",
  shellLine: "#2c313b",
  shellMut: "#8b93a1",
  shellTxt: "#e7eaef",
  paper: "#eef0f3",
  card: "#ffffff",
  line: "#e2e6ec",
  ink: "#191c22",
  mut: "#697586",
  accent: "#0f766e",
  accentSoft: "#d8f0ec",
  green: "#15803d",
  greenSoft: "#dcf3e3",
  amber: "#b45309",
  amberSoft: "#fbeccd",
  red: "#c0382b",
  redSoft: "#f7dcd8",
};
const DISPLAY = "'Space Grotesk', system-ui, sans-serif";
const BODY = "'Inter', system-ui, sans-serif";
const MONO = "'IBM Plex Mono', ui-monospace, monospace";

/* --------------------------------- storage ---------------------------------- */
const KEYS = { settings: "od_li_settings", templates: "od_li_templates", prospects: "od_li_prospects" };
async function load(key, fallback) {
  try {
    if (typeof window === "undefined" || !window.storage) return fallback;
    const r = await window.storage.get(key);
    return r && r.value ? JSON.parse(r.value) : fallback;
  } catch { return fallback; }
}
async function save(key, value) {
  try { if (window.storage) await window.storage.set(key, JSON.stringify(value)); } catch (e) { /* ignore */ }
}

/* ---------------------------------- defaults --------------------------------- */
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (iso, n) => { const d = new Date(iso); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const daysAgo = (iso) => Math.round((new Date(today()) - new Date(iso)) / 86400000);

const DEFAULT_SETTINGS = {
  calendarLink: "",
  dailyTarget: 20,
  weeklyCap: 100,
  warmupEnabled: true,
  warmupStart: today(),
  monthlyToolCost: 75,
  setupFee: 1997,
  monthlyFee: 247,
};

const DEFAULT_TEMPLATES = [
  { id: "s1", label: "Connection request", channel: "request", gap: 0,
    body: "Hi [First name], I work with UK SME owners on the operations side, taking the admin and systems load off the founder. Saw your work at [Company] and wanted to connect." },
  { id: "s2", label: "Opener", channel: "message", gap: 1,
    body: "Thanks for connecting, [First name]. No pitch from me. I build operating systems for UK SMEs, the back-office most owners end up holding in their head. What does the admin side look like for you right now, under control or a bit of a drag?" },
  { id: "s3", label: "Value point", channel: "message", gap: 3,
    body: "[First name], quick one. Most owners I speak to lose a day a week to chasing, scheduling and supplier admin. We set up a system so the business runs without the founder doing all of it. Worth a look for [Company], or not a fit right now?" },
  { id: "s4", label: "Offer + CTA", channel: "message", gap: 5,
    body: "Last note from me, [First name]. I put together a short walk-through of how the operating system works for a firm your size. Happy to send the link, or grab 15 minutes here if easier: [calendar link]." },
  { id: "s5", label: "Break-up", channel: "message", gap: 6,
    body: "All good, [First name], I'll leave it there. If the admin load ever gets heavy, my door is open. Strong quarter at [Company]." },
];

const PERSONAS = [
  { id: "owner", name: "SME owner", nav: "UK · headcount 11–200 · Owner / Partner / CXO",
    boolean: '(Founder OR Owner OR "Managing Director" OR CEO OR "Director")' },
  { id: "finance", name: "Finance leader", nav: "UK · headcount 11–200",
    boolean: '("Finance Director" OR "Head of Finance" OR "Financial Controller" OR CFO OR "Finance Manager") NOT (Assistant OR Intern)' },
  { id: "accountant", name: "Accountancy principal", nav: "Industry: Accounting · headcount 2–50",
    boolean: '("Managing Partner" OR Partner OR Principal OR Owner OR Director)' },
];

const STAGES = {
  new: { label: "New", color: C.mut },
  requested: { label: "Requested", color: C.amber },
  accepted: { label: "Accepted", color: C.accent },
  replied: { label: "Replied", color: C.green },
  booked: { label: "Booked", color: C.green },
  declined: { label: "No response", color: C.mut },
};

/* --------------------------------- helpers ----------------------------------- */
function fill(body, p, settings) {
  return (body || "")
    .split("[First name]").join(p.firstName || "[First name]")
    .split("[Company]").join(p.company || "[Company]")
    .split("[calendar link]").join(settings.calendarLink || "[add your calendar link in Settings]");
}
const uid = () => Math.random().toString(36).slice(2, 9);

/* ============================================================================= */
export default function OutboundConsole() {
  const [loaded, setLoaded] = useState(false);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [templates, setTemplates] = useState(DEFAULT_TEMPLATES);
  const [prospects, setProspects] = useState([]);
  const [view, setView] = useState("today");
  const [toast, setToast] = useState(null);

  useEffect(() => {
    (async () => {
      setSettings(await load(KEYS.settings, DEFAULT_SETTINGS));
      setTemplates(await load(KEYS.templates, DEFAULT_TEMPLATES));
      setProspects(await load(KEYS.prospects, []));
      setLoaded(true);
    })();
  }, []);

  useEffect(() => { if (loaded) save(KEYS.settings, settings); }, [settings, loaded]);
  useEffect(() => { if (loaded) save(KEYS.templates, templates); }, [templates, loaded]);
  useEffect(() => { if (loaded) save(KEYS.prospects, prospects); }, [prospects, loaded]);

  const flash = useCallback((msg) => { setToast(msg); setTimeout(() => setToast(null), 1900); }, []);

  /* ---- limit maths ---- */
  const stats = useMemo(() => {
    const actions = prospects.flatMap(p => (p.actions || []).map(a => ({ ...a })));
    const reqToday = actions.filter(a => a.type === "request" && a.at === today()).length;
    const reqWeek = actions.filter(a => a.type === "request" && daysAgo(a.at) <= 6).length;
    const msgToday = actions.filter(a => a.type === "message" && a.at === today()).length;

    const reached = (s) => prospects.filter(p => p._rank >= s).length;
    // rank stages for funnel
    const rank = { new: 0, requested: 1, declined: 1, accepted: 2, replied: 3, booked: 4 };
    prospects.forEach(p => { p._rank = rank[p.stage] ?? 0; });
    const requested = prospects.filter(p => (p.actions || []).some(a => a.type === "request")).length;
    const accepted = prospects.filter(p => ["accepted", "replied", "booked"].includes(p.stage)).length;
    const replied = prospects.filter(p => ["replied", "booked"].includes(p.stage)).length;
    const booked = prospects.filter(p => p.stage === "booked").length;

    const acceptRate = requested ? accepted / requested : 0;
    const replyRate = accepted ? replied / accepted : 0;
    const bookedRate = requested ? booked / requested : 0;

    // warm-up safe daily cap
    let safeDaily = settings.dailyTarget;
    if (settings.warmupEnabled) {
      const w = Math.floor(daysAgo(settings.warmupStart) / 7);
      safeDaily = Math.min(settings.dailyTarget, 10 + 5 * Math.max(0, w));
    }
    const pending = prospects.filter(p => p.stage === "requested");
    const stalePending = pending.filter(p => {
      const r = (p.actions || []).find(a => a.type === "request");
      return r && daysAgo(r.at) >= 21;
    });
    return { reqToday, reqWeek, msgToday, requested, accepted, replied, booked,
      acceptRate, replyRate, bookedRate, safeDaily, pending: pending.length, stalePending };
  }, [prospects, settings]);

  /* ---- queue ---- */
  const stepByGap = useMemo(() => {
    // sequence message steps in order (channel message)
    return templates.filter(t => t.channel === "message");
  }, [templates]);

  const queue = useMemo(() => {
    const reqStep = templates.find(t => t.channel === "request") || templates[0];
    const reqs = prospects.filter(p => p.stage === "new")
      .map(p => ({ p, step: reqStep, kind: "request" }));
    const msgs = prospects.filter(p => p.stage === "accepted")
      .filter(p => (p.nextActionAt || today()) <= today())
      .map(p => {
        const idx = p.stepIndex ?? 0; // index into stepByGap
        const step = stepByGap[idx];
        return step ? { p, step, kind: "message" } : null;
      }).filter(Boolean);
    return { reqs, msgs };
  }, [prospects, templates, stepByGap]);

  /* ---- mutations ---- */
  const update = (id, patch) => setProspects(ps => ps.map(p => p.id === id ? { ...p, ...patch } : p));
  const remove = (id) => setProspects(ps => ps.filter(p => p.id !== id));

  const logSend = (p, kind) => {
    const action = { type: kind, at: today() };
    if (kind === "request") {
      update(p.id, { stage: "requested", actions: [...(p.actions || []), action] });
      flash("Request logged. Mark accepted in Pipeline once they connect.");
    } else {
      const idx = (p.stepIndex ?? 0) + 1;
      const last = idx >= stepByGap.length;
      const next = last ? null : stepByGap[idx];
      update(p.id, {
        actions: [...(p.actions || []), action],
        stepIndex: idx,
        nextActionAt: next ? addDays(today(), next.gap) : null,
      });
      flash(last ? "Sequence complete for this prospect." : "Message logged. Next step scheduled.");
    }
  };

  const setStage = (p, stage) => {
    const patch = { stage };
    if (stage === "accepted" && (p.stepIndex == null)) {
      patch.stepIndex = 0;
      patch.nextActionAt = addDays(today(), stepByGap[0]?.gap ?? 1);
    }
    update(p.id, patch);
  };

  if (!loaded) return <Loading />;

  const nav = [
    { id: "today", label: "Today", icon: ListChecks, badge: queue.reqs.length + queue.msgs.length },
    { id: "pipeline", label: "Pipeline", icon: Users, badge: prospects.length },
    { id: "sequence", label: "Sequence", icon: Send },
    { id: "targeting", label: "Targeting", icon: Target },
    { id: "metrics", label: "Metrics", icon: BarChart3 },
    { id: "settings", label: "Settings", icon: SettingsIcon },
  ];

  return (
    <div style={{ fontFamily: BODY, color: C.ink, background: C.paper, minHeight: "100vh", display: "flex" }}>
      <FontInjector />
      {/* rail */}
      <aside style={S.rail}>
        <div style={{ padding: "20px 18px 16px" }}>
          <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: 2, color: C.accent, textTransform: "uppercase" }}>Operations Director</div>
          <div style={{ fontFamily: DISPLAY, fontSize: 19, fontWeight: 700, color: C.shellTxt, marginTop: 2, lineHeight: 1.1 }}>Outbound Console</div>
        </div>
        <nav style={{ padding: "4px 10px", flex: 1 }}>
          {nav.map(n => {
            const on = view === n.id;
            const Icon = n.icon;
            return (
              <button key={n.id} onClick={() => setView(n.id)} style={{ ...S.navBtn, background: on ? C.shell2 : "transparent", color: on ? C.shellTxt : C.shellMut }}>
                <Icon size={16} strokeWidth={2} />
                <span style={{ flex: 1, textAlign: "left" }}>{n.label}</span>
                {n.badge != null && n.badge > 0 && (
                  <span style={{ fontFamily: MONO, fontSize: 11, color: on ? C.accent : C.shellMut }}>{n.badge}</span>
                )}
              </button>
            );
          })}
        </nav>
        <div style={{ padding: 14, borderTop: `1px solid ${C.shellLine}` }}>
          <SafetyChip stats={stats} weeklyCap={settings.weeklyCap} />
        </div>
      </aside>

      {/* main */}
      <main style={{ flex: 1, minWidth: 0, padding: "26px 30px 60px", maxWidth: 1080 }}>
        {view === "today" && <Today queue={queue} stats={stats} settings={settings} templates={templates}
          onSend={logSend} onStage={setStage} flash={flash} />}
        {view === "pipeline" && <Pipeline prospects={prospects} setProspects={setProspects}
          onStage={setStage} onRemove={remove} stats={stats} flash={flash} />}
        {view === "sequence" && <Sequence templates={templates} setTemplates={setTemplates} settings={settings} flash={flash} />}
        {view === "targeting" && <Targeting flash={flash} />}
        {view === "metrics" && <Metrics stats={stats} settings={settings} />}
        {view === "settings" && <SettingsView settings={settings} setSettings={setSettings}
          flash={flash} reset={() => { setProspects([]); setTemplates(DEFAULT_TEMPLATES); flash("Data cleared."); }} />}
      </main>

      {toast && <div style={S.toast}><Check size={14} /> {toast}</div>}
    </div>
  );
}

/* ================================ Safety hero ================================ */
function SafetyChip({ stats, weeklyCap }) {
  const pct = weeklyCap ? stats.reqWeek / weeklyCap : 0;
  const tone = pct >= 1 ? C.red : pct >= 0.95 ? C.amber : C.green;
  const label = pct >= 1 ? "Weekly cap hit" : pct >= 0.95 ? "Near weekly cap" : "Within limits";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
      <span style={{ width: 9, height: 9, borderRadius: 9, background: tone, boxShadow: `0 0 0 3px ${tone}22` }} />
      <div>
        <div style={{ fontSize: 12, color: C.shellTxt, fontWeight: 600 }}>{label}</div>
        <div style={{ fontFamily: MONO, fontSize: 11, color: C.shellMut }}>{stats.reqWeek}/{weeklyCap} this week</div>
      </div>
    </div>
  );
}

function Ring({ value, max, tone, big, small }) {
  const r = 54, cx = 64, cy = 64, circ = 2 * Math.PI * r;
  const pct = Math.min(1, max ? value / max : 0);
  return (
    <svg width="128" height="128" viewBox="0 0 128 128">
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={C.line} strokeWidth="11" />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={tone} strokeWidth="11" strokeLinecap="round"
        strokeDasharray={`${circ * pct} ${circ}`} transform={`rotate(-90 ${cx} ${cy})`}
        style={{ transition: "stroke-dasharray .5s ease" }} />
      <text x={cx} y={cy - 2} textAnchor="middle" style={{ fontFamily: DISPLAY, fontSize: 30, fontWeight: 700, fill: C.ink }}>{big}</text>
      <text x={cx} y={cy + 18} textAnchor="middle" style={{ fontFamily: MONO, fontSize: 10, fill: C.mut, letterSpacing: 0.5 }}>{small}</text>
    </svg>
  );
}

/* ================================== Today =================================== */
function Today({ queue, stats, settings, templates, onSend, onStage, flash }) {
  const remainingToday = Math.max(0, stats.safeDaily - stats.reqToday);
  const remainingWeek = Math.max(0, settings.weeklyCap - stats.reqWeek);
  const weekPct = stats.reqWeek / settings.weeklyCap;
  const weekTone = weekPct >= 1 ? C.red : weekPct >= 0.95 ? C.amber : C.green;
  const lowAccept = stats.requested >= 15 && stats.acceptRate < 0.3;

  return (
    <div>
      <Header title="Today" sub="Your safe send budget and the queue. Draft, copy, then send by hand on LinkedIn." />

      {/* send budget */}
      <div style={{ ...S.card, display: "flex", gap: 28, alignItems: "center", flexWrap: "wrap" }}>
        <Ring value={stats.reqWeek} max={settings.weeklyCap} tone={weekTone}
          big={remainingWeek} small="LEFT / WEEK" />
        <div style={{ flex: 1, minWidth: 220 }}>
          <Meter label="Today's requests" value={stats.reqToday} cap={stats.safeDaily}
            note={`${remainingToday} left of today's safe cap`} />
          <Meter label="Weekly requests (rolling 7 days)" value={stats.reqWeek} cap={settings.weeklyCap}
            note="100 is LinkedIn's hard cap across every tier" />
          {settings.warmupEnabled && stats.safeDaily < settings.dailyTarget && (
            <div style={{ ...S.inlineNote, color: C.amber, background: C.amberSoft }}>
              <Activity size={13} /> Warm-up active. Today's safe cap is {stats.safeDaily}. Ramps to {settings.dailyTarget} over the next weeks.
            </div>
          )}
        </div>
      </div>

      {/* guards */}
      {(lowAccept || stats.stalePending.length > 0) && (
        <div style={{ display: "grid", gap: 10, marginBottom: 18 }}>
          {lowAccept && (
            <Guard tone="red" icon={AlertTriangle}
              text={`Acceptance rate is ${(stats.acceptRate * 100).toFixed(0)}%, below 30%. Stop sending and tighten targeting first. Low acceptance triggers throttling.`} />
          )}
          {stats.stalePending.length > 0 && (
            <Guard tone="amber" icon={Clock}
              text={`${stats.stalePending.length} request${stats.stalePending.length > 1 ? "s have" : " has"} been pending over 21 days. Withdraw them on LinkedIn to protect your acceptance rate.`} />
          )}
        </div>
      )}

      {/* request queue */}
      <QueueGroup
        heading="Send connection requests"
        count={queue.reqs.length}
        budget={remainingToday}
        empty="No new prospects. Add some in Pipeline."
        items={queue.reqs}
        settings={settings}
        onSend={(p) => onSend(p, "request")}
        flash={flash}
        capReached={remainingToday <= 0}
      />

      {/* message queue */}
      <QueueGroup
        heading="Send follow-up messages"
        count={queue.msgs.length}
        empty="Nothing scheduled. Messages appear here once a prospect accepts and the timing gap passes."
        items={queue.msgs}
        settings={settings}
        onSend={(p) => onSend(p, "message")}
        onReplied={(p) => { onStage(p, "replied"); flash("Marked as replied."); }}
        flash={flash}
      />
    </div>
  );
}

function QueueGroup({ heading, count, budget, empty, items, settings, onSend, onReplied, flash, capReached }) {
  return (
    <section style={{ marginTop: 22 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 10 }}>
        <h3 style={S.h3}>{heading}</h3>
        <span style={{ fontFamily: MONO, fontSize: 12, color: C.mut }}>{count} queued{budget != null ? ` · ${budget} sends left today` : ""}</span>
      </div>
      {items.length === 0 ? (
        <div style={S.emptyBox}><Inbox size={16} color={C.mut} /> {empty}</div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {items.map(({ p, step }) => (
            <ProspectCard key={p.id + step.id} p={p} step={step} settings={settings}
              onSend={() => onSend(p)} onReplied={onReplied ? () => onReplied(p) : null}
              flash={flash} disabled={capReached} />
          ))}
        </div>
      )}
    </section>
  );
}

function ProspectCard({ p, step, settings, onSend, onReplied, flash, disabled }) {
  const [draft, setDraft] = useState(fill(step.body, p, settings));
  const [busy, setBusy] = useState(false);
  useEffect(() => { setDraft(fill(step.body, p, settings)); }, [step.id, p.id]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(draft); flash("Copied. Paste into LinkedIn."); }
    catch { flash("Copy failed. Select the text manually."); }
  };

  const aiDraft = async () => {
    setBusy(true);
    try {
      const persona = PERSONAS.find(x => x.id === p.persona);
      const sys = "You draft LinkedIn outbound messages as Kevin Brittain, founder of Operations Director, a done-for-you operating system for UK SMEs (1,997 pounds setup plus 247 pounds per month). Voice: direct, plain UK English, no fluff, no hype, no emojis, short sentences, one clear ask, low-friction CTA. Never use em dashes. Keep under 400 characters. Personalise to the prospect. Return ONLY the message text with no preamble and no surrounding quotes.";
      const usr = `Step: ${step.label} (${step.channel}).\nBase template: "${step.body}"\nProspect: ${p.firstName} ${p.lastName || ""}, ${p.title || "role unknown"} at ${p.company || "company unknown"}. Segment: ${persona ? persona.name : "unknown"}.${p.notes ? " Notes: " + p.notes : ""}\nCalendar link: ${settings.calendarLink || "(none set)"}\nRewrite the base into a sharp, personalised version in Kevin's voice.`;
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: "claude-sonnet-4-6", max_tokens: 1000,
          system: sys, messages: [{ role: "user", content: usr }] }),
      });
      const data = await res.json();
      const text = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("\n").trim();
      if (text) { setDraft(text.replace(/^["']|["']$/g, "")); flash("Draft ready. Edit before sending."); }
      else flash("No draft returned. Try again.");
    } catch { flash("Draft failed. Check your connection and retry."); }
    setBusy(false);
  };

  return (
    <div style={S.card2}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: 15 }}>{p.firstName} {p.lastName}</div>
          <div style={{ fontSize: 13, color: C.mut }}>{p.title || "—"}{p.company ? ` · ${p.company}` : ""}</div>
        </div>
        <span style={{ ...S.tag, color: C.accent, background: C.accentSoft }}>{step.label}</span>
      </div>

      <textarea value={draft} onChange={e => setDraft(e.target.value)} rows={3} style={S.textarea} />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <span style={{ fontFamily: MONO, fontSize: 11, color: draft.length > 400 ? C.amber : C.mut }}>{draft.length} chars{draft.length > 400 ? " · trim under 400" : ""}</span>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button onClick={aiDraft} disabled={busy} style={S.ghostBtn}>
            <Sparkles size={14} /> {busy ? "Drafting…" : "AI draft"}
          </button>
          <button onClick={copy} style={S.ghostBtn}><Copy size={14} /> Copy</button>
          {onReplied && <button onClick={onReplied} style={S.ghostBtn}><TrendingUp size={14} /> Replied</button>}
          <button onClick={onSend} disabled={disabled} style={{ ...S.primaryBtn, opacity: disabled ? 0.4 : 1, cursor: disabled ? "not-allowed" : "pointer" }}>
            <Check size={14} /> Mark sent
          </button>
        </div>
      </div>
      {disabled && <div style={{ fontSize: 12, color: C.amber, marginTop: 6 }}>Daily safe cap reached. Resume tomorrow.</div>}
    </div>
  );
}

/* ================================= Pipeline ================================= */
function Pipeline({ prospects, setProspects, onStage, onRemove, stats, flash }) {
  const [filter, setFilter] = useState("all");
  const [form, setForm] = useState(null);

  const add = (data) => {
    setProspects(ps => [{ id: uid(), stage: "new", actions: [], addedAt: today(), ...data }, ...ps]);
    flash("Prospect added.");
    setForm(null);
  };
  const list = prospects.filter(p => filter === "all" ? true : p.stage === filter);
  const filters = ["all", "new", "requested", "accepted", "replied", "booked", "declined"];

  return (
    <div>
      <Header title="Pipeline" sub="Every prospect and where they sit. Mark acceptance after you check LinkedIn." />

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {filters.map(f => (
            <button key={f} onClick={() => setFilter(f)} style={{ ...S.pill, ...(filter === f ? { background: C.ink, color: "#fff", borderColor: C.ink } : {}) }}>
              {f === "all" ? "All" : STAGES[f].label}
            </button>
          ))}
        </div>
        <button onClick={() => setForm({})} style={S.primaryBtn}><Plus size={15} /> Add prospect</button>
      </div>

      {form && <AddForm onAdd={add} onCancel={() => setForm(null)} />}

      {list.length === 0 ? (
        <div style={S.emptyBox}><Users size={16} color={C.mut} /> No prospects here yet.</div>
      ) : (
        <div style={{ ...S.card, padding: 0, overflow: "hidden" }}>
          {list.map((p, i) => (
            <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "13px 16px", borderTop: i ? `1px solid ${C.line}` : "none" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{p.firstName} {p.lastName}</div>
                <div style={{ fontSize: 12.5, color: C.mut, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {p.title || "—"}{p.company ? ` · ${p.company}` : ""}{p.persona ? ` · ${PERSONAS.find(x => x.id === p.persona)?.name || ""}` : ""}
                </div>
              </div>
              <StageBadge stage={p.stage} />
              <StageActions p={p} onStage={onStage} flash={flash} />
              <button onClick={() => onRemove(p.id)} style={S.iconBtn} title="Remove"><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StageBadge({ stage }) {
  const s = STAGES[stage] || STAGES.new;
  return <span style={{ ...S.tag, color: s.color, background: s.color + "1a", whiteSpace: "nowrap" }}>{s.label}</span>;
}

function StageActions({ p, onStage, flash }) {
  const opts = {
    requested: [["accepted", "Accepted"], ["declined", "No response"]],
    accepted: [["replied", "Replied"], ["booked", "Booked"]],
    replied: [["booked", "Booked"]],
    new: [],
    booked: [],
    declined: [["new", "Re-queue"]],
  }[p.stage] || [];
  if (!opts.length) return <span style={{ width: 1 }} />;
  return (
    <div style={{ display: "flex", gap: 6 }}>
      {opts.map(([s, label]) => (
        <button key={s} onClick={() => { onStage(p, s); flash(`Moved to ${label}.`); }} style={S.miniBtn}>{label}</button>
      ))}
    </div>
  );
}

function AddForm({ onAdd, onCancel }) {
  const [d, setD] = useState({ firstName: "", lastName: "", title: "", company: "", persona: "owner", profileUrl: "", notes: "" });
  const set = (k, v) => setD({ ...d, [k]: v });
  const submit = () => { if (!d.firstName.trim()) return; onAdd(d); };
  return (
    <div style={{ ...S.card, display: "grid", gap: 10 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <Field label="First name" v={d.firstName} on={v => set("firstName", v)} auto />
        <Field label="Last name" v={d.lastName} on={v => set("lastName", v)} />
        <Field label="Title" v={d.title} on={v => set("title", v)} />
        <Field label="Company" v={d.company} on={v => set("company", v)} />
      </div>
      <div>
        <label style={S.label}>Segment</label>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {PERSONAS.map(x => (
            <button key={x.id} onClick={() => set("persona", x.id)} style={{ ...S.pill, ...(d.persona === x.id ? { background: C.accent, color: "#fff", borderColor: C.accent } : {}) }}>{x.name}</button>
          ))}
        </div>
      </div>
      <Field label="Notes (a specific hook helps the AI draft)" v={d.notes} on={v => set("notes", v)} />
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button onClick={onCancel} style={S.ghostBtn}><X size={14} /> Cancel</button>
        <button onClick={submit} style={S.primaryBtn}><Plus size={14} /> Add</button>
      </div>
    </div>
  );
}

/* ================================= Sequence ================================= */
function Sequence({ templates, setTemplates, settings, flash }) {
  const edit = (id, body) => setTemplates(ts => ts.map(t => t.id === id ? { ...t, body } : t));
  return (
    <div>
      <Header title="Sequence" sub="Five steps, warm-first. These are your defaults. The AI draft personalises each one per prospect." />
      <div style={{ ...S.inlineNote, color: C.accent, background: C.accentSoft, marginBottom: 16 }}>
        <Sparkles size={13} /> Engage with one recent post before sending the request. Warm-first lifts acceptance and keeps "I don't know this person" reports near zero.
      </div>
      <div style={{ display: "grid", gap: 14 }}>
        {templates.map((t, i) => (
          <div key={t.id} style={S.card2}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 8 }}>
              <span style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 18, color: C.accent }}>{String(i + 1).padStart(2, "0")}</span>
              <span style={{ fontWeight: 600 }}>{t.label}</span>
              <span style={{ ...S.tag, color: C.mut, background: C.paper }}>{t.channel === "request" ? "connection request" : `message · day +${t.gap}`}</span>
            </div>
            <textarea value={t.body} onChange={e => edit(t.id, e.target.value)} rows={3} style={S.textarea} />
            <div style={{ fontFamily: MONO, fontSize: 11, color: C.mut }}>
              Tokens: [First name] · [Company] · [calendar link] · {t.body.length} chars
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ================================= Targeting ================================ */
function Targeting({ flash }) {
  const copy = async (txt) => { try { await navigator.clipboard.writeText(txt); flash("Boolean copied."); } catch { flash("Copy failed."); } };
  return (
    <div>
      <Header title="Targeting" sub="Three saved Sales Navigator searches. Build companies with account filters first, then people." />
      <div style={{ display: "grid", gap: 14 }}>
        {PERSONAS.map(x => (
          <div key={x.id} style={S.card2}>
            <div style={{ fontWeight: 600, fontSize: 15 }}>{x.name}</div>
            <div style={{ fontSize: 13, color: C.mut, marginTop: 2 }}>{x.nav}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12, background: C.shell, borderRadius: 8, padding: "10px 12px" }}>
              <code style={{ fontFamily: MONO, fontSize: 12.5, color: C.shellTxt, flex: 1, wordBreak: "break-word" }}>{x.boolean}</code>
              <button onClick={() => copy(x.boolean)} style={{ ...S.ghostBtn, borderColor: C.shellLine, color: C.shellTxt, background: "transparent" }}><Copy size={13} /></button>
            </div>
          </div>
        ))}
      </div>
      <div style={{ ...S.inlineNote, color: C.mut, background: C.card, border: `1px solid ${C.line}`, marginTop: 16 }}>
        Use straight quotes only. Add the "Posted on LinkedIn" and "Changed jobs in 90 days" spotlights to prioritise active, in-market prospects.
      </div>
    </div>
  );
}

/* ================================== Metrics ================================= */
function Metrics({ stats, settings }) {
  const costPerCall = stats.booked ? settings.monthlyToolCost / stats.booked : null;
  const ltv = settings.setupFee + settings.monthlyFee * 12;
  const funnel = [
    { label: "Requests sent", value: stats.requested, tone: C.ink },
    { label: "Accepted", value: stats.accepted, tone: C.accent },
    { label: "Replied", value: stats.replied, tone: C.green },
    { label: "Calls booked", value: stats.booked, tone: C.green },
  ];
  const maxV = Math.max(1, ...funnel.map(f => f.value));
  return (
    <div>
      <Header title="Metrics" sub="Your funnel against 2026 B2B benchmarks. Fix the weakest stage before adding volume." />

      <div style={{ ...S.card }}>
        <h3 style={{ ...S.h3, marginBottom: 14 }}>Funnel</h3>
        <div style={{ display: "grid", gap: 12 }}>
          {funnel.map(f => (
            <div key={f.label} style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <span style={{ width: 110, fontSize: 13, color: C.mut }}>{f.label}</span>
              <div style={{ flex: 1, height: 28, background: C.paper, borderRadius: 6, overflow: "hidden" }}>
                <div style={{ width: `${(f.value / maxV) * 100}%`, height: "100%", background: f.tone, minWidth: f.value ? 3 : 0, transition: "width .4s" }} />
              </div>
              <span style={{ fontFamily: MONO, fontSize: 15, fontWeight: 600, width: 36, textAlign: "right" }}>{f.value}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 14, marginTop: 16 }}>
        <RateCard label="Acceptance rate" value={stats.acceptRate} bench={[0.30, 0.35]} good="35%+ target" />
        <RateCard label="Reply rate (of accepted)" value={stats.replyRate} bench={[0.15, 0.25]} good="15–25% range" />
        <RateCard label="Booked rate (of sends)" value={stats.bookedRate} bench={[0.01, 0.02]} good="1–3% range" />
        <div style={S.statCard}>
          <div style={S.statLabel}>Cost per booked call</div>
          <div style={{ fontFamily: DISPLAY, fontSize: 30, fontWeight: 700 }}>{costPerCall != null ? `£${costPerCall.toFixed(0)}` : "—"}</div>
          <div style={{ fontSize: 12, color: C.mut }}>tool cost only · one client LTV ≈ £{ltv.toLocaleString()}</div>
        </div>
      </div>
    </div>
  );
}

function RateCard({ label, value, bench, good }) {
  const [warn, ok] = bench;
  const tone = value >= ok ? C.green : value >= warn ? C.amber : C.red;
  const hasData = value > 0;
  return (
    <div style={S.statCard}>
      <div style={S.statLabel}>{label}</div>
      <div style={{ fontFamily: DISPLAY, fontSize: 30, fontWeight: 700, color: hasData ? tone : C.mut }}>{hasData ? `${(value * 100).toFixed(0)}%` : "—"}</div>
      <div style={{ fontSize: 12, color: C.mut }}>{good}</div>
    </div>
  );
}

/* ================================= Settings ================================= */
function SettingsView({ settings, setSettings, flash, reset }) {
  const set = (k, v) => setSettings(s => ({ ...s, [k]: v }));
  return (
    <div>
      <Header title="Settings" sub="Limits, calendar link and the numbers behind cost per call." />
      <div style={{ ...S.card, display: "grid", gap: 16 }}>
        <Field label="Calendar booking link (used in Step 4)" v={settings.calendarLink} on={v => set("calendarLink", v)} placeholder="https://…" />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          <NumField label="Daily safe cap" v={settings.dailyTarget} on={v => set("dailyTarget", v)} hint="15–20 recommended" />
          <NumField label="Weekly cap" v={settings.weeklyCap} on={v => set("weeklyCap", v)} hint="100 is LinkedIn's ceiling" />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button onClick={() => set("warmupEnabled", !settings.warmupEnabled)} style={{ ...S.pill, ...(settings.warmupEnabled ? { background: C.accent, color: "#fff", borderColor: C.accent } : {}) }}>
            {settings.warmupEnabled ? "Warm-up on" : "Warm-up off"}
          </button>
          {settings.warmupEnabled && (
            <Field label="Warm-up start date" v={settings.warmupStart} on={v => set("warmupStart", v)} type="date" />
          )}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
          <NumField label="Tool cost / month (£)" v={settings.monthlyToolCost} on={v => set("monthlyToolCost", v)} />
          <NumField label="Setup fee (£)" v={settings.setupFee} on={v => set("setupFee", v)} />
          <NumField label="Monthly fee (£)" v={settings.monthlyFee} on={v => set("monthlyFee", v)} />
        </div>
      </div>
      <div style={{ ...S.card2, marginTop: 16, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <div style={{ fontWeight: 600 }}>Clear all data</div>
          <div style={{ fontSize: 13, color: C.mut }}>Removes every prospect and resets the sequence.</div>
        </div>
        <button onClick={reset} style={{ ...S.ghostBtn, color: C.red, borderColor: C.redSoft }}><RefreshCw size={14} /> Reset</button>
      </div>
    </div>
  );
}

/* ================================= shared UI ================================= */
function Header({ title, sub }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <h2 style={{ fontFamily: DISPLAY, fontSize: 26, fontWeight: 700, margin: 0, letterSpacing: -0.4 }}>{title}</h2>
      <p style={{ color: C.mut, fontSize: 14, margin: "4px 0 0", maxWidth: 640 }}>{sub}</p>
    </div>
  );
}
function Meter({ label, value, cap, note }) {
  const pct = Math.min(1, cap ? value / cap : 0);
  const tone = pct >= 1 ? C.red : pct >= 0.9 ? C.amber : C.accent;
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
        <span style={{ fontSize: 13, fontWeight: 500 }}>{label}</span>
        <span style={{ fontFamily: MONO, fontSize: 13, color: tone }}>{value}/{cap}</span>
      </div>
      <div style={{ height: 8, background: C.paper, borderRadius: 6, overflow: "hidden" }}>
        <div style={{ width: `${pct * 100}%`, height: "100%", background: tone, transition: "width .4s" }} />
      </div>
      {note && <div style={{ fontSize: 11.5, color: C.mut, marginTop: 4 }}>{note}</div>}
    </div>
  );
}
function Guard({ tone, icon: Icon, text }) {
  const map = { red: [C.red, C.redSoft], amber: [C.amber, C.amberSoft] };
  const [c, bg] = map[tone];
  return <div style={{ display: "flex", gap: 9, alignItems: "flex-start", padding: "11px 14px", borderRadius: 9, background: bg, color: c, fontSize: 13, fontWeight: 500 }}><Icon size={16} style={{ flexShrink: 0, marginTop: 1 }} /> {text}</div>;
}
function Field({ label, v, on, placeholder, type = "text", auto }) {
  return (
    <div>
      <label style={S.label}>{label}</label>
      <input autoFocus={auto} type={type} value={v} placeholder={placeholder} onChange={e => on(e.target.value)} style={S.input} />
    </div>
  );
}
function NumField({ label, v, on, hint }) {
  return (
    <div>
      <label style={S.label}>{label}</label>
      <input type="number" value={v} onChange={e => on(Number(e.target.value))} style={S.input} />
      {hint && <div style={{ fontSize: 11, color: C.mut, marginTop: 3 }}>{hint}</div>}
    </div>
  );
}
function Loading() {
  return <div style={{ fontFamily: BODY, display: "flex", height: "100vh", alignItems: "center", justifyContent: "center", color: C.mut, background: C.paper }}>
    <FontInjector /><RefreshCw size={18} className="spin" /> &nbsp;Loading console…
  </div>;
}
function FontInjector() {
  useEffect(() => {
    const id = "od-fonts";
    if (document.getElementById(id)) return;
    const l = document.createElement("link");
    l.id = id; l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap";
    document.head.appendChild(l);
    const st = document.createElement("style");
    st.textContent = "*{box-sizing:border-box}textarea,input,button{font-family:inherit}.spin{animation:spin 1s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}";
    document.head.appendChild(st);
  }, []);
  return null;
}

/* ---------------------------------- styles ----------------------------------- */
const S = {
  rail: { width: 232, flexShrink: 0, background: C.shell, color: C.shellTxt, display: "flex", flexDirection: "column", position: "sticky", top: 0, height: "100vh" },
  navBtn: { display: "flex", alignItems: "center", gap: 11, width: "100%", border: "none", borderRadius: 8, padding: "9px 11px", fontSize: 14, fontWeight: 500, cursor: "pointer", marginBottom: 2 },
  card: { background: C.card, border: `1px solid ${C.line}`, borderRadius: 14, padding: 22, marginBottom: 0 },
  card2: { background: C.card, border: `1px solid ${C.line}`, borderRadius: 12, padding: 16 },
  h3: { fontFamily: DISPLAY, fontSize: 16, fontWeight: 700, margin: 0 },
  textarea: { width: "100%", border: `1px solid ${C.line}`, borderRadius: 9, padding: "10px 12px", fontSize: 13.5, lineHeight: 1.5, resize: "vertical", color: C.ink, margin: "10px 0 8px", outline: "none", background: "#fcfcfd" },
  input: { width: "100%", border: `1px solid ${C.line}`, borderRadius: 9, padding: "9px 11px", fontSize: 14, color: C.ink, outline: "none", background: "#fcfcfd" },
  label: { display: "block", fontSize: 12, fontWeight: 600, color: C.mut, marginBottom: 5 },
  primaryBtn: { display: "inline-flex", alignItems: "center", gap: 6, background: C.accent, color: "#fff", border: "none", borderRadius: 9, padding: "9px 14px", fontSize: 13.5, fontWeight: 600, cursor: "pointer" },
  ghostBtn: { display: "inline-flex", alignItems: "center", gap: 6, background: C.card, color: C.ink, border: `1px solid ${C.line}`, borderRadius: 9, padding: "8px 12px", fontSize: 13, fontWeight: 500, cursor: "pointer" },
  miniBtn: { background: C.paper, border: `1px solid ${C.line}`, borderRadius: 7, padding: "5px 9px", fontSize: 12, fontWeight: 500, cursor: "pointer", color: C.ink },
  iconBtn: { background: "transparent", border: "none", color: C.mut, cursor: "pointer", padding: 5, display: "flex" },
  pill: { background: C.card, border: `1px solid ${C.line}`, borderRadius: 20, padding: "6px 13px", fontSize: 13, fontWeight: 500, cursor: "pointer", color: C.ink },
  tag: { fontSize: 11.5, fontWeight: 600, padding: "3px 9px", borderRadius: 20 },
  emptyBox: { display: "flex", alignItems: "center", gap: 9, padding: "20px 18px", border: `1px dashed ${C.line}`, borderRadius: 12, color: C.mut, fontSize: 14, background: C.card },
  inlineNote: { display: "flex", alignItems: "flex-start", gap: 8, padding: "10px 13px", borderRadius: 9, fontSize: 13, fontWeight: 500 },
  statCard: { background: C.card, border: `1px solid ${C.line}`, borderRadius: 12, padding: 18, display: "grid", gap: 4 },
  statLabel: { fontSize: 12.5, color: C.mut, fontWeight: 500 },
  toast: { position: "fixed", bottom: 24, left: "50%", transform: "translateX(-50%)", background: C.ink, color: "#fff", padding: "11px 18px", borderRadius: 11, fontSize: 13.5, display: "flex", alignItems: "center", gap: 8, boxShadow: "0 8px 28px rgba(0,0,0,.25)", zIndex: 50 },
};
