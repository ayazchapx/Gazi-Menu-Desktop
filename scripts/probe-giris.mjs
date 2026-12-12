const base = process.argv[2] || 'https://gazimenu.com.tr';

const res = await fetch(base + '/panel/giris', {
  headers: { 'User-Agent': 'GaziMenu-Setup/2026.06.05' },
});
const text = await res.text();
console.log('forms', (text.match(/<form[^>]*>/gi) || []).slice(0, 5));
console.log('inputs', (text.match(/<input[^>]*>/gi) || []).slice(0, 15));
console.log('csrf lines', text.split('\n').filter((l) => /csrf|token|_token/i.test(l)).slice(0, 10));
console.log('title', text.match(/<title>([^<]+)/i)?.[1]);
