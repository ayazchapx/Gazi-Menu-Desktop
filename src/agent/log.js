'use strict';

const LOG_LEVEL_NUM = { quiet: 0, normal: 1, verbose: 2 };
const SEVERITY_NUM = { error: 0, warn: 1, info: 2, debug: 3 };
const SEVERITY_TR = { error: 'HATA', warn: 'UYARI', info: 'BILGI', debug: 'DEBUG' };

let logFormat = 'text';

function setLogFormat(raw) {
  const s = String(raw || process.env.GM_PRINT_AGENT_LOG_FORMAT || 'text').trim().toLowerCase();
  logFormat = ['json', 'ndjson', 'structured'].includes(s) ? 'json' : 'text';
}

function normalizeLogLevel(raw, defaultLevel = 'normal') {
  if (typeof raw === 'number') {
    if (raw <= 0) return 0;
    if (raw === 1) return 1;
    return 2;
  }
  return LOG_LEVEL_NUM[String(raw || defaultLevel).trim().toLowerCase()] ?? 1;
}

function redactUrl(url) {
  if (!url || !/token=/i.test(url)) return url;
  return url.replace(/(token=)[^&]+/gi, '$1***');
}

function severityMeets(cfgLevel, severity) {
  const need = SEVERITY_NUM[severity] ?? 2;
  if (cfgLevel <= 0) return need <= 0;
  if (cfgLevel === 1) return need <= 2;
  return need <= 3;
}

function kv(parts) {
  return Object.entries(parts)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${v}`)
    .join(' | ');
}

function formatEvent(event, fields) {
  const f = fields || {};
  switch (event) {
    case 'agent_start':
      return kv({
        api: redactUrl(String(f.api_url || '')),
        poll: `${f.poll_sec}s`,
        wake: f.wake_longpoll ? 'acik' : 'kapali',
        ws: f.ws_enabled ? 'acik' : 'kapali',
      });
    case 'job_alindi':
      return `Yazdirma isi alindi — ${kv({ kuyruk: f.kuyruk_id, yazici: f.yazici_adi || f.yazici_id, kaynak: f.payload_source })}`;
    case 'realtime_transport':
      return (
        {
          websocket: 'Canli bildirim: WebSocket',
          wake_longpoll: 'Canli bildirim: wake longpoll',
          poll_only: 'Canli bildirim: yalniz poll',
        }[f.transport] || `Canli bildirim: ${f.transport}`
      );
    default:
      return kv(f);
  }
}

function logLine(cfgLevel, severity, event, fields) {
  const always = event === 'ops_metrik' || event === 'ops_metrik_failed';
  if (!always && !severityMeets(cfgLevel, severity)) return;
  const ts = new Date().toISOString();
  if (logFormat === 'json') {
    process.stderr.write(JSON.stringify({ ts, severity, event, ...(fields || {}) }) + '\n');
    return;
  }
  const tr = SEVERITY_TR[severity] || severity.toUpperCase();
  const detail = formatEvent(event, fields);
  process.stderr.write(`[${ts}] ${tr} ${event}${detail ? ' — ' + detail : ''}\n`);
}

function sonResponseSummary(data, metinPreview = 420, htmlPreview = 320) {
  const metin = String(data.metin || '');
  const html = String(data.html || '');
  return {
    kuyruk_id: data.kuyruk_id,
    siparis_id: data.siparis_id,
    yazici_id: data.yazici_id,
    yazici_adi: data.yazici_adi,
    metin_len: metin.length,
    metin_preview: metin.slice(0, metinPreview),
    html_preview: html.slice(0, htmlPreview),
    pdf_mode: !!data.pdf_mode,
  };
}

function ackSummary(ack) {
  return { status: ack?.status, guncellendi: ack?.guncellendi };
}

function basarisizSummary(bj) {
  return { status: bj?.status, dead_letter: bj?.dead_letter };
}

function metrikResponseSummary(mr) {
  const m = mr?.metrik || {};
  return {
    metrik_bekleyen: m.bekleyen,
    metrik_kirada: m.kirada,
    metrik_dead_letter: m.dead_letter,
  };
}

function printJobSummaryForLog(pj, maxLen = 0) {
  if (!pj || typeof pj !== 'object') return {};
  const raw = JSON.stringify(pj);
  return {
    pj_kind: pj.kind,
    pj_v: pj.v,
    print_job_preview: maxLen > 0 ? raw.slice(0, maxLen) : undefined,
  };
}

module.exports = {
  setLogFormat,
  normalizeLogLevel,
  redactUrl,
  logLine,
  sonResponseSummary,
  ackSummary,
  basarisizSummary,
  metrikResponseSummary,
  printJobSummaryForLog,
};
