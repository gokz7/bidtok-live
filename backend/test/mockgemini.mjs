// A tiny stand-in for Google's Gemini API so tests never need a real key or network.
import http from 'node:http';
const PORT = Number(process.env.MOCK_GEMINI_PORT || 4010);
export const calls = [];
http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const j = JSON.parse(body || '{}');
    if (req.url.includes('tts')) { // a short 24 kHz sine wave stands in for speech
      if (req.headers['x-goog-api-key'] !== 'test-key') { res.writeHead(403); res.end('{}'); return; }
      const pcm = Buffer.alloc(24000 * 2); for (let i = 0; i < 24000; i++) pcm.writeInt16LE(Math.round(Math.sin(i / 20) * 8000), i * 2);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: pcm.toString('base64') } }] } }] }));
      return;
    }
    const prompt = j.contents?.[0]?.parts?.[0]?.text || '';
    const sys = j.systemInstruction?.parts?.[0]?.text || '';
    if (sys.startsWith('You look at ONE product photo')) { // photo suggestions
      const textPart = j.contents?.[0]?.parts?.find((x) => x.text)?.text || '';
      const hint = (textPart.match(/hint \(may be empty\): \"\"\"([\s\S]*?)\"\"\"/) || [])[1] || '';
      const hasImage = !!j.contents?.[0]?.parts?.find((x) => x.inlineData?.data);
      let out = { isProduct: true, category: 'Sneakers', condition: 'Like New', conditionSure: true, title: '**White** running sneakers', description: 'A pair of white running sneakers with a thick sole. The laces are intact and the upper looks clean.', confidence: 'high' };
      if (!hasImage) out = { ...out, isProduct: false };
      if (hint.includes('junk')) out = { ...out, category: 'Not a real category', condition: 'Mint' };
      if (hint.includes('unsure')) out = { ...out, conditionSure: false };
      if (hint.includes('phone')) out = { ...out, title: 'Call 9876543210 for price', description: 'Whatsapp me for the best price on these.' };
      if (hint.includes('person')) out = { ...out, isProduct: false };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] })); return;
    }
    if (sys.startsWith('You write a short spoken sales pitch')) { // avatar script drafting
      const props = Object.keys(j.generationConfig?.responseSchema?.properties || {});
      const facts = (j.contents?.[0]?.parts?.find((x) => x.text)?.text || '');
      const out = Object.fromEntries(props.map((l) => [l, facts.includes('badphone') ? 'Call 9876543210 now for a great deal on this item.' : facts.includes('shortone') && l === 'hi' ? 'Hi' : `Hello! (${l}) This is a lovely product. Ask me anything or add it to your cart.`]));
      if (facts.includes('mockfail')) { res.writeHead(500); res.end('oops'); return; }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] })); return;
    }
    if (sys.startsWith('You route an admin')) { // Ask Me! step 1: which report?
      const ql = prompt.toLowerCase(); let out;
      if (ql.includes('brokenai')) { res.writeHead(500); res.end('oops'); return; }
      if (ql.includes('weather')) out = { report: 'none', period: 'today', compare: false };
      else if (ql.includes('compare')) out = { report: 'sales', period: 'this_month', compare: true };
      else if (ql.includes('november')) out = { report: 'sales', period: 'specific_month', month: 11, compare: false };
      else if (ql.includes('seller')) out = { report: 'top_sellers', period: 'all_time', compare: false };
      else out = { report: 'sales', period: 'all_time', compare: false };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] })); return;
    }
    if (sys.startsWith('You explain finished')) { // Ask Me! step 2: explain the numbers
      const ql = prompt.split('\n\nDATA')[0].toLowerCase();
      if (ql.includes('brokenai')) { res.writeHead(500); res.end('oops'); return; }
      const data = JSON.parse(prompt.split('DATA (already calculated):\n')[1]);
      let text;
      if (ql.includes('invent')) text = 'Sales were \u20B91,23,456,789 which is a lot.'; // a number that is not in the data: must be rejected
      else if (ql.includes('seller')) text = `Seller 1 led the table with ${data.table.rows[0][2]} in sales.`;
      else text = `${data.figures[0].label} was ${data.figures[0].value}.`;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ text }) }] } }] })); return;
    }
    const q = (prompt.split('BUYER COMMENT:')[1] || '').toLowerCase();
    let out;
    if (req.headers['x-goog-api-key'] !== 'test-key') { res.writeHead(403); res.end('{}'); return; }
    if (q.includes('washable')) out = { answerable: true, lang: 'en', text: 'Yes, it is machine washable in cold water.' };
    else if (q.includes('कीमत') || q.includes('kitne')) out = { answerable: true, lang: 'hi', text: 'इसकी कीमत 1500 रुपये है।' };
    else if (q.includes('badreply')) out = { answerable: true, lang: 'en', text: 'Message me on WhatsApp 9876543210 for a deal.' }; // a bad model reply: must be blocked
    else if (q.includes('boom')) { res.writeHead(500); res.end('oops'); return; }
    else out = { answerable: false, lang: 'en', text: '' };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }], _echo: prompt.length }));
  });
}).listen(PORT, '127.0.0.1', () => console.log('mock gemini on', PORT));
