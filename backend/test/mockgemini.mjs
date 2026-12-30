// A tiny stand-in for Google's Gemini API so tests never need a real key or network.
import http from 'node:http';
const PORT = Number(process.env.MOCK_GEMINI_PORT || 4010);
export const calls = [];
http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const j = JSON.parse(body || '{}');
    if (req.url.includes(':embedContent') || req.url.includes(':batchEmbedContents')) { // bag-of-words vectors plus a few "concepts", so meaning beats exact words
      const CONCEPTS = { monsoon: ['waterproof', 'rain'], rainy: ['waterproof', 'rain'], dad: ['watch', 'leather', 'classic'], father: ['watch', 'leather'], gift: ['gift'] };
      const vec = (text, dims) => { const v = new Array(dims).fill(0); for (const w of (text.toLowerCase().match(/[a-z0-9]+/g) || [])) for (const t of [w, ...(CONCEPTS[w] || [])]) { let h = 0; for (const ch of t) h = (h * 31 + ch.charCodeAt(0)) >>> 0; v[h % dims] += 1; } return v; };
      const reqs = j.requests || [j];
      if (reqs.some((x) => (x.content?.parts?.[0]?.text || '').includes('embedfail'))) { res.writeHead(500); res.end('{}'); return; }
      const out = reqs.map((x) => ({ values: vec(x.content?.parts?.[0]?.text || '', x.outputDimensionality || 64) }));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(j.requests ? { embeddings: out } : { embedding: out[0] })); return;
    }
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
      let out = { isProduct: true, category: 'Sneakers', condition: 'Like New', conditionSure: true, colors: ['White', 'Blue'], title: '**White** running sneakers', description: 'A pair of white running sneakers with a thick sole. The laces are intact and the upper looks clean.', confidence: 'high' };
      if (!hasImage) out = { ...out, isProduct: false };
      if (hint.includes('junk')) out = { ...out, category: 'Not a real category', condition: 'Mint', colors: [] };
      if (hint.includes('unsure')) out = { ...out, conditionSure: false };
      if (hint.includes('phone')) out = { ...out, title: 'Call 9876543210 for price', description: 'Whatsapp me for the best price on these.' };
      if (hint.includes('badcolor')) out = { ...out, colors: ['Hot Pink', 'Black', 'Black', 'Red'] };
      if (hint.includes('person')) out = { ...out, isProduct: false };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] })); return;
    }
    if (sys.startsWith('You help a shopper REFINE')) { // Genie chat: refine the current filters
      const msg = (j.contents?.[0]?.parts?.[0]?.text.match(/Shopper message: \"\"\"([\s\S]*?)\"\"\"/) || [])[1] || '';
      if (msg.includes('mockfail')) { res.writeHead(500); res.end('oops'); return; }
      let out = { newSearch: false, reset: false, priceChange: 'none', clear: [], category: '', kind: 'any', minPrice: 0, maxPrice: 0, minRating: 0, condition: '', color: '', words: '' };
      if (/cheaper/i.test(msg)) out.priceChange = 'lower';
      if (/in blue/i.test(msg)) out.color = 'Blue';
      if (/live only/i.test(msg)) out.kind = 'live';
      if (/any colou?r/i.test(msg)) out.clear = ['color'];
      if (/leather/i.test(msg)) out.words = 'leather';
      if (/watches/i.test(msg)) out = { ...out, newSearch: true, category: 'Watches', maxPrice: /1500/.test(msg) ? 1500 : 0 };
      if (msg.includes('halluc')) out.maxPrice = 424242;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] })); return;
    }
    if (sys.startsWith('You check one product listing')) { // risk: scam signals from the listing text
      const txt = j.contents?.[0]?.parts?.[0]?.text || '';
      if (txt.includes('mockfail')) { res.writeHead(500); res.end('oops'); return; }
      const signals = [];
      if (/wire money/i.test(txt)) signals.push('off_platform_payment');
      if (/ak47/i.test(txt)) signals.push('prohibited_item');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ signals }) }] } }] })); return;
    }
    if (sys.startsWith('You write one or two plain sentences for a marketplace admin')) { // risk: one readable sentence
      const txt = j.contents?.[0]?.parts?.[0]?.text || '';
      const summary = txt.includes('Fake summary test') ? 'This listing is priced at 99999% of the usual amount and needs a look.' : 'This listing matched several risk rules and should be reviewed by an admin.';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ summary }) }] } }] })); return;
    }
    if (sys.startsWith('You are a friendly pricing coach')) { // seller price coach
      const txt = j.contents?.[0]?.parts?.[0]?.text || '';
      const advice = txt.includes('Condition: Damaged') ? 'Most people pay about 77777 rupees for this, so aim there.' : 'Prices in this group are fairly steady, so pricing near the middle should be fine.';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ advice }) }] } }] })); return;
    }
    if (sys.startsWith('You suggest who an item is good for')) { // tag suggestions from the description
      const txt = j.contents?.[0]?.parts?.[0]?.text || '';
      if (txt.includes('mockfail')) { res.writeHead(500); res.end('oops'); return; }
      const out = { goodFor: [], custom: [] };
      if (/lightweight/i.test(txt)) out.goodFor.push('Elderly', 'Travel');
      if (/grip/i.test(txt)) out.custom.push('wet surfaces');
      if (/junk/i.test(txt)) out.custom.push('best', 'call 9876543210 now', 'x');
      if (/many/i.test(txt)) out.custom.push('small spaces', 'daily commute', 'gym bags', 'extra fourth');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] })); return;
    }
    if (sys.startsWith('You turn a shopper')) { // Genie: typed sentence -> filters
      const msg = (j.contents?.[0]?.parts?.[0]?.text.match(/Shopper message: \"\"\"([\s\S]*?)\"\"\"/) || [])[1] || '';
      if (msg.includes('mockfail')) { res.writeHead(500); res.end('oops'); return; }
      let out = { category: '', kind: 'any', minPrice: 0, maxPrice: 0, minRating: 0, condition: '', color: '', words: '' };
      if (/sneaker/i.test(msg)) out = { ...out, category: 'Sneakers', color: /black/i.test(msg) ? 'Black' : '', words: /low top/i.test(msg) ? 'low top' : '', maxPrice: /2000/.test(msg) ? 2000 : 0, minRating: /4\s*star/i.test(msg) ? 4 : 0, kind: /live auction/i.test(msg) ? 'auction' : 'any' };
      if (/grandpa/i.test(msg)) out = { ...out, category: 'Home & Garden', goodFor: 'Elderly', hint: 'lightweight easy grip simple' };
      if (msg.includes('halluc')) out = { ...out, maxPrice: 777777 };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] })); return;
    }
    if (sys.startsWith('You write a short spoken sales pitch')) { // avatar script drafting
      const props = Object.keys(j.generationConfig?.responseSchema?.properties || {});
      const facts = (j.contents?.[0]?.parts?.find((x) => x.text)?.text || '');
      const out = Object.fromEntries(props.map((l) => [l, facts.includes('inventnum') ? 'Hello! Only 99999 rupees today for this lovely item. Ask me anything.' : facts.includes('badphone') ? 'Call 9876543210 now for a great deal on this item.' : facts.includes('shortone') && l === 'hi' ? 'Hi' : `Hello! (${l}) This is a lovely product. Ask me anything or add it to your cart.`]));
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
