(function () {
  'use strict';

  // ---------- data ----------
  const D = window.CCDVP_DATA.domains;
  const LESSONS = D.flatMap(d => d.lessons.map(l => Object.assign({}, l, { domain: d })));
  const LBY = Object.fromEntries(LESSONS.map(l => [l.id, l]));
  const QS = D.flatMap(d => d.questions.map(q => Object.assign({}, q, { domainId: d.id })));
  const QBY = Object.fromEntries(QS.map(q => [q.id, q]));
  const MOCK_SPLIT = { 1: 12, 2: 14, 3: 8, 4: 7, 5: 8, 6: 6, 7: 8, 8: 7 }; // 70 items by blueprint weight
  const MOCK_MINUTES = 120;
  const PASS = 720;

  // ---------- storage ----------
  const store = {
    get(k, def) { try { const v = localStorage.getItem('ccdvp:' + k); return v ? JSON.parse(v) : def; } catch (e) { return def; } },
    set(k, v) { try { localStorage.setItem('ccdvp:' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
    del(k) { try { localStorage.removeItem('ccdvp:' + k); } catch (e) { /* storage unavailable */ } },
  };
  let done = store.get('done', {});
  let hist = store.get('hist', {}); // qid -> { n, ok, last }

  function record(qid, correct) {
    const h = hist[qid] || { n: 0, ok: 0, last: false };
    h.n += 1; if (correct) h.ok += 1; h.last = correct;
    hist[qid] = h; store.set('hist', hist);
  }

  // ---------- utils ----------
  const $app = document.getElementById('app');
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function rng(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function shuffle(arr, rand) { const a = arr.slice(); const r = rand || Math.random; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
  const scaled = (ok, n) => n ? Math.round(100 + 900 * ok / n) : 100;
  const letters = 'ABCDE';
  const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  const isCorrect = (q, sel) => sameSet((sel || []).slice().sort(), q.options.map((o, i) => o.correct ? i : -1).filter(i => i >= 0));
  const tone = p => p >= 75 ? 'ok' : p >= 55 ? 'warn' : 'bad';

  // ---------- markdown ----------
  function inline(s) {
    const codes = [];
    s = s.replace(/`([^`]+)`/g, (m, c) => { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
    s = esc(s);
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[\s(>])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
    return s.replace(/\u0000(\d+)\u0000/g, (m, i) => '<code>' + esc(codes[+i]) + '</code>');
  }
  const LIST = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
  function cells(line) {
    const t = line.trim().replace(/^\|/, '').replace(/\|$/, '');
    const out = []; let cur = '', code = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (c === '`') code = !code;
      if (c === '\\' && t[i + 1] === '|') { cur += '|'; i++; continue; }
      if (c === '|' && !code) { out.push(cur.trim()); cur = ''; continue; }
      cur += c;
    }
    out.push(cur.trim());
    return out;
  }
  function renderList(lines) {
    const ordered = /^\s*\d+\./.test(lines[0]);
    const items = [];
    for (const line of lines) {
      const m = line.match(LIST);
      if (m && m[1].length < 2) items.push({ text: m[3], sub: [] });
      else if (!items.length) continue;
      else if (m) items[items.length - 1].sub.push(line.replace(/^\s{2,4}/, ''));
      else if (line.trim()) {
        const it = items[items.length - 1];
        if (it.sub.length) it.sub.push(line.replace(/^\s{2,4}/, '')); else it.text += ' ' + line.trim();
      }
    }
    const tag = ordered ? 'ol' : 'ul';
    return '<' + tag + '>' + items.map(it => '<li>' + inline(it.text) + (it.sub.length ? renderList(it.sub) : '') + '</li>').join('') + '</' + tag + '>';
  }
  function md(src) {
    const lines = String(src || '').split('\n');
    const out = []; let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }
      if (/^\s*```/.test(line)) {
        const buf = []; i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i++]);
        i++; out.push('<pre><code>' + esc(buf.join('\n')) + '</code></pre>'); continue;
      }
      const h = line.match(/^(#{3,5})\s+(.*)$/);
      if (h) { out.push('<h3>' + inline(h[2]) + '</h3>'); i++; continue; }
      if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|?[\s:|-]+$/.test(lines[i + 1]) && lines[i + 1].includes('-')) {
        const head = cells(line); i += 2; const rows = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(cells(lines[i++]));
        out.push('<div class="tbl"><table><thead><tr>' + head.map(c => '<th>' + inline(c) + '</th>').join('') + '</tr></thead><tbody>' +
          rows.map(r => '<tr>' + r.map(c => '<td>' + inline(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>');
        continue;
      }
      if (/^>\s?/.test(line)) {
        const buf = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
        out.push('<blockquote>' + md(buf.join('\n')) + '</blockquote>'); continue;
      }
      if (LIST.test(line)) {
        const buf = [];
        while (i < lines.length) {
          if (lines[i].trim()) {
            if (LIST.test(lines[i]) || /^\s{2,}\S/.test(lines[i])) { buf.push(lines[i++]); continue; }
            break;
          }
          let j = i + 1; while (j < lines.length && !lines[j].trim()) j++;
          if (j < lines.length && (LIST.test(lines[j]) || /^\s{2,}\S/.test(lines[j]))) { i = j; continue; }
          break;
        }
        out.push(renderList(buf)); continue;
      }
      const buf = [];
      while (i < lines.length && lines[i].trim() && !/^\s*```/.test(lines[i]) && !/^#{3,5}\s/.test(lines[i]) && !LIST.test(lines[i]) && !/^>\s?/.test(lines[i]) && !/^\s*\|/.test(lines[i])) buf.push(lines[i++].trim());
      if (buf.length) out.push('<p>' + inline(buf.join(' ')) + '</p>'); else { out.push('<p>' + inline(line) + '</p>'); i++; }
    }
    return out.join('\n');
  }

  // ---------- question rendering ----------
  // order: permutation of option indexes; sel: selected original indexes; revealed: show answers
  function qCard(q, order, sel, revealed, head) {
    const lesson = LBY[q.lesson];
    const multi = q.select > 1;
    const opts = order.map((oi, pos) => {
      const o = q.options[oi]; const on = sel.includes(oi);
      let cls = 'opt' + (on ? ' sel' : ''), verdict = '', why = '';
      if (revealed) {
        if (o.correct) { cls += ' right'; verdict = '<span class="verdict">' + (on ? 'Correct' : 'Bonne réponse') + '</span> '; }
        else if (on) { cls += ' wrong'; verdict = '<span class="verdict">Incorrect</span> '; }
        why = '<span class="why">' + verdict + inline(o.why) + '</span>';
      }
      return '<button class="' + cls + '" data-act="opt" data-q="' + q.id + '" data-i="' + oi + '"' + (revealed ? ' disabled' : '') + '>' +
        '<span class="l">' + letters[pos] + '</span><span>' + inline(o.text) + why + '</span></button>';
    }).join('');
    const stars = '●'.repeat(q.difficulty || 2) + '○'.repeat(3 - (q.difficulty || 2));
    return '<div class="q">' +
      '<div class="meta">' + (head ? '<strong>' + head + '</strong>' : '') +
      '<span class="tag">Domaine ' + q.domainId + '</span><span>' + esc(lesson ? lesson.id + ' ' + lesson.title : q.lesson) + '</span>' +
      '<span title="Difficulté">' + stars + '</span>' + (multi ? '<span class="tag warn">' + q.select + ' réponses</span>' : '') + '</div>' +
      '<p class="stem">' + inline(q.stem) + '</p>' + opts +
      (revealed && lesson ? '<p class="small muted">Revoir : <a href="#/learn/' + lesson.id + '">' + lesson.id + ' ' + esc(lesson.title) + '</a></p>' : '') +
      '</div>';
  }
  function toggle(q, sel, i) {
    if (q.select === 1) return [i];
    if (sel.includes(i)) return sel.filter(x => x !== i);
    return sel.length < q.select ? sel.concat(i) : sel;
  }
  function domainBreakdown(ids, answers) {
    return D.map(d => {
      const mine = ids.filter(id => QBY[id].domainId === d.id);
      const ok = mine.filter(id => isCorrect(QBY[id], answers[id])).length;
      return { d, n: mine.length, ok };
    }).filter(r => r.n);
  }
  function breakdownHtml(rows) {
    return rows.map(r => {
      const p = pct(r.ok, r.n);
      return '<div class="dom"><div class="t">' + r.d.id + '. ' + esc(r.d.title) + '</div><div class="w">' + r.ok + '/' + r.n + ' · ' + p + '%</div>' +
        '<div class="sub" style="display:block"><div class="bar ' + tone(p) + '"><i style="width:' + p + '%"></i></div></div></div>';
    }).join('');
  }

  // ---------- views ----------
  let view = { on: {} };
  let timerId = null;
  function mount(html, on) { $app.innerHTML = html; view = { on: on || {} }; }

  function stats() {
    const seen = QS.filter(q => hist[q.id]);
    const ok = seen.filter(q => hist[q.id].last).length;
    return { seen: seen.length, ok, lessons: LESSONS.filter(l => done[l.id]).length };
  }

  function home() {
    const s = stats();
    const mocks = store.get('mockResults', []);
    const best = mocks.length ? Math.max.apply(null, mocks.map(m => m.scaled)) : null;
    const diag = store.get('diag', null);
    const blueprint = D.map(d => {
      const qs = d.questions; const seen = qs.filter(q => hist[q.id]); const ok = seen.filter(q => hist[q.id].last).length;
      return '<div class="dom"><div class="t"><a href="#/learn/d' + d.id + '" style="color:inherit;text-decoration:none">Domaine ' + d.id + ' · ' + esc(d.title) + '</a></div><div class="w">' + d.weight + '%</div>' +
        '<div class="sub">' + d.lessons.map(l => '<a class="chip' + (done[l.id] ? ' done' : '') + '" href="#/learn/' + l.id + '">' + l.id + ' ' + esc(l.title) + '</a>').join('') + '</div>' +
        '<div class="sub small muted">' + qs.length + ' questions · ' + (seen.length ? ok + '/' + seen.length + ' réussies au dernier essai' : 'pas encore travaillées') + '</div></div>';
    }).join('');
    mount(
      '<h1>Claude Certified Developer – Professional</h1>' +
      '<p class="lead">Révision complète de l\'examen CCDV-P : une leçon par compétence du blueprint officiel, les exam traps, ' + QS.length + ' questions de mise en situation avec l\'explication de chaque option, et des examens blancs chronométrés. Le contenu est en anglais, la langue de l\'examen.</p>' +
      '<div class="grid g3" style="margin-top:20px">' +
      '<div class="card step"><span class="k">1 · Diagnostic</span><h3>Où en êtes-vous ?</h3><span class="muted small">16 questions, 2 par domaine, pour savoir par où commencer.</span>' +
      (diag ? '<span class="small">Dernier résultat : <strong>' + diag.ok + '/' + diag.n + '</strong></span>' : '') + '<span class="go"><a class="btn sm" href="#/diagnostic">Lancer</a></span></div>' +
      '<div class="card step"><span class="k">2 · Leçons</span><h3>' + LESSONS.length + ' leçons</h3><span class="muted small">Une par compétence du guide, avec exam traps, mémo et question d\'entraînement.</span>' +
      '<div class="bar"><i style="width:' + pct(s.lessons, LESSONS.length) + '%"></i></div><span class="small">' + s.lessons + ' / ' + LESSONS.length + ' terminées</span><span class="go"><a class="btn sm" href="#/learn">Ouvrir</a></span></div>' +
      '<div class="card step"><span class="k">3 · Drill</span><h3>' + QS.length + ' questions</h3><span class="muted small">Par domaine ou compétence, correction immédiate, reprise des erreurs.</span>' +
      '<div class="bar"><i style="width:' + pct(s.seen, QS.length) + '%"></i></div><span class="small">' + s.seen + ' vues · ' + s.ok + ' réussies</span><span class="go"><a class="btn sm" href="#/drill">S\'entraîner</a></span></div>' +
      '<div class="card step"><span class="k">4 · Examen blanc</span><h3>70 questions · 120 min</h3><span class="muted small">Répartition par domaine identique au blueprint, score sur 1 000, seuil 720.</span>' +
      (best !== null ? '<span class="small">Meilleur score : <strong>' + best + '</strong></span>' : '') + '<span class="go"><a class="btn sm" href="#/mock">Passer</a></span></div>' +
      '</div>' +
      '<div class="grid g2" style="margin-top:28px">' +
      '<div class="card"><h2 style="margin-top:0">L\'examen en bref</h2><dl class="facts">' +
      '<dt>Code</dt><dd>CCDV-P · guide v1.0, novembre 2026</dd>' +
      '<dt>Questions</dt><dd>70, dont 60 notées et 10 non notées (non identifiées)</dd>' +
      '<dt>Format</dt><dd>Mises en situation, choix unique ou multiple ; chaque question indique le nombre de réponses</dd>' +
      '<dt>Durée</dt><dd>120 minutes (environ 1 min 40 par question)</dd>' +
      '<dt>Seuil</dt><dd>720 sur une échelle de 100 à 1 000</dd>' +
      '<dt>Prix</dt><dd>175 USD par tentative</dd>' +
      '<dt>Prérequis</dt><dd>Aucun ; CCDV-F recommandée et supposée acquise</dd>' +
      '<dt>Validité</dt><dd>12 mois, renouvellement gratuit dans les temps</dd>' +
      '<dt>Rattrapage</dt><dd>Attente de 14, 30 puis 90 jours ; 4 tentatives sur 12 mois glissants</dd>' +
      '<dt>Passage</dt><dd>Pearson VUE, en ligne surveillé ou en centre</dd></dl></div>' +
      '<div class="card"><h2 style="margin-top:0">Comment l\'examen raisonne</h2><ul>' +
      '<li><strong>Classer avant d\'agir.</strong> Une limite de débit, une troncature et un refus sont trois pannes différentes ; le chemin de retry unique est presque toujours la mauvaise réponse.</li>' +
      '<li><strong>Un contrôle déterministe hors du modèle</strong> bat une consigne dans le prompt dès que l\'action est irréversible ou que l\'entrée n\'est pas fiable.</li>' +
      '<li><strong>Calibrer avant de faire confiance.</strong> Un juge LLM ou un reviewer IA n\'obtient pas d\'autorité de blocage avant d\'être mesuré contre des humains.</li>' +
      '<li><strong>Détecter n\'est pas prévenir.</strong> Journaliser ou alerter ne ferme pas un chemin d\'exploitation.</li>' +
      '<li><strong>Méfiez-vous des réponses brutales :</strong> plus de retries, un plus gros modèle, tout désactiver, baisser le seuil.</li></ul></div>' +
      '</div>' +
      '<h2>Blueprint officiel</h2><div class="card">' + blueprint + '</div>');
  }

  function sidebar(cur) {
    return '<aside class="side">' + D.map(d => '<h4>' + d.id + ' · ' + esc(d.title) + ' (' + d.weight + '%)</h4>' +
      d.lessons.map(l => '<a class="' + (l.id === cur ? 'on ' : '') + (done[l.id] ? 'done' : '') + '" href="#/learn/' + l.id + '">' + l.id + ' ' + esc(l.title) + '</a>').join('')).join('') + '</aside>';
  }

  function learnIndex(focus) {
    mount('<h1>Leçons</h1><p class="lead">Une leçon par compétence du guide officiel. Chaque leçon se termine par ses exam traps, un mémo et une mise en situation.</p>' +
      D.map(d => '<div class="card" id="d' + d.id + '" style="margin-top:16px"><div class="row sp"><h2 style="margin:0">Domaine ' + d.id + ' · ' + esc(d.title) + '</h2><span class="tag">' + d.weight + '%</span></div>' +
        '<p class="muted">' + inline(d.summary) + '</p>' +
        d.lessons.map(l => '<div class="dom"><div class="t"><a href="#/learn/' + l.id + '">' + l.id + ' ' + esc(l.title) + '</a> ' + (done[l.id] ? '<span class="tag ok">terminée</span>' : '') + '</div>' +
          '<div class="small muted">' + l.traps.length + ' traps · ' + d.questions.filter(q => q.lesson === l.id).length + ' questions</div>' +
          '<div class="sub small muted" style="display:block">' + esc(l.skill) + '</div></div>').join('') +
        '<div class="row" style="margin-top:12px"><a class="btn sm ghost" href="#/drill?domain=' + d.id + '">Drill du domaine</a><a class="btn sm ghost" href="#/quick?domain=' + d.id + '">Mémo</a></div></div>').join(''));
    if (focus) { const el = document.getElementById(focus); if (el) el.scrollIntoView(); }
  }

  function lessonView(id) {
    const l = LBY[id];
    if (!l) return learnIndex();
    const idx = LESSONS.findIndex(x => x.id === id);
    const prev = LESSONS[idx - 1], next = LESSONS[idx + 1];
    const qs = QS.filter(q => q.lesson === id);
    const pq = qs.find(q => q.select === 1 && (q.difficulty || 2) === 2) || qs[0];
    const st = { order: pq ? shuffle(pq.options.map((o, i) => i)) : [], sel: [], revealed: false };
    function practice() {
      if (!pq) return '';
      return qCard(pq, st.order, st.sel, st.revealed) +
        '<div class="row">' + (st.revealed
          ? '<span class="result ' + (isCorrect(pq, st.sel) ? 'ok">Bonne réponse' : 'bad">Mauvaise réponse') + '</span>'
          : '<button class="btn" data-act="check"' + (st.sel.length === pq.select ? '' : ' disabled') + '>Vérifier</button>') +
        '<a class="btn ghost" href="#/drill?lesson=' + id + '">Les ' + qs.length + ' questions de cette compétence</a></div>';
    }
    function draw(keepScroll) {
      const y = window.scrollY;
      mount('<div class="lesson">' + sidebar(id) + '<article class="article">' +
        '<div class="crumb"><a href="#/learn">Leçons</a> / <a href="#/learn/d' + l.domain.id + '">Domaine ' + l.domain.id + ' · ' + esc(l.domain.title) + '</a> / ' + l.id + '</div>' +
        '<div class="row sp" style="margin-top:6px"><h1 style="margin:0">' + l.id + ' ' + esc(l.title) + '</h1>' +
        '<button class="btn sm ' + (done[id] ? '' : 'ghost') + '" data-act="done">' + (done[id] ? '✓ Terminée' : 'Marquer terminée') + '</button></div>' +
        '<div class="skill"><b>Compétence officielle (domaine ' + l.domain.id + ', ' + l.domain.weight + '%)</b>' + esc(l.skill) + '</div>' +
        '<h2>What You Need to Know</h2>' + md(l.overview) +
        l.sections.map(s => '<h2>' + inline(s.title) + '</h2>' + md(s.body)).join('') +
        '<h2>In the Exam</h2>' + md(l.inTheExam) +
        '<h2>Exam Traps</h2>' + l.traps.map(t => '<div class="trap"><div class="k">Exam trap</div><div class="tt">' + inline(t.title) + '</div>' + md(t.body) + '</div>').join('') +
        '<h2>Quick Reference</h2><ul>' + l.quickRef.map(b => '<li>' + inline(b) + '</li>').join('') + '</ul>' +
        '<h2>Practice Scenario</h2><div id="practice">' + practice() + '</div>' +
        '<h2>Sources</h2><ul>' + l.sources.map(s => '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + '</a></li>').join('') + '</ul>' +
        '<div class="row sp" style="margin-top:30px">' + (prev ? '<a class="btn ghost" href="#/learn/' + prev.id + '">← ' + prev.id + ' ' + esc(prev.title) + '</a>' : '<span></span>') +
        (next ? '<a class="btn ghost" href="#/learn/' + next.id + '">' + next.id + ' ' + esc(next.title) + ' →</a>' : '<a class="btn ghost" href="#/mock">Examen blanc →</a>') + '</div>' +
        '</article></div>', {
        done() { if (done[id]) delete done[id]; else done[id] = true; store.set('done', done); draw(true); },
        opt(el) { if (st.revealed) return; st.sel = toggle(pq, st.sel, +el.dataset.i); document.getElementById('practice').innerHTML = practice(); },
        check() { st.revealed = true; record(pq.id, isCorrect(pq, st.sel)); document.getElementById('practice').innerHTML = practice(); },
      });
      if (keepScroll) window.scrollTo(0, y);
    }
    draw(false);
  }

  function domainFilter(cur, base, extra) {
    return '<div class="row" style="margin:14px 0">' + '<a class="chip' + (!cur ? ' on' : '') + '" href="#/' + base + '">Tous</a>' +
      D.map(d => '<a class="chip' + (cur === d.id ? ' on' : '') + '" href="#/' + base + '?domain=' + d.id + '" title="' + esc(d.title) + '">D' + d.id + ' · ' + d.weight + '%</a>').join('') + (extra || '') + '</div>';
  }

  function trapsView(params) {
    const cur = +params.domain || 0;
    const doms = D.filter(d => !cur || d.id === cur);
    const n = doms.reduce((a, d) => a + d.lessons.reduce((b, l) => b + l.traps.length, 0), 0);
    mount('<h1>Exam traps</h1><p class="lead">Les ' + n + ' pièges des leçons, regroupés. Chacun décrit la mauvaise lecture que les distracteurs de l\'examen exploitent, puis la bonne.</p>' +
      domainFilter(cur, 'traps') +
      doms.map(d => '<h2>Domaine ' + d.id + ' · ' + esc(d.title) + '</h2>' + d.lessons.map(l => l.traps.map(t =>
        '<div class="trap"><div class="k">Exam trap</div><div class="tt">' + inline(t.title) + '</div>' + md(t.body) +
        '<div class="from muted"><a href="#/learn/' + l.id + '">' + l.id + ' ' + esc(l.title) + '</a></div></div>').join('')).join('')).join(''));
  }

  function quickView(params) {
    const cur = +params.domain || 0;
    mount('<h1>Mémo</h1><p class="lead">Les faits, seuils et règles de décision à connaître, par compétence. À relire la veille de l\'examen.</p>' +
      domainFilter(cur, 'quick') +
      D.filter(d => !cur || d.id === cur).map(d => '<h2>Domaine ' + d.id + ' · ' + esc(d.title) + ' <span class="tag">' + d.weight + '%</span></h2>' +
        d.lessons.map(l => '<div class="card" style="margin:10px 0"><h3 style="margin-top:0"><a href="#/learn/' + l.id + '">' + l.id + ' ' + esc(l.title) + '</a></h3><ul>' +
          l.quickRef.map(b => '<li>' + inline(b) + '</li>').join('') + '</ul></div>').join('')).join(''));
  }

  function glossaryView(params) {
    const cur = +params.domain || 0;
    const terms = D.filter(d => !cur || d.id === cur).flatMap(d => d.glossary.map(g => Object.assign({ d: d.id }, g)))
      .sort((a, b) => a.term.localeCompare(b.term));
    const list = f => { const k = f.trim().toLowerCase(); return terms.filter(t => !k || t.term.toLowerCase().includes(k) || t.def.toLowerCase().includes(k))
      .map(t => '<dt>' + inline(t.term) + ' <span class="tag">D' + t.d + '</span></dt><dd>' + inline(t.def) + '</dd>').join('') || '<p class="muted">Aucun terme.</p>'; };
    mount('<h1>Glossaire</h1>' + domainFilter(cur, 'glossary') +
      '<input class="search" id="gs" type="search" placeholder="Rechercher parmi ' + terms.length + ' termes…">' +
      '<dl class="gl" id="gl">' + list('') + '</dl>');
    document.getElementById('gs').addEventListener('input', e => { document.getElementById('gl').innerHTML = list(e.target.value); });
  }

  // ---------- drill / diagnostic (immediate feedback) ----------
  function runSession(opts) {
    // opts: { title, ids, onFinish(result), backHref }
    const s = { i: 0, orders: {}, answers: {}, revealed: {} };
    opts.ids.forEach(id => { s.orders[id] = shuffle(QBY[id].options.map((o, i) => i)); s.answers[id] = []; });
    function finish() {
      const ok = opts.ids.filter(id => isCorrect(QBY[id], s.answers[id])).length;
      const missed = opts.ids.filter(id => !isCorrect(QBY[id], s.answers[id]));
      if (opts.onFinish) opts.onFinish({ ok, n: opts.ids.length });
      const p = pct(ok, opts.ids.length);
      mount('<h1>' + esc(opts.title) + ' · résultat</h1>' +
        '<div class="card"><div class="score">' + ok + ' / ' + opts.ids.length + '</div><p class="muted">' + p + '% de bonnes réponses</p>' + breakdownHtml(domainBreakdown(opts.ids, s.answers)) + '</div>' +
        '<div class="row" style="margin:18px 0"><a class="btn" href="' + opts.backHref + '">Nouvelle série</a>' +
        (missed.length ? '<button class="btn ghost" data-act="retry">Refaire les ' + missed.length + ' erreurs</button>' : '') + '<a class="btn ghost" href="#/">Parcours</a></div>' +
        (missed.length ? '<h2>À revoir</h2>' + missed.map(id => qCard(QBY[id], s.orders[id], s.answers[id], true)).join('') : '<p class="result ok">Sans faute.</p>'),
        { retry() { runSession(Object.assign({}, opts, { ids: missed, onFinish: null })); } });
      window.scrollTo(0, 0);
    }
    function draw() {
      const id = opts.ids[s.i], q = QBY[id], rev = !!s.revealed[id];
      const answered = Object.keys(s.revealed).length;
      const okSoFar = Object.keys(s.revealed).filter(k => isCorrect(QBY[k], s.answers[k])).length;
      mount('<div class="row sp"><h1 style="margin:0">' + esc(opts.title) + '</h1><span class="muted">' + okSoFar + ' / ' + answered + ' réussies</span></div>' +
        '<div class="bar" style="margin:12px 0"><i style="width:' + pct(s.i + (rev ? 1 : 0), opts.ids.length) + '%"></i></div>' +
        qCard(q, s.orders[id], s.answers[id], rev, 'Question ' + (s.i + 1) + ' / ' + opts.ids.length) +
        '<div class="row">' + (rev
          ? '<span class="result ' + (isCorrect(q, s.answers[id]) ? 'ok">Bonne réponse' : 'bad">Mauvaise réponse') + '</span><button class="btn" data-act="next">' + (s.i + 1 < opts.ids.length ? 'Suivante →' : 'Voir le résultat') + '</button>'
          : '<button class="btn" data-act="check"' + (s.answers[id].length === q.select ? '' : ' disabled') + '>Vérifier</button>') +
        '<button class="btn ghost sm" data-act="stop">Terminer la série</button></div>', {
        opt(el) { if (rev) return; s.answers[id] = toggle(q, s.answers[id], +el.dataset.i); draw(); },
        check() { s.revealed[id] = true; record(id, isCorrect(q, s.answers[id])); draw(); },
        next() { if (s.i + 1 < opts.ids.length) { s.i++; draw(); window.scrollTo(0, 0); } else finish(); },
        stop() { opts.ids = opts.ids.filter(k => s.revealed[k]); if (opts.ids.length) finish(); else if (location.hash === opts.backHref) route(); else location.hash = opts.backHref; },
      });
    }
    draw();
  }

  function drillView(params) {
    const pre = { domains: params.domain ? [+params.domain] : D.map(d => d.id), lesson: params.lesson || '' };
    function pool(f) {
      let qs = QS.filter(q => f.lesson ? q.lesson === f.lesson : f.domains.includes(q.domainId));
      if (f.mode === 'new') qs = qs.filter(q => !hist[q.id]);
      if (f.mode === 'missed') qs = qs.filter(q => hist[q.id] && !hist[q.id].last);
      return qs;
    }
    const f = { domains: pre.domains, lesson: pre.lesson, mode: 'all', n: 10 };
    function draw() {
      const p = pool(f);
      mount('<h1>Drill</h1><p class="lead">Séries courtes avec correction immédiate et explication de chaque option.</p>' +
        '<div class="card"><h3 style="margin-top:0">Périmètre</h3>' +
        (f.lesson ? '<p>Compétence <strong>' + f.lesson + ' ' + esc(LBY[f.lesson] ? LBY[f.lesson].title : '') + '</strong> · <a href="#/drill">tout le programme</a></p>'
          : '<div class="row">' + D.map(d => '<button class="chip' + (f.domains.includes(d.id) ? ' on' : '') + '" data-act="dom" data-d="' + d.id + '" title="' + esc(d.title) + '">D' + d.id + ' · ' + esc(d.title) + '</button>').join('') + '</div>') +
        '<h3>Questions</h3><div class="row">' + [['all', 'Toutes'], ['new', 'Jamais vues'], ['missed', 'Ratées au dernier essai']].map(m =>
          '<button class="chip' + (f.mode === m[0] ? ' on' : '') + '" data-act="mode" data-m="' + m[0] + '">' + m[1] + '</button>').join('') + '</div>' +
        '<h3>Longueur</h3><div class="row">' + [5, 10, 20, 40].map(n => '<button class="chip' + (f.n === n ? ' on' : '') + '" data-act="n" data-n="' + n + '">' + n + '</button>').join('') +
        '<button class="chip' + (f.n === 999 ? ' on' : '') + '" data-act="n" data-n="999">Tout</button></div>' +
        '<p class="muted">' + p.length + ' question' + (p.length > 1 ? 's' : '') + ' disponible' + (p.length > 1 ? 's' : '') + ' dans ce périmètre.</p>' +
        '<button class="btn" data-act="go"' + (p.length ? '' : ' disabled') + '>Commencer</button></div>' +
        '<h2>Votre niveau par domaine</h2><div class="card">' + D.map(d => {
          const seen = d.questions.filter(q => hist[q.id]); const ok = seen.filter(q => hist[q.id].last).length; const pc = pct(ok, seen.length);
          return '<div class="dom"><div class="t">' + d.id + '. ' + esc(d.title) + '</div><div class="w">' + (seen.length ? pc + '%' : '–') + '</div>' +
            '<div class="sub small muted">' + seen.length + ' / ' + d.questions.length + ' vues' + (seen.length ? ' · ' + ok + ' réussies' : '') + '</div>' +
            '<div class="sub" style="display:block"><div class="bar ' + (seen.length ? tone(pc) : '') + '"><i style="width:' + (seen.length ? pc : 0) + '%"></i></div></div></div>';
        }).join('') + '</div>' +
        '<p class="small"><button class="btn ghost sm" data-act="reset">Réinitialiser ma progression</button></p>', {
        dom(el) { const d = +el.dataset.d; f.domains = f.domains.includes(d) ? f.domains.filter(x => x !== d) : f.domains.concat(d); draw(); },
        mode(el) { f.mode = el.dataset.m; draw(); },
        n(el) { f.n = +el.dataset.n; draw(); },
        go() { runSession({ title: 'Drill', ids: shuffle(pool(f).map(q => q.id)).slice(0, f.n), backHref: '#/drill' + (f.lesson ? '?lesson=' + f.lesson : '') }); },
        reset() { if (confirm('Effacer l\'historique des questions, les leçons terminées et les examens blancs ?')) { ['done', 'hist', 'mock', 'mockResults', 'diag'].forEach(k => store.del(k)); done = {}; hist = {}; draw(); } },
      });
    }
    draw();
  }

  function diagnosticView() {
    const last = store.get('diag', null);
    mount('<h1>Diagnostic</h1><p class="lead">16 questions, 2 par domaine, de difficulté directe à standard. Le résultat par domaine indique où commencer ; comptez une vingtaine de minutes.</p>' +
      (last ? '<div class="card"><strong>Dernier diagnostic : ' + last.ok + ' / ' + last.n + '</strong></div>' : '') +
      '<p><button class="btn" data-act="go">Commencer le diagnostic</button></p>', {
      go() {
        const ids = D.flatMap(d => { const easy = d.questions.filter(q => (q.difficulty || 2) <= 2); return shuffle(easy.length >= 2 ? easy : d.questions).slice(0, 2).map(q => q.id); });
        runSession({ title: 'Diagnostic', ids, backHref: '#/diagnostic', onFinish: r => store.set('diag', r) });
      },
    });
  }

  // ---------- mock exam ----------
  function mockSet(form) {
    // forms 1 and 2 are fixed and disjoint; form 0 is random
    return D.flatMap(d => {
      const k = MOCK_SPLIT[d.id];
      const all = d.questions.map(q => q.id).sort();
      if (!form) return shuffle(all).slice(0, k);
      const fixed = shuffle(all, rng(1000 + d.id));
      return fixed.slice((form - 1) * k, form * k);
    });
  }
  function mockView() {
    const cur = store.get('mock', null);
    if (cur && !cur.submitted) return mockRun(cur);
    const results = store.get('mockResults', []);
    mount('<h1>Examen blanc</h1><p class="lead">70 questions en 120 minutes, réparties par domaine comme le blueprint (12, 14, 8, 7, 8, 6, 8 et 7). Aucune correction avant la fin ; vous pouvez marquer des questions et y revenir.</p>' +
      '<div class="grid g3"><div class="card step"><span class="k">Sujet 1</span><h3>70 questions fixes</h3><span class="muted small">Sans recouvrement avec le sujet 2.</span><span class="go"><button class="btn sm" data-act="start" data-f="1">Démarrer</button></span></div>' +
      '<div class="card step"><span class="k">Sujet 2</span><h3>70 questions fixes</h3><span class="muted small">Gardez-le pour la dernière semaine.</span><span class="go"><button class="btn sm" data-act="start" data-f="2">Démarrer</button></span></div>' +
      '<div class="card step"><span class="k">Aléatoire</span><h3>Tirage dans la banque</h3><span class="muted small">Recoupe les sujets 1 et 2.</span><span class="go"><button class="btn sm ghost" data-act="start" data-f="0">Démarrer</button></span></div></div>' +
      '<p class="small muted">Le score sur 1 000 est une estimation linéaire (100 + 900 × taux de réussite) : le barème réel n\'est pas public, et le vrai examen ne note que 60 des 70 questions. Visez nettement plus que 720 ici.</p>' +
      (results.length ? '<h2>Historique</h2><div class="card">' + results.slice().reverse().map((r, i) =>
        '<div class="dom"><div class="t">' + esc(r.label) + ' · ' + new Date(r.at).toLocaleDateString('fr-FR') + '</div><div class="w">' + r.scaled + ' <span class="tag ' + (r.scaled >= PASS ? 'ok">réussi' : 'bad">échoué') + '</span></div>' +
        '<div class="sub small muted">' + r.ok + ' / ' + r.n + ' · ' + Math.round(r.usedSec / 60) + ' min · <a href="#/mock/review/' + (results.length - 1 - i) + '">revoir la correction</a></div></div>').join('') + '</div>' : ''), {
      start(el) {
        const form = +el.dataset.f; const ids = shuffle(mockSet(form)); const orders = {}; const answers = {};
        ids.forEach(id => { orders[id] = shuffle(QBY[id].options.map((o, i) => i)); answers[id] = []; });
        const m = { label: form ? 'Sujet ' + form : 'Aléatoire', ids, orders, answers, flags: {}, i: 0, startedAt: Date.now(), endsAt: Date.now() + MOCK_MINUTES * 60000 };
        store.set('mock', m); mockRun(m);
      },
    });
  }
  function mockSubmit(m) {
    const ok = m.ids.filter(id => isCorrect(QBY[id], m.answers[id])).length;
    const res = { label: m.label, at: Date.now(), ids: m.ids, orders: m.orders, answers: m.answers, ok, n: m.ids.length, scaled: scaled(ok, m.ids.length), usedSec: Math.round((Math.min(Date.now(), m.endsAt) - m.startedAt) / 1000) };
    m.ids.forEach(id => record(id, isCorrect(QBY[id], m.answers[id])));
    const results = store.get('mockResults', []); results.push(res); store.set('mockResults', results.slice(-12));
    store.del('mock');
    location.hash = '#/mock/review/' + (Math.min(results.length, 12) - 1);
  }
  function mockRun(m) {
    const fmt = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
    function tick() {
      const left = m.endsAt - Date.now(); const el = document.getElementById('timer');
      if (left <= 0) { clearInterval(timerId); timerId = null; alert('Temps écoulé : la copie est rendue.'); return mockSubmit(m); }
      if (el) { el.textContent = fmt(left); el.className = 'timer' + (left < 10 * 60000 ? ' low' : ''); }
    }
    function draw() {
      const id = m.ids[m.i], q = QBY[id];
      const answered = m.ids.filter(k => m.answers[k].length === QBY[k].select).length;
      mount('<div class="row sp"><h1 style="margin:0">Examen blanc · ' + esc(m.label) + '</h1><span id="timer" class="timer">' + fmt(m.endsAt - Date.now()) + '</span></div>' +
        '<p class="muted small">' + answered + ' / ' + m.ids.length + ' répondues · ' + Object.keys(m.flags).length + ' marquées</p>' +
        qCard(q, m.orders[id], m.answers[id], false, 'Question ' + (m.i + 1) + ' / ' + m.ids.length).replace(/<span class="tag">Domaine \d<\/span><span>[^<]*<\/span><span title="Difficulté">[^<]*<\/span>/, '') +
        '<div class="row sp"><div class="row"><button class="btn ghost" data-act="prev"' + (m.i ? '' : ' disabled') + '>← Précédente</button>' +
        '<button class="btn" data-act="next"' + (m.i + 1 < m.ids.length ? '' : ' disabled') + '>Suivante →</button>' +
        '<button class="btn ghost" data-act="flag">' + (m.flags[id] ? '⚑ Marquée' : '⚐ Marquer') + '</button></div>' +
        '<button class="btn ghost" data-act="submit">Rendre la copie</button></div>' +
        '<h3>Navigation</h3><div class="qnav">' + m.ids.map((k, n) => '<button data-act="jump" data-n="' + n + '" class="' +
          (m.answers[k].length === QBY[k].select ? 'ans ' : '') + (m.flags[k] ? 'flag ' : '') + (n === m.i ? 'cur' : '') + '">' + (n + 1) + '</button>').join('') + '</div>', {
        opt(el) { m.answers[id] = toggle(q, m.answers[id], +el.dataset.i); store.set('mock', m); draw(); },
        prev() { m.i--; store.set('mock', m); draw(); window.scrollTo(0, 0); },
        next() { m.i++; store.set('mock', m); draw(); window.scrollTo(0, 0); },
        jump(el) { m.i = +el.dataset.n; store.set('mock', m); draw(); window.scrollTo(0, 0); },
        flag() { if (m.flags[id]) delete m.flags[id]; else m.flags[id] = true; store.set('mock', m); draw(); },
        submit() { const miss = m.ids.length - answered; if (confirm(miss ? miss + ' question(s) sans réponse complète. Rendre quand même ?' : 'Rendre la copie ?')) { clearInterval(timerId); timerId = null; mockSubmit(m); } },
      });
    }
    draw();
    clearInterval(timerId); timerId = setInterval(tick, 1000);
  }
  function mockReview(n, params) {
    const r = store.get('mockResults', [])[n];
    if (!r) return mockView();
    const ids = r.ids.filter(id => QBY[id]);
    const only = params.only === 'wrong';
    const shown = ids.filter(id => !only || !isCorrect(QBY[id], r.answers[id]));
    const passed = r.scaled >= PASS;
    mount('<div class="crumb"><a href="#/mock">Examen blanc</a> / correction</div><h1>' + esc(r.label) + ' · ' + new Date(r.at).toLocaleDateString('fr-FR') + '</h1>' +
      '<div class="card"><div class="row sp"><div><div class="score">' + r.scaled + '</div><div class="muted">sur 1 000 (estimation) · seuil ' + PASS + '</div></div>' +
      '<div style="text-align:right"><span class="tag ' + (passed ? 'ok">Réussi' : 'bad">Échoué') + '</span><div class="muted small" style="margin-top:6px">' + r.ok + ' / ' + r.n + ' · ' + Math.round(r.usedSec / 60) + ' min</div></div></div>' +
      breakdownHtml(domainBreakdown(ids, r.answers)) + '</div>' +
      '<h3>Questions</h3><div class="qnav">' + ids.map((id, i) => '<button data-act="goto" data-id="' + id + '" class="' + (isCorrect(QBY[id], r.answers[id]) ? 'g' : 'b') + '">' + (i + 1) + '</button>').join('') + '</div>' +
      '<div class="row" style="margin:16px 0"><a class="chip' + (only ? '' : ' on') + '" href="#/mock/review/' + n + '">Toutes (' + ids.length + ')</a>' +
      '<a class="chip' + (only ? ' on' : '') + '" href="#/mock/review/' + n + '?only=wrong">Erreurs (' + (r.n - r.ok) + ')</a></div>' +
      shown.map(id => '<div id="r-' + id + '">' + qCard(QBY[id], r.orders[id], r.answers[id], true, 'Question ' + (ids.indexOf(id) + 1)) + '</div>').join(''), {
      goto(el) { const t = document.getElementById('r-' + el.dataset.id); if (t) t.scrollIntoView({ block: 'start' }); },
    });
  }

  function resourcesView() {
    const cdn = 'https://cc.sj-cdn.net/instructor/6nizmqk8tpzpfjvt6qmmav7rh/public/';
    const guides = [
      ['Developer – Professional (CCDV-P), v1.0 novembre 2026', '1794947325/Claude_Certified_Developer-Professional_Exam_Guide.pdf', 'L\'examen visé'],
      ['Developer – Foundations (CCDV-F), mis à jour le 7 décembre', '1794946771/Claude_Certified_Developer_-_Foundations_Exam_Guide_Updated_Dec_7.pdf', 'Supposé acquis pour CCDV-P'],
      ['Developer – Foundations (CCDV-F), version en vigueur', '1794946716/Claude_Certified_Developer_-_Foundations_Exam_Guide.pdf', ''],
      ['Architect – Professional (CCAR-P), mis à jour le 7 décembre', '1794946420/Claude_Certified_Architect_-_Professional_Exam_Guide_Updated_Dec_7.pdf', ''],
      ['Architect – Professional (CCAR-P), version en vigueur', '1794946331/Claude_Certified_Architect_-_Professional_Exam_Guide.pdf', ''],
      ['Associate – Foundations (CCAO-F), mis à jour le 7 décembre', '1794946609/Claude_Certified_Associate_-_Foundations_Exam_Guide_Updated_Dec_7.pdf', ''],
      ['Associate – Foundations (CCAO-F), version en vigueur', '1794946524/Claude_Certified_Associate_-_Foundations_Exam_Guide.pdf', ''],
      ['Architect – Foundations (CCAR-F), version en vigueur', '1794946250/Claude_Certified_Architect_-_Foundations_Exam_Guide.pdf', 'Pas de version « 7 décembre » publiée'],
    ];
    const docs = [
      ['Page des certifications (Anthropic Partner Academy)', 'https://anthropic-partners.skilljar.com/page/partner-certifications'],
      ['Claude API et plateforme : documentation', 'https://platform.claude.com/docs'],
      ['Claude Code : documentation', 'https://code.claude.com/docs'],
      ['Model Context Protocol : spécification', 'https://modelcontextprotocol.io'],
      ['Anthropic Engineering (articles)', 'https://www.anthropic.com/engineering'],
      ['Cours Anthropic Academy', 'https://academy.claude.com/courses'],
      ['OWASP Top 10 for LLM Applications', 'https://genai.owasp.org/llm-top-10/'],
      ['NIST AI Risk Management Framework', 'https://www.nist.gov/itl/ai-risk-management-framework'],
      ['Pearson VUE · Anthropic', 'https://www.pearsonvue.com/us/en/anthropic.html'],
    ];
    const seen = {};
    const src = LESSONS.flatMap(l => l.sources).filter(s => !seen[s.url] && (seen[s.url] = true));
    mount('<h1>Ressources</h1><p class="lead">Les guides d\'examen officiels et les sources sur lesquelles les leçons s\'appuient.</p>' +
      '<h2>Guides d\'examen officiels (PDF)</h2><div class="card">' + guides.map(g => '<div class="dom"><div class="t"><a href="' + cdn + g[1] + '" target="_blank" rel="noopener">' + esc(g[0]) + '</a></div><div class="small muted">' + esc(g[2]) + '</div></div>').join('') + '</div>' +
      '<h2>Documentation de référence</h2><div class="card"><ul>' + docs.map(d => '<li><a href="' + d[1] + '" target="_blank" rel="noopener">' + esc(d[0]) + '</a></li>').join('') + '</ul></div>' +
      '<h2>Toutes les sources citées dans les leçons (' + src.length + ')</h2><div class="card"><ul>' + src.sort((a, b) => a.url.localeCompare(b.url)).map(s => '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + '</a></li>').join('') + '</ul></div>');
  }

  // ---------- router ----------
  function route() {
    if (timerId) { clearInterval(timerId); timerId = null; }
    const raw = location.hash.replace(/^#\/?/, '');
    const parts = raw.split('?'); const path = parts[0].split('/').filter(Boolean);
    const params = {}; (parts[1] || '').split('&').forEach(kv => { const p = kv.split('='); if (p[0]) params[p[0]] = decodeURIComponent(p[1] || ''); });
    const top = path[0] || 'home';
    document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === top));
    document.getElementById('nav').classList.remove('open');
    window.scrollTo(0, 0);
    if (top === 'learn') return path[1] ? (/^d\d$/.test(path[1]) ? learnIndex(path[1]) : lessonView(path[1])) : learnIndex();
    if (top === 'traps') return trapsView(params);
    if (top === 'quick') return quickView(params);
    if (top === 'glossary') return glossaryView(params);
    if (top === 'drill') return drillView(params);
    if (top === 'diagnostic') return diagnosticView();
    if (top === 'mock') return path[1] === 'review' ? mockReview(+path[2], params) : mockView();
    if (top === 'resources') return resourcesView();
    return home();
  }
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el) {
      // a link to the route already shown fires no hashchange: re-render by hand
      const a = e.target.closest('a[href^="#/"]');
      if (a && a.getAttribute('href') === location.hash) route();
      return;
    }
    if (el.dataset.act === 'menu') return document.getElementById('nav').classList.toggle('open');
    const fn = view.on[el.dataset.act];
    if (fn) { e.preventDefault(); fn(el, e); }
  });
  window.addEventListener('hashchange', route);
  route();
})();
