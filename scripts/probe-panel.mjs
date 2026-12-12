const base = process.argv[2] || 'https://gazimenu.com.tr';

async function probe(path) {
  const url = base + path;
  const res = await fetch(url, {
    redirect: 'follow',
    headers: { 'User-Agent': 'GaziMenu-Setup/2026.06.05' },
  });
  const text = await res.text();
  console.log('\n===', path, 'status', res.status, 'len', text.length, 'final', res.url);
  const patterns = [
    /csrf_token/gi,
    /csrf/gi,
    /name=["'][^"']*token[^"']*["']/gi,
    /value=["'][a-f0-9]{16,}/gi,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) console.log(p, 'count', m.length, 'sample', m.slice(0, 3));
  }
  const hidden = [...text.matchAll(/<input[^>]+type=["']hidden["'][^>]*>/gi)].slice(0, 8);
  console.log('hidden inputs:', hidden.map((x) => x[0].slice(0, 120)));
}

await probe('/panel/giris');
await probe('/panel/yazicilar-mutfak');
