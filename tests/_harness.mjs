/** Tiny assertion harness — no extra deps. */
export function createSuite(name) {
  const results = [];
  let current = name;

  function record(ok, title, detail = '') {
    results.push({ suite: current, ok, title, detail: String(detail || '') });
    const mark = ok ? 'PASS' : 'FAIL';
    const extra = detail ? ` — ${detail}` : '';
    console.log(`  [${mark}] ${title}${extra}`);
  }

  return {
    name,
    results,
    section(title) {
      current = title;
      console.log(`\n== ${title} ==`);
    },
    assert(title, cond, detail) {
      record(!!cond, title, cond ? '' : detail || 'beklenen koşul sağlanmadı');
    },
    /** Product issue: recorded as fail so the run surfaces it. */
    issue(title, detected, detail) {
      if (detected) {
        record(false, title, detail || 'görsel/işlev sorunu');
      } else {
        record(true, title);
      }
    },
    equal(title, actual, expected) {
      const ok = actual === expected;
      record(ok, title, ok ? '' : `got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
    },
    async throws(title, fn) {
      try {
        await fn();
        record(false, title, 'hata bekleniyordu');
      } catch (e) {
        record(true, title);
      }
    },
    summary() {
      const fail = results.filter((r) => !r.ok).length;
      const pass = results.length - fail;
      console.log(`\n${name}: ${pass} geçti, ${fail} kaldı (toplam ${results.length})`);
      return { pass, fail, results };
    },
  };
}

export function exitFromSummaries(summaries) {
  const fail = summaries.reduce((n, s) => n + s.fail, 0);
  process.exit(fail ? 1 : 0);
}
