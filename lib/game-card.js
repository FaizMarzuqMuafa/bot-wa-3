// Kartu game "Lempar Burung" — SEPENUHNYA interaktif di dalam kartu rich (HTML).
// Satu perintah (.lemparburung) mengirim kartu; seluruh permainan (stage 1-15, geser
// katapel, fisika, menang/kalah, animasi) berjalan di webview klien lewat <canvas> + JS.
// Tidak butuh command lanjutan ke bot.
const config = require('../config');
const STAGE_COUNT = 15;

function birdRichHtml(opts = {}) {
  const start = Math.max(1, Math.min(STAGE_COUNT, Number(opts.stage) || 1));
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Lempar Burung — ${config.botName}</title><style>
html,body{margin:0;padding:0;background:transparent;-webkit-tap-highlight-color:transparent}
.wrap{width:100%;font-family:system-ui,-apple-system,sans-serif}
.stage{position:relative;width:100%;border-radius:16px;overflow:hidden;background:#79BEF0;box-shadow:0 6px 20px rgba(0,0,0,.18)}
canvas{display:block;width:100%;height:auto;touch-action:none}
.cap{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:10px 2px 6px;font-size:12px;font-weight:700;color:#5c7086}
.cap .l{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cap .r{white-space:nowrap;color:#123a63}
.grid{display:grid;grid-template-columns:repeat(5,1fr);gap:8px}
.st{appearance:none;border:0;border-radius:12px;padding:13px 0;font-weight:800;font-size:15px;font-family:inherit;cursor:pointer;
  background:#e9eef5;color:#0b2b4a;box-shadow:0 2px 8px rgba(0,0,0,.12);transition:transform .06s}
.st:active{transform:translateY(1px)}
.st.on{background:linear-gradient(180deg,#31e07a,#1da851);color:#052e18;box-shadow:0 4px 14px rgba(37,211,102,.45)}
</style></head><body><div class="wrap">
<div class="stage"><canvas id="cv" width="1000" height="600"></canvas></div>
<div class="cap"><span class="l">Geser katapel, lepas untuk tembak</span><span class="r" id="lbl">Stage 1</span></div>
<div class="grid" id="grid"></div>
<script>
(function(){
  var cv=document.getElementById('cv'),ctx=cv.getContext('2d');
  var W=1000,H=600,GY=470,SX=132,SY=398,G=1500;
  var ST=[
    {b:5,p:[[520,440]]},
    {b:5,p:[[520,440],[700,440]]},
    {b:5,p:[[480,440],[660,440],[840,440]]},
    {b:4,p:[[560,440],[760,440]]},
    {b:4,p:[[520,440],[700,360],[860,440]]},
    {b:4,p:[[450,440],[620,440],[790,360]]},
    {b:4,p:[[520,360],[700,440],[860,360]]},
    {b:5,p:[[480,440],[640,360],[800,440],[900,440]]},
    {b:3,p:[[540,440],[700,440],[860,440]]},
    {b:3,p:[[460,360],[620,440],[780,360]]},
    {b:4,p:[[520,440],[680,360],[840,440],[920,360]]},
    {b:4,p:[[450,440],[610,440],[770,440],[910,360]]},
    {b:3,p:[[500,360],[660,440],[820,360],[920,440]]},
    {b:3,p:[[470,440],[630,360],[790,440],[910,360]]},
    {b:3,p:[[520,440],[660,360],[800,440],[920,360]]}
  ];
  var S={stage:1,birds:0,pigs:[],bird:null,aim:false,ax:SX,ay:SY,score:0,status:'aim',fx:[],msg:'',mc:'#8CFFC0',mt:0,last:0};
  try{window.__lb=S;}catch(e){}
  function rr(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
  function alive(){var a=0;for(var i=0;i<S.pigs.length;i++)if(!S.pigs[i].hit)a++;return a;}
  function sync(){var g=document.getElementById('grid');for(var i=0;i<g.children.length;i++){g.children[i].className='st'+(i+1===S.stage?' on':'');}document.getElementById('lbl').textContent='Stage '+S.stage;}
  function load(n){var c=ST[n-1];S.stage=n;S.birds=c.b;S.score=0;S.pigs=c.p.map(function(q){return{x:q[0],y:q[1],r:30,hit:false};});S.bird=null;S.aim=false;S.status='aim';S.fx=[];S.msg='';S.mt=0;S.ax=SX;S.ay=SY;sync();}
  function burst(x,y,n){for(var i=0;i<n;i++){var a=Math.random()*Math.PI*2,s=80+Math.random()*220;S.fx.push({x:x,y:y,vx:Math.cos(a)*s,vy:Math.sin(a)*s-120,t:0,life:.7+Math.random()*.5,c:'#7FC24A',kind:'p'});}}
  function confetti(){for(var i=0;i<90;i++){S.fx.push({x:Math.random()*W,y:-Math.random()*240,vx:(Math.random()-.5)*90,vy:120+Math.random()*180,t:0,life:3,c:['#FFD36B','#25D366','#3F86F5','#ff6b6b','#ffffff'][i%5],kind:'c',rot:Math.random()*6,vr:(Math.random()-.5)*10,w:10+Math.random()*8,h:14+Math.random()*10});}}
  function rain(){for(var i=0;i<140;i++){S.fx.push({x:Math.random()*W,y:-Math.random()*460,vx:-40,vy:520+Math.random()*320,t:0,life:2,c:'rgba(190,220,255,.85)',kind:'r'});}}
  function win(){if(S.status==='win')return;S.status='win';S.msg='MENANG!';S.mc='#8CFFC0';S.mt=0;confetti();}
  function lose(){if(S.status==='lose')return;S.status='lose';S.msg='KALAH';S.mc='#FF9A9A';S.mt=0;rain();}
  function landed(){if(S.status==='win'||S.status==='lose')return;if(alive()===0){win();return;}if(S.birds<=0){lose();return;}S.status='aim';S.ax=SX;S.ay=SY;}
  function shoot(){if(S.status!=='aim'||S.bird)return;var dx=SX-S.ax,dy=SY-S.ay,mag=Math.sqrt(dx*dx+dy*dy);if(mag<18)return;var K=7.4,vx=dx*K,vy=dy*K,sp=Math.sqrt(vx*vx+vy*vy),MX=1650;if(sp>MX){vx=vx/sp*MX;vy=vy/sp*MX;}S.bird={x:SX,y:SY,vx:vx,vy:vy,r:18};S.birds--;S.aim=false;S.status='fly';}
  function pt(e){var r=cv.getBoundingClientRect();var cx=(e.touches?e.touches[0].clientX:e.clientX);var cy=(e.touches?e.touches[0].clientY:e.clientY);return{x:(cx-r.left)*(W/r.width),y:(cy-r.top)*(H/r.height)};}
  function clampAim(p){var dx=p.x-SX,dy=p.y-SY,d=Math.sqrt(dx*dx+dy*dy),M=200;if(d>M){p.x=SX+dx/d*M;p.y=SY+dy/d*M;}S.ax=p.x;S.ay=p.y;}
  cv.addEventListener('pointerdown',function(e){if(S.status!=='aim')return;e.preventDefault();S.aim=true;clampAim(pt(e));});
  cv.addEventListener('pointermove',function(e){if(!S.aim)return;e.preventDefault();clampAim(pt(e));});
  function up(){if(!S.aim)return;S.aim=false;shoot();}
  cv.addEventListener('pointerup',function(e){e.preventDefault();up();});
  cv.addEventListener('pointercancel',function(){S.aim=false;S.ax=SX;S.ay=SY;});

  function drawBird(x,y,r){
    ctx.save();ctx.translate(x,y);
    ctx.fillStyle='#E23B3B';ctx.strokeStyle='#B32727';ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(0,0,r,0,7);ctx.fill();ctx.stroke();
    ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(-r*.32,-r*.2,r*.32,0,7);ctx.arc(r*.32,-r*.2,r*.32,0,7);ctx.fill();
    ctx.fillStyle='#1b1b1b';ctx.beginPath();ctx.arc(-r*.28,-r*.18,r*.13,0,7);ctx.arc(r*.36,-r*.18,r*.13,0,7);ctx.fill();
    ctx.fillStyle='#F5A623';ctx.strokeStyle='#D98A12';ctx.lineWidth=1.5;
    ctx.beginPath();ctx.moveTo(r*.2,r*.02);ctx.lineTo(r*.95,r*.2);ctx.lineTo(r*.2,r*.38);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.restore();
  }
  function drawPig(p){
    var x=p.x,y=p.y,r=p.r;
    if(p.hit){ctx.fillStyle='#9AA3A8';ctx.strokeStyle='#6E767B';}else{ctx.fillStyle='#7FC24A';ctx.strokeStyle='#4E9B32';}
    ctx.lineWidth=3;ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fill();ctx.stroke();
    if(p.hit){
      ctx.strokeStyle='#333';ctx.lineWidth=3;ctx.beginPath();
      ctx.moveTo(x-r*.32,y-r*.28);ctx.lineTo(x-r*.02,y+r*.02);ctx.moveTo(x-r*.02,y-r*.28);ctx.lineTo(x-r*.32,y+r*.02);ctx.stroke();
      ctx.beginPath();ctx.moveTo(x+r*.2,y-r*.1);ctx.lineTo(x+r*.5,y-r*.22);ctx.moveTo(x+r*.2,y+r*.12);ctx.lineTo(x+r*.5,y+r*.24);ctx.stroke();
    }else{
      ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(x-r*.28,y-r*.24,r*.26,0,7);ctx.arc(x+r*.28,y-r*.24,r*.26,0,7);ctx.fill();
      ctx.fillStyle='#1b1b1b';ctx.beginPath();ctx.arc(x-r*.26,y-r*.22,r*.11,0,7);ctx.arc(x+r*.3,y-r*.22,r*.11,0,7);ctx.fill();
      ctx.fillStyle='#A8D98A';ctx.strokeStyle='#4E9B32';ctx.lineWidth=2;
      ctx.beginPath();ctx.ellipse(x,y+r*.22,r*.3,r*.22,0,0,7);ctx.fill();ctx.stroke();
      ctx.fillStyle='#3f7a27';ctx.beginPath();ctx.arc(x-r*.1,y+r*.2,r*.06,0,7);ctx.arc(x+r*.1,y+r*.2,r*.06,0,7);ctx.fill();
    }
  }
  function drawTrajectory(){
    var dx=SX-S.ax,dy=SY-S.ay,mag=Math.sqrt(dx*dx+dy*dy);if(mag<18)return;
    var K=7.4,vx=dx*K,vy=dy*K,sp=Math.sqrt(vx*vx+vy*vy),MX=1650;if(sp>MX){vx=vx/sp*MX;vy=vy/sp*MX;}
    var x=SX,y=SY,dt=0.035;ctx.fillStyle='rgba(255,255,255,.9)';
    for(var i=0;i<46;i++){vy+=G*dt;x+=vx*dt;y+=vy*dt;if(y>GY||x>W)break;if(i%2===0){ctx.beginPath();ctx.arc(x,y,3,0,7);ctx.fill();}}
  }
  function drawHud(){
    ctx.save();
    ctx.fillStyle='rgba(4,22,94,.55)';rr(24,20,230,62,14);ctx.fill();
    ctx.fillStyle='#fff';ctx.font='800 26px system-ui,sans-serif';ctx.textAlign='left';ctx.textBaseline='middle';
    ctx.fillText('Lempar Burung',42,50);
    ctx.font='700 13px system-ui,sans-serif';ctx.fillStyle='#cfe0ff';ctx.fillText('${config.botName.toUpperCase()} ARCADE',42,72);
    // skor
    ctx.fillStyle='rgba(4,22,94,.55)';rr(W-300,20,276,62,14);ctx.fill();
    ctx.fillStyle='#fff';ctx.font='800 24px system-ui,sans-serif';ctx.fillText('SKOR',W-278,44);
    ctx.font='800 26px system-ui,sans-serif';ctx.fillStyle='#8CFFC0';ctx.fillText(String(S.score),W-278,70);
    // peluru
    ctx.fillStyle='#fff';ctx.font='700 14px system-ui,sans-serif';ctx.fillText('PELURU',W-150,40);
    for(var i=0;i<8;i++){ctx.beginPath();ctx.arc(W-140+i*18,64,6,0,7);ctx.fillStyle=i<S.birds?'#E23B3B':'rgba(255,255,255,.25)';ctx.fill();ctx.lineWidth=1.5;ctx.strokeStyle='rgba(255,255,255,.7)';ctx.stroke();}
    ctx.restore();
  }
  function render(){
    var g=ctx.createLinearGradient(0,0,0,GY);
    g.addColorStop(0,'#2E7DDB');g.addColorStop(.55,'#79BEF0');g.addColorStop(1,'#CFEBFF');
    ctx.fillStyle=g;ctx.fillRect(0,0,W,GY);
    ctx.fillStyle='rgba(255,243,176,.95)';ctx.beginPath();ctx.arc(825,150,58,0,7);ctx.fill();
    ctx.fillStyle='rgba(255,243,176,.28)';ctx.beginPath();ctx.arc(825,150,82,0,7);ctx.fill();
    ctx.fillStyle='rgba(255,255,255,.85)';ctx.beginPath();ctx.arc(210,140,34,0,7);ctx.arc(250,128,44,0,7);ctx.arc(298,146,30,0,7);ctx.fill();
    ctx.beginPath();ctx.arc(700,108,30,0,7);ctx.arc(738,96,40,0,7);ctx.arc(780,112,26,0,7);ctx.fill();
    // ground
    var gg=ctx.createLinearGradient(0,GY,0,H);gg.addColorStop(0,'#8FD156');gg.addColorStop(1,'#4E9B32');
    ctx.fillStyle=gg;ctx.fillRect(0,GY,W,H-GY);
    ctx.fillStyle='#6FBE3E';ctx.fillRect(0,GY,W,8);
    // platforms
    for(var i=0;i<S.pigs.length;i++){var p=S.pigs[i];if(p.y<430){var w=76,top=p.y+p.r;ctx.fillStyle='#B5793C';ctx.fillRect(p.x-w/2,top,w,GY-top);ctx.strokeStyle='#8B5A2B';ctx.lineWidth=3;ctx.strokeRect(p.x-w/2,top,w,GY-top);for(var yy=top+26;yy<GY;yy+=26){ctx.beginPath();ctx.moveTo(p.x-w/2,yy);ctx.lineTo(p.x+w/2,yy);ctx.stroke();}}}
    // pigs
    for(var j=0;j<S.pigs.length;j++)drawPig(S.pigs[j]);
    // slingshot
    ctx.strokeStyle='#8B5A2B';ctx.lineWidth=14;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(SX-16,GY);ctx.lineTo(SX,SY);ctx.lineTo(SX+16,GY);ctx.stroke();
    ctx.strokeStyle='#6E4520';ctx.lineWidth=11;
    ctx.beginPath();ctx.moveTo(SX-1,SY-4);ctx.lineTo(SX-22,SY-40);ctx.moveTo(SX+1,SY-4);ctx.lineTo(SX+22,SY-40);ctx.stroke();
    // aim / bird
    if(S.aim){ctx.strokeStyle='rgba(90,50,20,.9)';ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(SX-22,SY-40);ctx.lineTo(S.ax,S.ay);ctx.moveTo(SX+22,SY-40);ctx.lineTo(S.ax,S.ay);ctx.stroke();drawTrajectory();drawBird(S.ax,S.ay,18);}
    else if(S.bird){drawBird(S.bird.x,S.bird.y,S.bird.r);}
    else if(S.status==='aim'){drawBird(SX,SY,18);}
    // particles
    for(var k=0;k<S.fx.length;k++){var f=S.fx[k];if(f.kind==='c'){ctx.save();ctx.translate(f.x,f.y);ctx.rotate(f.rot);ctx.fillStyle=f.c;ctx.fillRect(-f.w/2,-f.h/2,f.w,f.h);ctx.restore();}else if(f.kind==='r'){ctx.fillStyle=f.c;ctx.fillRect(f.x,f.y,2,16);}else{ctx.fillStyle=f.c;ctx.globalAlpha=Math.max(0,1-f.t/f.life);ctx.beginPath();ctx.arc(f.x,f.y,5,0,7);ctx.fill();ctx.globalAlpha=1;}}
    drawHud();
    // big message
    if((S.status==='win'||S.status==='lose')&&S.mt<2.6){
      var t=S.mt,p=t<.25?t/.25:(t<1.1?1+ (t-.25)*.12:1.12-(t-1.1)*.12);if(p<.25)p=.25;
      ctx.save();ctx.globalAlpha=Math.min(1,t/.2)*(t>2?Math.max(0,(2.6-t)/.6):1);
      ctx.translate(W/2,H*0.46);ctx.scale(p,p);ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font='900 84px system-ui,sans-serif';ctx.lineWidth=10;ctx.strokeStyle='rgba(0,0,0,.45)';ctx.strokeText(S.msg,0,0);
      ctx.fillStyle=S.mc;ctx.fillText(S.msg,0,0);
      ctx.font='800 26px system-ui,sans-serif';ctx.fillStyle='#fff';
      if(S.status==='win')ctx.fillText('Tap stage untuk lanjut',0,72);
      else ctx.fillText('Tap stage untuk ulang',0,72);
      ctx.restore();
    }
  }
  function step(now){
    var dt=(now-S.last)/1000;S.last=now;if(!isFinite(dt)||dt<0)dt=0;if(dt>0.05)dt=0.05;
    var b=S.bird;
    if(b){
      b.vy+=G*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;
      for(var i=0;i<S.pigs.length;i++){var p=S.pigs[i];if(p.hit)continue;var dx=b.x-p.x,dy=b.y-p.y;if(Math.sqrt(dx*dx+dy*dy)<b.r+p.r-8){p.hit=true;S.score+=100;burst(p.x,p.y,18);break;}}
      if(alive()===0){S.bird=null;win();}
      else if(b.y+b.r>=GY){S.bird=null;landed();}
      else if(b.x>W+70||b.x<-70||b.y>H+70){S.bird=null;landed();}
    }
    for(var f=S.fx.length-1;f>=0;f--){var q=S.fx[f];q.t+=dt;if(q.t>=q.life){S.fx.splice(f,1);continue;}q.vy+=(q.kind==='p'?900:q.kind==='r'?0:60)*dt;q.x+=q.vx*dt;q.y+=q.vy*dt;if(q.kind==='c')q.rot+=q.vr*dt;}
    if(S.status==='win'||S.status==='lose')S.mt+=dt;
    render();
    requestAnimationFrame(step);
  }
  // stage buttons
  var grid=document.getElementById('grid');
  for(var s=1;s<=15;s++){var b2=document.createElement('button');b2.className='st';b2.type='button';b2.textContent=String(s);(function(n){b2.onclick=function(){load(n);};})(s);grid.appendChild(b2);}
  load(Math.max(1,Math.min(15,${start})));
  S.last=performance.now();
  requestAnimationFrame(step);
})();
</script>
</div></body></html>`;
}

module.exports = { birdRichHtml, STAGE_COUNT };