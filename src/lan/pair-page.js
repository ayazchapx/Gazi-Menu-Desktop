'use strict';

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pairOpenPage(query) {
  const pin = String((query && query.get('pin')) || '').replace(/\D/g, '').slice(0, 6);
  const ip = String((query && query.get('ip')) || '').replace(/[^0-9.]/g, '');
  const port = String(parseInt((query && query.get('port')) || '8787', 10) || 8787);
  const qs =
    'ip=' +
    encodeURIComponent(ip) +
    '&port=' +
    encodeURIComponent(port);
  const deep = 'gazimenu://lan-pair?' + qs;
  const intent =
    'intent://lan-pair?' +
    qs +
    '#Intent;scheme=gazimenu;package=com.gazimenu.gazimenu_mobil;end';
  const pinShow = pin.length === 6 ? pin.slice(0, 3) + ' ' + pin.slice(3) : '';
  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Gazi Menü bağlan</title>
<style>
body{margin:0;font-family:system-ui,sans-serif;background:#0a1f3f;color:#fff;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;text-align:center}
.card{background:#fff;color:#0f172a;border-radius:20px;padding:28px 22px;max-width:360px;width:100%}
h1{margin:0 0 8px;font-size:20px}
p{margin:8px 0;line-height:1.4}
.pin{font-size:40px;font-weight:800;letter-spacing:.16em;margin:12px 0}
a,button{display:block;width:100%;box-sizing:border-box;margin-top:16px;padding:14px 16px;border:0;border-radius:12px;background:#0d47a1;color:#fff;font-size:16px;font-weight:700;text-decoration:none}
.hint{font-size:13px;color:#64748b}
</style>
</head>
<body>
<div class="card">
<h1>Gazi Menü</h1>
<p>Uygulama açılıyor…</p>
${pinShow ? '<div class="pin">' + escapeHtml(pinShow) + '</div>' : '<p class="hint">6 haneli PIN kasada görünür. Uygulamaya yazın.</p>'}
<p class="hint">Açılmazsa aşağıdaki düğmeye basın.</p>
<a id="open" href="${escapeHtml(intent)}">Gazi Menü uygulamasını aç</a>
<p class="hint">Uygulama yüklü değilse Play’den Gazi Menü’yü kurun, sonra PIN’i girin.</p>
</div>
<script>
(function(){
  var intent = ${JSON.stringify(intent)};
  var deep = ${JSON.stringify(deep)};
  function go(){
    try { window.location.href = intent; } catch (e1) {}
    setTimeout(function(){ try { window.location.href = deep; } catch (e2) {} }, 350);
  }
  go();
  setTimeout(go, 800);
})();
</script>
</body>
</html>`;
}

module.exports = { pairOpenPage, escapeHtml };
