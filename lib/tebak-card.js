// Kartu "Tebak Angka" — SEPENUHNYA interaktif di dalam kartu rich (HTML + JS).
// Satu perintah (.tebak) mengirim kartu; pemain memilih mode & mengetik lewat keypad,
// bot tidak dipakai lagi. Memakai gaya visual yang sama dengan kuis (paper + navy).
const { CSS } = require('./games/render');
const config = require('../config');

const TB_CSS = `
.tb-modes{display:grid;grid-template-columns:repeat(4,1fr);gap:7px}
.tb-mode{border:1.5px solid rgba(11,43,74,.22);background:#fff;color:#0B2B4A;font:inherit;font-weight:800;
  font-size:12px;padding:9px 0;border-radius:10px;cursor:pointer}
.tb-mode.on{background:#0B2B4A;color:#F2B705;border-color:#0B2B4A}
.tb-info{display:flex;justify-content:space-between;align-items:center;font-size:11.5px;font-weight:800;color:#5C7086;margin-top:10px}
.tb-dots{display:flex;gap:5px}
.tb-dot{width:9px;height:9px;border-radius:50%;background:#C8D6E8}
.tb-dot.live{background:#1E63E6}
.tb-display{margin-top:10px;background:#0B2B4A;color:#F2B705;border-radius:14px;padding:12px;text-align:center;
  font-weight:900;font-size:34px;letter-spacing:3px;min-height:64px;display:flex;align-items:center;justify-content:center}
.tb-msg{margin-top:10px;background:#fff;border-left:4px solid #1E63E6;border-radius:0 12px 12px 0;
  padding:10px 12px;font-size:14px;font-weight:700;color:#0B2B4A;min-height:44px;display:flex;align-items:center}
.tb-msg.ok{border-left-color:#0E8A5F;background:#EAF8F1;color:#0E6E4B}
.tb-msg.bad{border-left-color:#C93B3B;background:#FBE3E3;color:#8E2626}
.tb-pad{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:11px}
.tb-key{border:1.5px solid rgba(11,43,74,.2);background:#fff;color:#0B2B4A;font:inherit;font-weight:800;
  font-size:19px;padding:12px 0;border-radius:12px;cursor:pointer}
.tb-key:active{transform:translateY(1px)}
.tb-key.del{background:#FBE3E3;border-color:#C93B3B;color:#8E2626;font-size:16px}
.tb-key.go{background:#0E8A5F;border-color:#0E8A5F;color:#fff;font-size:15px;letter-spacing:.5px}
`;

function tebakRichHtml() {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Tebak Angka — ${config.botName}</title><style>${CSS}${TB_CSS}</style></head><body>
<div class="card">
  <header class="head">
    <div class="badge">🎯</div>
    <div class="titles"><h1 class="title">Tebak Angka</h1><p class="kicker">NERO-MD GAME</p></div>
  </header>
  <div id="game" style="margin-top:12px"></div>
  <footer class="foot"><span id="status"></span><button id="again" class="ghost" type="button">Ulangi</button></footer>
</div>
<script>
(function(){
  var E=function(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e;};
  var root=document.getElementById('game'),statusEl=document.getElementById('status');
  var MODES=[['easy','Easy',1,50,10],['normal','Normal',1,100,7],['hard','Hard',1,500,8],['extreme','Extreme',1,1000000,15]];
  var S={mode:'normal',min:1,max:100,maxTry:7,target:0,used:0,typed:'',over:false,msg:'Pilih angka lalu tekan Tebak.',msgType:''};
  try{window.__tb=S;}catch(e){}
  function cfg(m){for(var i=0;i<MODES.length;i++)if(MODES[i][0]===m)return MODES[i];return MODES[1];}
  function rnd(a,b){return Math.floor(a+Math.random()*(b-a+1));}
  function setMsg(t,ty){S.msg=t;S.msgType=ty||'';}
  function start(mode){
    var c=cfg(mode);S.mode=mode;S.min=c[2];S.max=c[3];S.maxTry=c[4];
    S.target=rnd(S.min,S.max);S.used=0;S.typed='';S.over=false;setMsg('Rentang '+S.min+'–'+S.max+'. Tebak angkanya!','');
    draw();
  }
  function draw(){
    root.innerHTML='';
    var wrap=E('div','board');
    var modes=E('div','tb-modes');
    MODES.forEach(function(m){var b=E('button','tb-mode'+(m[0]===S.mode?' on':''),m[1]);b.onclick=function(){start(m[0]);};modes.appendChild(b);});
    wrap.appendChild(modes);
    var info=E('div','tb-info');
    info.appendChild(E('span','','Rentang '+S.min+'–'+S.max+' · sisa '+Math.max(0,S.maxTry-S.used)));
    var dots=E('div','tb-dots');
    for(var i=0;i<S.maxTry;i++){dots.appendChild(E('span','tb-dot'+(i<S.maxTry-S.used?' live':'')));}
    info.appendChild(dots);wrap.appendChild(info);
    wrap.appendChild(E('div','tb-display',S.typed||'—'));
    var msg=E('div','tb-msg'+(S.msgType?' '+S.msgType:''),S.msg);wrap.appendChild(msg);
    var pad=E('div','tb-pad');
    ['1','2','3','4','5','6','7','8','9','del','0','go'].forEach(function(k){
      var label=k==='del'?'Hapus':(k==='go'?'Tebak':k);
      var cls='tb-key'+(k==='del'?' del':'')+(k==='go'?' go':'');
      var b=E('button',cls,label);b.onclick=function(){press(k);};pad.appendChild(b);
    });
    wrap.appendChild(pad);root.appendChild(wrap);
    statusEl.textContent='Mode '+cfg(S.mode)[1]+(S.over?' · selesai':'');
  }
  function press(k){
    if(S.over)return;
    if(k==='del'){S.typed=S.typed.slice(0,-1);draw();return;}
    if(k==='go'){guess();return;}
    if(S.typed.length>=7)return;
    if(S.typed===''&&k==='0')return;
    S.typed+=k;draw();
  }
  function guess(){
    if(S.over)return;
    if(!S.typed){setMsg('Masukkan angka dulu.','bad');draw();return;}
    var n=parseInt(S.typed,10);
    if(isNaN(n)||n<S.min||n>S.max){setMsg('Angka harus di antara '+S.min+' dan '+S.max+'.','bad');draw();return;}
    S.used++;
    if(n===S.target){S.over=true;setMsg('Benar! 🎉 Angka rahasianya '+S.target+', dalam '+S.used+' tebakan.','ok');draw();return;}
    var left=S.maxTry-S.used;
    if(left<=0){S.over=true;setMsg('Kesempatan habis. Angka rahasianya '+S.target+'.','bad');draw();return;}
    if(n<S.target)setMsg('Terlalu kecil! Angkanya lebih besar dari '+n+'.','bad');
    else setMsg('Terlalu besar! Angkanya lebih kecil dari '+n+'.','bad');
    S.typed='';draw();
  }
  document.getElementById('again').onclick=function(){start(S.mode);};
  start('normal');
})();
</script>
</body></html>`;
}

module.exports = { tebakRichHtml };