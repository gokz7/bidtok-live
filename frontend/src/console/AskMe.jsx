import { useEffect, useRef, useState } from 'react';
import { Sparkles, Send, Calculator, Bot } from 'lucide-react';
import { api } from '../api.js';
import { Page, Card, Stat, Table, Badge, Btn, fmt } from './kit.jsx';

const cell = (v, kind) => (kind === 'money' ? fmt(v) : typeof v === 'number' ? v.toLocaleString('en-IN') : v);
const show = (f) => (f.kind === 'money' ? (f.value < 0 ? '-' : '') + fmt(Math.abs(f.value)) : f.kind === 'pct' ? f.value + '%' : typeof f.value === 'number' ? f.value.toLocaleString('en-IN') : f.value);
const tone = (f) => (f.kind === 'money' && f.value < 0 ? 'bad' : undefined);

export function AskMe() {
  const [help, setHelp] = useState(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [thread, setThread] = useState([]); // newest first, kept only while the page is open
  const box = useRef(null);
  useEffect(() => { api.get('/api/admin/ask/help').then(setHelp).catch(() => setHelp({ reports: [], aiOn: false })); }, []);

  const send = async (text) => {
    const question = (text ?? q).trim();
    if (!question || busy) return;
    setBusy(true); setQ('');
    try {
      const r = await api.post('/api/admin/ask', { question });
      setThread((t) => [{ question, ...r }, ...t]);
    } catch (e) { setThread((t) => [{ question, ok: false, answer: e.message }, ...t]); }
    setBusy(false); box.current?.focus();
  };
  const chips = help ? help.reports.map((r) => r.examples[0]) : [];

  return (
    <Page title="Ask Me!" sub="Ask about sales, sellers, products, users, disputes, reports and shipments. Every number is calculated by the server from your database; the AI only explains the result.">
      <Card>
        <form onSubmit={(e) => { e.preventDefault(); send(); }} style={{ display: 'flex', gap: 10 }}>
          <input ref={box} className="cx-in" style={{ flex: 1 }} value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} placeholder="e.g. What was last month's sale?" aria-label="Your question" />
          <Btn kind="pri" type="submit" disabled={busy || q.trim().length < 3}><Send size={15} /> {busy ? 'Working...' : 'Ask'}</Btn>
        </form>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          {chips.map((c) => <button key={c} type="button" className="cx-chip" disabled={busy} onClick={() => send(c)}>{c}</button>)}
        </div>
        {help && !help.aiOn && <p className="mut" style={{ marginTop: 10 }}>The AI is off (no Gemini key), so answers are short sentences written by the server. The numbers are the same.</p>}
      </Card>

      {thread.length === 0 && <Card><p className="mut"><Sparkles size={15} style={{ verticalAlign: -2 }} /> Try a question above. Answers show the exact figures underneath, so you can check them against Revenue, Orders and Transactions.</p></Card>}

      {thread.map((m, i) => (
        <Card key={thread.length - i} title={m.question} sub={m.ok ? `${m.title} · ${m.period}${m.comparison ? ' · compared with ' + m.comparison : ''}` : undefined}>
          <p style={{ fontSize: 15, lineHeight: 1.5, margin: '2px 0 12px' }}>{m.answer}</p>
          {m.ok && (
            <>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                <Badge tone="ok"><Calculator size={12} style={{ verticalAlign: -2 }} /> Numbers calculated by the server</Badge>
                <Badge tone={m.explainedBy === 'ai' ? 'info' : ''}><Bot size={12} style={{ verticalAlign: -2 }} /> {m.explainedBy === 'ai' ? 'Explained by AI' : 'Explained by the server'}</Badge>
              </div>
              <div className="cx-stats">{m.figures.map((f) => <Stat key={f.label} label={f.label} value={show(f)} sub={f.note} tone={tone(f)} />)}</div>
              {m.table && (
                <div style={{ marginTop: 14 }}>
                  <b style={{ fontSize: 13 }}>{m.table.title}</b>
                  <Table rows={m.table.rows.map((r, k) => ({ key: k, r }))} cols={m.table.columns.map(([h, kind], j) => ({ h, r: (x) => cell(x.r[j], kind) }))} empty={<p className="mut">Nothing in this period.</p>} />
                </div>
              )}
            </>
          )}
        </Card>
      ))}
    </Page>
  );
}
