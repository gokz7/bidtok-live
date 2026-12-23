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
