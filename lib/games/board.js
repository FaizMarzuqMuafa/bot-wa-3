// Game papan/puzzle client-side. Tiap fungsi di-stringify ke dalam kartu HTML.
// Signature: function(root, ctx)  ; ctx={el(tag,cls,text), status(text), onRestart(fn)}
// Hanya boleh memakai document / setTimeout / Math (tidak ada akses Node).

function tictactoe(root, ctx) {
  var E = ctx.el;
  var b, over;
  function reset() { b = [0,0,0,0,0,0,0,0,0]; over = false; draw(); ctx.status('Giliranmu — X'); }
  function L() { return [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]]; }
  function win(p) { var l = L(); for (var i = 0; i < 8; i++) { var a = l[i]; if (b[a[0]] === p && b[a[1]] === p && b[a[2]] === p) return true; } return false; }
  function full() { for (var i = 0; i < 9; i++) if (!b[i]) return false; return true; }
  function draw() {
    root.innerHTML = '';
    var g = E('div', 'ttt');
    for (var i = 0; i < 9; i++) (function (i) {
      var c = E('button', 'cell' + (b[i] === 1 ? ' x' : b[i] === 2 ? ' o' : ''), b[i] === 1 ? 'X' : b[i] === 2 ? 'O' : '');
      c.onclick = function () { play(i); };
      g.appendChild(c);
    })(i);
    root.appendChild(g);
  }
  function play(i) {
    if (over || b[i]) return;
    b[i] = 1; draw();
    if (win(1)) { over = true; ctx.status('Kamu menang! 🎉'); return; }
    if (full()) { over = true; ctx.status('Seri 🤝'); return; }
    ctx.status('Bot mikir…'); setTimeout(bot, 300);
  }
  function best() {
    var l = L();
    for (var p = 2; p >= 1; p--) for (var i = 0; i < 8; i++) {
      var a = l[i], e = -1, c = 0;
      for (var j = 0; j < 3; j++) { if (b[a[j]] === p) c++; else if (!b[a[j]]) e = a[j]; }
      if (c === 2 && e >= 0) return e;
    }
    if (!b[4]) return 4;
    var cs = [0,2,6,8]; for (var k = 0; k < 4; k++) if (!b[cs[k]]) return cs[k];
    for (var m = 0; m < 9; m++) if (!b[m]) return m; return -1;
  }
  function bot() {
    var mv = best(); if (mv < 0) return;
    b[mv] = 2; draw();
    if (win(2)) { over = true; ctx.status('Bot menang 😅'); return; }
    if (full()) { over = true; ctx.status('Seri 🤝'); return; }
    ctx.status('Giliranmu — X');
  }
  ctx.onRestart(reset); reset();
}

function connect4(root, ctx) {
  var E = ctx.el, R = 6, C = 7, g, over;
  function reset() { g = []; for (var r = 0; r < R; r++) { g.push([]); for (var c = 0; c < C; c++) g[r].push(0); } over = false; draw(); ctx.status('Giliranmu 🔴'); }
  function low(c) { for (var r = R - 1; r >= 0; r--) if (!g[r][c]) return r; return -1; }
  function full() { for (var c = 0; c < C; c++) if (low(c) >= 0) return false; return true; }
  function win(p) {
    for (var r = 0; r < R; r++) for (var c = 0; c < C; c++) {
      if (g[r][c] !== p) continue;
      if (c + 3 < C && g[r][c+1] === p && g[r][c+2] === p && g[r][c+3] === p) return true;
      if (r + 3 < R && g[r+1][c] === p && g[r+2][c] === p && g[r+3][c] === p) return true;
      if (r + 3 < R && c + 3 < C && g[r+1][c+1] === p && g[r+2][c+2] === p && g[r+3][c+3] === p) return true;
      if (r + 3 < R && c - 3 >= 0 && g[r+1][c-1] === p && g[r+2][c-2] === p && g[r+3][c-3] === p) return true;
    }
    return false;
  }
  function draw() {
    root.innerHTML = '';
    var d = E('div', 'c4');
    for (var c = 0; c < C; c++) (function (c) {
      var col = E('button', 'c4col');
      for (var r = 0; r < R; r++) col.appendChild(E('div', 'c4cell' + (g[r][c] === 1 ? ' p1' : g[r][c] === 2 ? ' p2' : '')));
      col.onclick = function () { drop(c); };
      d.appendChild(col);
    })(c);
    root.appendChild(d);
  }
  function drop(c) {
    if (over) return; var r = low(c); if (r < 0) return;
    g[r][c] = 1; draw();
    if (win(1)) { over = true; ctx.status('Kamu menang! 🎉'); return; }
    if (full()) { over = true; ctx.status('Seri 🤝'); return; }
    ctx.status('Bot mikir…'); setTimeout(bot, 300);
  }
  function bot() {
    var order = [3,2,4,1,5,0,6];
    for (var p = 2; p >= 1; p--) for (var i = 0; i < C; i++) {
      var c = order[i], r = low(c); if (r < 0) continue;
      g[r][c] = p; var ok = win(p); g[r][c] = 0;
      if (ok) { g[r][c] = 2; draw(); if (win(2)) { over = true; ctx.status('Bot menang 😅'); } else ctx.status('Giliranmu 🔴'); return; }
    }
    for (var j = 0; j < C; j++) { var c2 = order[j], r2 = low(c2); if (r2 >= 0) { g[r2][c2] = 2; draw(); ctx.status('Giliranmu 🔴'); return; } }
  }
  ctx.onRestart(reset); reset();
}

function gomoku(root, ctx) {
  var E = ctx.el, N = 9, b, over, last;
  function reset() { b = []; for (var i = 0; i < N * N; i++) b.push(0); over = false; last = -1; draw(); ctx.status('Kamu ⚫ — taruh 5 berurutan'); }
  function idx(x, y) { return y * N + x; }
  function win(p, x, y) {
    var dirs = [[1,0],[0,1],[1,1],[1,-1]];
    for (var d = 0; d < 4; d++) {
      var c = 1, dx = dirs[d][0], dy = dirs[d][1];
      for (var s = 1; s < 5; s++) { var nx = x + dx*s, ny = y + dy*s; if (nx<0||ny<0||nx>=N||ny>=N||b[idx(nx,ny)]!==p) break; c++; }
      for (var s2 = 1; s2 < 5; s2++) { var nx2 = x - dx*s2, ny2 = y - dy*s2; if (nx2<0||ny2<0||nx2>=N||ny2>=N||b[idx(nx2,ny2)]!==p) break; c++; }
      if (c >= 5) return true;
    }
    return false;
  }
  function draw() {
    root.innerHTML = '';
    var g = E('div', 'gomoku');
    for (var i = 0; i < N * N; i++) (function (i) {
      var x = i % N, y = (i / N) | 0;
      var c = E('button', 'cell', b[i] === 1 ? '⚫' : b[i] === 2 ? '⚪' : '');
      c.onclick = function () { place(x, y); };
      g.appendChild(c);
    })(i);
    root.appendChild(g);
  }
  function place(x, y) {
    if (over || b[idx(x,y)]) return;
    b[idx(x,y)] = 1; draw();
    if (win(1, x, y)) { over = true; ctx.status('Kamu menang! 🎉'); return; }
    ctx.status('Bot mikir…'); setTimeout(function () { bot(); }, 250);
  }
  function bot() {
    var cands = [];
    for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) if (!b[idx(x,y)]) {
      var sc = 0;
      for (var d = 0; d < 8; d++) { var dx = [1,0,1,-1,1,0,-1,-1][d], dy = [0,1,1,1,-1,-1,0,-1][d]; for (var s = 1; s < 3; s++) { var nx=x+dx*s, ny=y+dy*s; if(nx<0||ny<0||nx>=N||ny>=N)break; if(b[idx(nx,ny)])sc++; } }
      cands.push([sc, x, y]);
    }
    cands.sort(function (a, c) { return c[0] - a[0]; });
    var pickc = cands[Math.floor(Math.random()*Math.min(4,cands.length))];
    if (!pickc) { over = true; ctx.status('Seri'); return; }
    var X = pickc[1], Y = pickc[2];
    b[idx(X,Y)] = 2; draw();
    if (win(2, X, Y)) { over = true; ctx.status('Bot menang 😅'); return; }
    ctx.status('Giliranmu ⚫');
  }
  ctx.onRestart(reset); reset();
}

function nim(root, ctx) {
  var E = ctx.el, n, over;
  function reset() { n = 21; over = false; draw(); ctx.status('Ambil 1-3. Yang mengambil TERAKHIR kalah.'); }
  function draw() {
    root.innerHTML = '';
    var w = E('div', 'board');
    var info = E('div', 'gbig', String(n));
    w.appendChild(info);
    var r = E('div', 'row');
    for (var k = 1; k <= 3; k++) (function (k) {
      var b = E('button', 'gbtn', 'Ambil ' + k);
      b.onclick = function () { take(k); };
      r.appendChild(b);
    })(k);
    w.appendChild(r);
    root.appendChild(w);
  }
  function take(k) {
    if (over || k > n) return;
    n -= k; draw();
    if (n === 0) { over = true; ctx.status('Kamu mengambil terakhir — kamu KALAH 😅'); return; }
    ctx.status('Bot mikir…'); setTimeout(bot, 300);
  }
  function bot() {
    var move = n % 4; if (move === 0) move = 1;
    if (move > n) move = n;
    n -= move; draw();
    if (n === 0) { over = true; ctx.status('Bot mengambil terakhir — kamu MENANG 🎉'); return; }
    ctx.status('Sisa ' + n + '. Ambil 1-3.');
  }
  ctx.onRestart(reset); reset();
}

function minesweeper(root, ctx) {
  var E = ctx.el, N = 9, MINES = 10, cells, open, flag, flagMode, over;
  function reset() {
    cells = []; open = []; flag = []; flagMode = false; over = false;
    for (var i = 0; i < N * N; i++) { cells.push(0); open.push(false); flag.push(false); }
    var placed = 0; while (placed < MINES) { var k = Math.floor(Math.random() * N * N); if (cells[k] !== -1) { cells[k] = -1; placed++; } }
    for (var i2 = 0; i2 < N * N; i2++) if (cells[i2] !== -1) {
      var x = i2 % N, y = (i2 / N) | 0, c = 0;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < N && ny < N && cells[ny * N + nx] === -1) c++; }
      cells[i2] = c;
    }
    draw(); ctx.status('Buka semua kotak aman. Toggle 🚩 untuk menandai bom.');
  }
  function draw() {
    root.innerHTML = '';
    var w = E('div', 'board');
    var f = E('button', 'gbtn' + (flagMode ? ' on' : ''), flagMode ? '🚩 Mode Flag: ON' : '🚩 Mode Flag: OFF');
    f.onclick = function () { flagMode = !flagMode; draw(); };
    w.appendChild(f);
    var g = E('div', 'ms');
    for (var i = 0; i < N * N; i++) (function (i) {
      var c = E('button', 'cell');
      if (open[i]) { c.className = 'cell open'; if (cells[i] > 0) c.textContent = cells[i]; else if (cells[i] === -1) { c.className = 'cell mine'; c.textContent = '💣'; } }
      else if (flag[i]) { c.className = 'cell flag'; c.textContent = '🚩'; }
      c.onclick = function () { tap(i); };
      g.appendChild(c);
    })(i);
    w.appendChild(g); root.appendChild(w);
  }
  function tap(i) {
    if (over || open[i]) return;
    if (flagMode) { flag[i] = !flag[i]; draw(); return; }
    if (flag[i]) return;
    if (cells[i] === -1) { open[i] = true; over = true; draw(); ctx.status('💥 Kena bom! Coba lagi.'); return; }
    flood(i); draw();
    var allOpen = true; for (var k = 0; k < N * N; k++) if (cells[k] !== -1 && !open[k]) allOpen = false;
    if (allOpen) { over = true; ctx.status('🎉 Bersih! Semua kotak aman terbuka.'); }
  }
  function flood(i) {
    var stack = [i];
    while (stack.length) {
      var k = stack.pop(); if (open[k] || cells[k] === -1) continue; open[k] = true;
      if (cells[k] === 0) { var x = k % N, y = (k / N) | 0; for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < N && ny < N) { var id = ny * N + nx; if (!open[id] && cells[id] !== -1) stack.push(id); } } }
    }
  }
  ctx.onRestart(reset); reset();
}

function g2048(root, ctx) {
  var E = ctx.el, b, over, score;
  function reset() { b = []; for (var i = 0; i < 16; i++) b.push(0); over = false; score = 0; add(); add(); draw(); ctx.status('Gabungkan angka sampai 2048!'); }
  function add() { var e = []; for (var i = 0; i < 16; i++) if (!b[i]) e.push(i); if (!e.length) return; b[e[Math.floor(Math.random()*e.length)]] = Math.random() < 0.9 ? 2 : 4; }
  function draw() {
    root.innerHTML = '';
    var w = E('div', 'board');
    var sc = E('div', 'gsub', 'Skor: ' + score); w.appendChild(sc);
    var g = E('div', 'g2048');
    for (var i = 0; i < 16; i++) { var c = E('div', 'cell', b[i] ? String(b[i]) : ''); g.appendChild(c); }
    w.appendChild(g);
    var ar = E('div', 'arrows');
    var layout = [null,['▲','up'],null,['◀','left'],null,['▶','right'],null,['▼','down'],null];
    for (var k = 0; k < 9; k++) {
      if (!layout[k]) { ar.appendChild(E('div')); }
      else (function (k) { var bt = E('button', 'gbtn', layout[k][0]); bt.onclick = function () { move(layout[k][1]); }; ar.appendChild(bt); })(k);
    }
    w.appendChild(ar); root.appendChild(w);
  }
  function slide(row) {
    var a = row.filter(function (v) { return v; });
    for (var i = 0; i < a.length - 1; i++) if (a[i] === a[i+1]) { a[i] *= 2; score += a[i]; a.splice(i+1, 1); }
    while (a.length < 4) a.push(0);
    return a;
  }
  function move(dir) {
    if (over) return;
    var old = b.slice();
    for (var i = 0; i < 4; i++) {
      var line;
      if (dir === 'left') line = [b[i*4], b[i*4+1], b[i*4+2], b[i*4+3]];
      else if (dir === 'right') line = [b[i*4+3], b[i*4+2], b[i*4+1], b[i*4]];
      else if (dir === 'up') line = [b[i], b[i+4], b[i+8], b[i+12]];
      else line = [b[i+12], b[i+8], b[i+4], b[i]];
      var s = slide(line);
      if (dir === 'left') { b[i*4]=s[0];b[i*4+1]=s[1];b[i*4+2]=s[2];b[i*4+3]=s[3]; }
      else if (dir === 'right') { b[i*4+3]=s[0];b[i*4+2]=s[1];b[i*4+1]=s[2];b[i*4]=s[3]; }
      else if (dir === 'up') { b[i]=s[0];b[i+4]=s[1];b[i+8]=s[2];b[i+12]=s[3]; }
      else { b[i+12]=s[0];b[i+8]=s[1];b[i+4]=s[2];b[i]=s[3]; }
    }
    if (b.join(',') !== old.join(',')) add();
    draw();
    if (b.indexOf(2048) >= 0) { over = true; ctx.status('🎉 Kamu membuat 2048!'); }
  }
  ctx.onRestart(reset); reset();
}

function hangman(root, ctx) {
  var E = ctx.el, words = ['KOMPUTER','JAKARTA','SEPEDA','MATAHARI','GUNUNG','PANTAI','KUCING','SEKOLAH','BURUNG','PELANGI','NUSANTARA','KOPI','SAMUDRA','BINTANG','ROBOT'];
  var word, guessed, lives, over;
  function reset() {
    word = words[Math.floor(Math.random() * words.length)];
    guessed = {}; lives = 6; over = false; draw();
    ctx.status('Tebak huruf. Nyawa: ' + lives);
  }
  function draw() {
    root.innerHTML = '';
    var w = E('div', 'board');
    var t = ''; for (var i = 0; i < word.length; i++) t += (guessed[word[i]] ? word[i] : '_') + ' ';
    w.appendChild(E('div', 'gbig', t));
    var k = E('div', 'hang');
    for (var c = 65; c <= 90; c++) (function (c) {
      var ch = String.fromCharCode(c);
      var btn = E('button', 'k', ch);
      if (guessed[ch] === true) btn.className = 'k hit';
      else if (guessed[ch] === false) btn.className = 'k miss';
      btn.onclick = function () { guess(ch); };
      k.appendChild(btn);
    })(c);
    w.appendChild(k); root.appendChild(w);
  }
  function guess(ch) {
    if (over || ch in guessed) return;
    var hit = false;
    for (var i = 0; i < word.length; i++) if (word[i] === ch) hit = true;
    guessed[ch] = hit;
    if (!hit) lives--;
    draw();
    var done = true; for (var i2 = 0; i2 < word.length; i2++) if (!guessed[word[i2]]) done = false;
    if (done) { over = true; ctx.status('🎉 Benar! Kata: ' + word); return; }
    if (lives <= 0) { over = true; ctx.status('💀 Habis. Kata: ' + word); return; }
    ctx.status('Nyawa: ' + lives);
  }
  ctx.onRestart(reset); reset();
}

function lightsout(root, ctx) {
  var E = ctx.el, N = 5, g, over, moves;
  function reset() {
    g = []; for (var i = 0; i < N*N; i++) g.push(0);
    for (var k = 0; k < 8; k++) { var x = Math.floor(Math.random()*N), y = Math.floor(Math.random()*N); flip(x, y); }
    over = false; moves = 0; draw(); ctx.status('Matikan semua lampu.');
  }
  function flip(x, y) {
    var d = [[0,0],[1,0],[-1,0],[0,1],[0,-1]];
    for (var i = 0; i < 5; i++) { var nx = x+d[i][0], ny = y+d[i][1]; if (nx>=0&&ny>=0&&nx<N&&ny<N) g[ny*N+nx] ^= 1; }
  }
  function draw() {
    root.innerHTML = '';
    var w = E('div', 'board');
    w.appendChild(E('div', 'gsub', 'Langkah: ' + moves));
    var d = E('div', 'lo');
    for (var i = 0; i < N*N; i++) (function (i) {
      var x = i % N, y = (i / N) | 0;
      var c = E('button', 'cell' + (g[i] ? ' on' : ''));
      c.onclick = function () { if (over) return; flip(x, y); moves++; draw(); check(); };
      d.appendChild(c);
    })(i);
    w.appendChild(d); root.appendChild(w);
  }
  function check() {
    var on = 0; for (var i = 0; i < N*N; i++) if (g[i]) on++;
    if (!on) { over = true; ctx.status('🎉 Semua lampu mati! ' + moves + ' langkah.'); }
  }
  ctx.onRestart(reset); reset();
}

module.exports = { tictactoe, connect4, gomoku, nim, minesweeper, g2048, hangman, lightsout };