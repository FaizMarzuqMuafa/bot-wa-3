// Shell kartu game (HTML+CSS) + mesin kuis, dipakai untuk semua game papan & kuis.
// Desain: "quiz slip" — permukaan kertas biru-mist, tinta navy, satu garis aksen.
// Latar solid supaya teks navy tetap terbaca di wallpaper WhatsApp gelap.
const config = require('../../config');
const board = require('./board');

const CSS = `
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#EEF4FC;-webkit-tap-highlight-color:transparent}
body{font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#0B2B4A}
.card{width:100%;padding:14px 14px 12px;background:linear-gradient(180deg,#F6FAFF 0%,#E8F0FB 100%);border-radius:18px}
.head{display:flex;align-items:center;gap:10px;padding-bottom:10px;border-bottom:1px solid rgba(11,43,74,.13)}
.badge{width:40px;height:40px;flex:0 0 40px;border-radius:12px;display:flex;align-items:center;justify-content:center;
  font-size:21px;background:#0B2B4A;color:#F2B705;box-shadow:0 3px 0 rgba(11,43,74,.28)}
.titles{display:flex;flex-direction:column;min-width:0}
.title{font-size:17px;font-weight:800;letter-spacing:-.2px;line-height:1.12;margin:0;color:#0B2B4A;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kicker{font-size:9.5px;font-weight:800;letter-spacing:2.2px;color:#7186A0;margin:3px 0 0}
#game{margin-top:12px}
.foot{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:14px;padding-top:10px;
  border-top:1px solid rgba(11,43,74,.13)}
#status{flex:1;font-size:12px;font-weight:700;color:#5C7086;min-height:16px}
.ghost{border:1.5px solid #0B2B4A;background:transparent;color:#0B2B4A;font:inherit;font-weight:800;font-size:13px;
  padding:8px 15px;border-radius:999px;cursor:pointer;flex:0 0 auto}
.ghost:active{transform:translateY(1px)}
.ghost:focus-visible,.opt:focus-visible,.gbtn:focus-visible,.cell:focus-visible,.k:focus-visible{outline:3px solid #1E63E6;outline-offset:2px}

/* ── Kuis ───────────────────────────────────────────── */
.quiz{display:flex;flex-direction:column;gap:11px}
.qhead{display:flex;justify-content:space-between;align-items:baseline;font-size:11.5px;font-weight:800;color:#7186A0;letter-spacing:.3px}
.qscore{color:#1E63E6}
.qimg{width:100%;height:200px;object-fit:contain;border-radius:12px;background:#DCE6F2;border:1px solid rgba(11,43,74,.14)}
.qflag{font-size:64px;line-height:1.1;text-align:center;letter-spacing:0;padding:4px 0}
.qpanel{border-left:4px solid #1E63E6;background:#fff;border-radius:0 12px 12px 0;padding:12px 14px}
.q{font-size:16.5px;line-height:1.45;font-weight:700;color:#0B2B4A;margin:0}
.opts{display:flex;flex-direction:column;gap:8px}
.opt{display:flex;align-items:center;gap:10px;width:100%;text-align:left;border:1.5px solid rgba(11,43,74,.22);
  background:#fff;color:#0B2B4A;font:inherit;font-weight:650;font-size:15px;line-height:1.3;
  padding:11px 12px;border-radius:12px;cursor:pointer;transition:transform .08s,background .12s,border-color .12s}
.opt .idx{flex:0 0 24px;width:24px;height:24px;border-radius:7px;background:#E7EFFB;color:#1E63E6;
  font-weight:800;font-size:12px;display:flex;align-items:center;justify-content:center}
.opt .txt{flex:1;min-width:0}
.opt:active{transform:translateY(1px)}
.opt.ok{background:#0E8A5F;border-color:#0E8A5F;color:#fff;animation:pop .3s ease-out}
.opt.ok .idx{background:rgba(255,255,255,.22);color:#fff}
.opt.no{background:#FBE3E3;border-color:#C93B3B;color:#8E2626}
.opt.no .idx{background:#F5C2C2;color:#8E2626}
.opt[disabled]{cursor:default}
.result{text-align:center;padding:20px 0 8px}
.result .big{font-size:46px;font-weight:900;letter-spacing:-1px;color:#0B2B4A;line-height:1}
.result .lbl{font-size:13px;font-weight:700;color:#5C7086;margin-top:8px}
.result .mark{font-size:34px;margin-bottom:6px}

/* ── Papan / puzzle ─────────────────────────────────── */
.board{display:flex;flex-direction:column;gap:10px;align-items:center}
.gbig{font-size:26px;font-weight:900;letter-spacing:1px;color:#0B2B4A;text-align:center;min-height:34px}
.gsub{font-size:13px;font-weight:700;color:#5C7086}
.gbtn{border:1.5px solid #0B2B4A;background:#fff;color:#0B2B4A;font:inherit;font-weight:800;font-size:14px;
  padding:10px 14px;border-radius:12px;cursor:pointer}
.gbtn.on{background:#0B2B4A;color:#F2B705;border-color:#0B2B4A}
.gbtn:active{transform:translateY(1px)}
.row{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
.ttt{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;width:100%;max-width:320px}
.ttt .cell{aspect-ratio:1;border-radius:12px;background:#fff;border:1.5px solid rgba(11,43,74,.16);
  font-size:38px;font-weight:900;color:#0B2B4A;cursor:pointer}
.ttt .cell.x{color:#1E63E6}.ttt .cell.o{color:#D64545}
.c4{display:flex;gap:4px;width:100%;max-width:340px}
.c4col{display:flex;flex-direction:column;gap:4px;flex:1;border:0;background:none;padding:0;cursor:pointer}
.c4cell{aspect-ratio:1;border-radius:50%;background:#DCE6F2;border:1px solid rgba(11,43,74,.1)}
.c4cell.p1{background:#D64545}.c4cell.p2{background:#F2B705}
.gomoku{display:grid;grid-template-columns:repeat(9,1fr);gap:2px;width:100%;max-width:360px}
.gomoku .cell{aspect-ratio:1;border-radius:6px;background:#F3E4C4;border:1px solid rgba(11,43,74,.12);cursor:pointer;font-size:16px;color:#123;padding:0}
.ms{display:grid;grid-template-columns:repeat(9,1fr);gap:2px;width:100%;max-width:360px}
.ms .cell{aspect-ratio:1;border-radius:5px;background:#DCE6F2;border:1px solid rgba(11,43,74,.1);
  font-weight:800;font-size:14px;color:#0B2B4A;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0}
.ms .cell.open{background:#fff}
.ms .cell.mine{background:#F5A3A3}
.ms .cell.flag{background:#F2B705}
.g2048{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;width:100%;max-width:320px}
.g2048 .cell{aspect-ratio:1;border-radius:10px;display:flex;align-items:center;justify-content:center;
  font-weight:900;font-size:22px;background:#DCE6F2;color:#0B2B4A}
.arrows{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;width:100%;max-width:210px}
.hang{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;width:100%;max-width:340px}
.hang .k{border:1.5px solid rgba(11,43,74,.2);border-radius:8px;padding:10px 0;font-weight:800;
  background:#fff;color:#0B2B4A;cursor:pointer}
.hang .k.hit{background:#0E8A5F;border-color:#0E8A5F;color:#fff}
.hang .k.miss{background:#FBE3E3;border-color:#C93B3B;color:#8E2626}
.lo{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;width:100%;max-width:300px}
.lo .cell{aspect-ratio:1;border-radius:8px;border:1px solid rgba(11,43,74,.12);cursor:pointer;background:#31435A}
.lo .cell.on{background:#F2B705;box-shadow:0 0 12px rgba(242,183,5,.7)}

@keyframes pop{0%{transform:scale(.97)}60%{transform:scale(1.02)}100%{transform:scale(1)}}
@media (prefers-reduced-motion: reduce){*{animation:none!important;transition:none!important}}
`;

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function shell({ title, emoji, fnSrc, data }) {
  let json = 'null';
  try {
    json = JSON.stringify(data == null ? null : data).split('<').join('\\u003c');
  } catch { json = 'null'; }
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)} — ${config.botName}</title><style>${CSS}</style></head><body>
<div class="card">
  <header class="head">
    <div class="badge">${esc(emoji)}</div>
    <div class="titles"><h1 class="title">${esc(title)}</h1><p class="kicker">NERO-MD GAME</p></div>
  </header>
  <div id="game"></div>
  <footer class="foot"><span id="status"></span><button id="again" class="ghost" type="button">Ulangi</button></footer>
</div>
<script>
var DATA=${json};
function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e;}
function setStatus(s){var s2=document.getElementById('status');if(s2)s2.textContent=s;}
var again=null;document.getElementById('again').onclick=function(){if(again)again();};
var ctx={el:el,status:setStatus,onRestart:function(f){again=f;}};
(${fnSrc})(document.getElementById('game'),ctx);
</script>
</body></html>`;
}

// Mesin kuis generik (di-stringify ke kartu). Memakai DATA.questions.
function quizGame(root, ctx) {
  var E = ctx.el, i = 0, score = 0, locked = false;
  var qs = (DATA && DATA.questions) || [];
  var L = ['A', 'B', 'C', 'D', 'E', 'F'];
  function reset() { i = 0; score = 0; locked = false; draw(); }
  function draw() {
    root.innerHTML = '';
    if (i >= qs.length) {
      var r = E('div', 'result');
      var perfect = score === qs.length;
      r.appendChild(E('div', 'mark', perfect ? '🏆' : '✅'));
      r.appendChild(E('div', 'big', score + '/' + qs.length));
      r.appendChild(E('div', 'lbl', perfect ? 'Sempurna, semua benar!' : 'Tekan Ulangi untuk main lagi'));
      root.appendChild(r);
      ctx.status('Selesai');
      return;
    }
    var q = qs[i];
    var wrap = E('div', 'quiz');
    var head = E('div', 'qhead');
    head.appendChild(E('span', '', 'Soal ' + (i + 1) + ' dari ' + qs.length));
    head.appendChild(E('span', 'qscore', 'Skor ' + score));
    wrap.appendChild(head);
    if (q.img) { var im = document.createElement('img'); im.className = 'qimg'; im.src = q.img; im.alt = ''; wrap.appendChild(im); }
    if (q.flag) wrap.appendChild(E('div', 'qflag', q.flag));
    var panel = E('div', 'qpanel');
    panel.appendChild(E('p', 'q', q.q));
    wrap.appendChild(panel);
    var opts = E('div', 'opts');
    q.options.forEach(function (o, idx) {
      var b = E('button', 'opt');
      b.appendChild(E('span', 'idx', L[idx] || String(idx + 1)));
      b.appendChild(E('span', 'txt', o));
      b.onclick = function () {
        if (locked) return; locked = true;
        var all = opts.children;
        for (var k = 0; k < all.length; k++) all[k].disabled = true;
        if (idx === q.answer) { b.className = 'opt ok'; score++; ctx.status('Benar'); }
        else {
          b.className = 'opt no';
          if (all[q.answer]) all[q.answer].className = 'opt ok';
          ctx.status('Salah');
        }
        setTimeout(function () { i++; locked = false; draw(); }, 900);
      };
      opts.appendChild(b);
    });
    wrap.appendChild(opts);
    root.appendChild(wrap);
    ctx.status('');
  }
  ctx.onRestart(reset); reset();
}

function renderBoard(impl, title, emoji) {
  const fn = board[impl];
  if (!fn) throw new Error('game tidak ditemukan: ' + impl);
  return shell({ title, emoji, fnSrc: fn.toString(), data: null });
}

function renderQuiz(data) {
  return shell({ title: data.title, emoji: data.emoji, fnSrc: quizGame.toString(), data: { questions: data.questions } });
}

module.exports = { renderBoard, renderQuiz, shell, quizGame, CSS };