"use strict";
const $ = (id) => document.getElementById(id),
  cv = $("cv"),
  previewContext = cv.getContext("2d"),
  W = 1080;
let H = 1920;
let canvasRatio = "9:16";
function ratioValue(key=canvasRatio){
  if(key==="original"){const m=media[0], w=m?.videoWidth||m?.width, h=m?.videoHeight||m?.height;return w>0&&h>0?w/h:9/16;}
  const [w,h]=key.split(":").map(Number);return w>0&&h>0?w/h:9/16;
}
function exportDimensions(size=+$ ("res").value){
  const r=ratioValue(), even=n=>Math.max(2,Math.round(n/2)*2);
  return r>=1?{width:even(size*r),height:even(size)}:{width:even(size),height:even(size/r)};
}
function setCanvasRatio(key,{remap=true,refresh=true}={}){
  if(!["original","9:16","1:1","16:9","4:3","3:4","4:5","2:3","9:19.5","21:9"].includes(key))key="9:16";
  const prev=H, fraction=+$ ("ratio").value/prev;canvasRatio=key;H=Math.max(2,Math.round(W/ratioValue()/2)*2);
  const range=$("ratio");range.min=Math.max(2,Math.round(H*.1/2)*2);range.max=Math.round(H*.9/2)*2;range.value=Math.round(H*fraction/2)*2;
  if(remap&&prev!==H){for(const point of [bar,cap,cuePos])if(point)point[1]*=H/prev;if(manualY!=null)manualY*=H/prev;}
  if(cv.height!==H)cv.height=H;cv.style.setProperty("--video-aspect",String(W/H));
  if($("canvasRatio"))$("canvasRatio").value=key;
  $("previewRatio").textContent=key==="original"?"Original":key;
  $("linePos").max=H;
  if(H!==1920&&safeGuideEnabled){safeGuideEnabled=false;$("guideShow").checked=false;$("safeGuides").setAttribute("aria-pressed","false");$("safeGuides").classList.remove("active");}
  if(refresh){clearFinished();estimate();draw();}
}
let ctx = previewContext,
  outputTime = null,
  renderedSources = null;
const media = [null, null],
  views = [
    [0.5, 0.5, 1],
    [0.5, 0.5, 1],
  ],
  boxes = [],
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let split = true,
  logo = null,
  stamp = 0,
  logoBox,
  captionBox,
  drag,
  cap = null,
  bar = null,
  requestId = 0,
  busy = false;
const loadSerial = [0, 0];
// Preview has a clock even with only the secondary video. Export still requires a main clip.
function previewClock(){return media[0] || (split && media[1]?.play ? media[1] : null);}
function previewDuration(){const m=previewClock();return media[0] ? (typeof editedDuration==='function'?editedDuration():validTrim()?end()-start():0) : Number.isFinite(m?.duration)?m.duration:0;}
function previewPosition(){const m=previewClock();return media[0] ? (typeof editTime==='function'?editTime(m.currentTime):m.currentTime-start()) : m?.currentTime||0;}
let playbackEpoch=0;
function stopEditorPlayback(){++playbackEpoch;cancelAnimationFrame(requestId);requestId=0;for(const m of media)m?.pause?.();if(typeof syncExtraAudio==='function')syncExtraAudio(true);$('play').textContent='Play';}

let secondaryCredit = null;
let secondarySilent = false;
const topH = () => (split ? +$("ratio").value : H);
// Keep each source's last decoded frame while the decoder is seeking. Export uses
// its own timestamped frames and never falls back to this preview cache.
const previewFrames = new WeakMap();
function frameSource(n) {
  if (renderedSources) return renderedSources[n];
  const m = media[n];
  if (!m || !m.play) return m;
  let entry = previewFrames.get(m);
  if (m.readyState >= 2 && !m.seeking && m.videoWidth && m.videoHeight) {
    if (!entry) {
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 3840 / Math.max(m.videoWidth, m.videoHeight));
      canvas.width = Math.max(1, Math.round(m.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(m.videoHeight * scale));
      entry = {canvas, time: NaN, valid:false};
      previewFrames.set(m, entry);
    }
    if (entry.time !== m.currentTime || !entry.valid) {
      try {
        const c = entry.canvas.getContext("2d", {alpha:false});
        c.imageSmoothingQuality = "high";
        c.drawImage(m, 0, 0, entry.canvas.width, entry.canvas.height);
        entry.time = m.currentTime; entry.valid = true;
      } catch { /* Keep the last valid decoded frame. */ }
    }
  }
  return entry?.valid ? entry.canvas : (m.readyState >= 2 && !m.seeking ? m : null);
}
let blurEnabled = true,
  backdrop;
function band() {
  if (split || !blurEnabled) return null;
  const height = 2 * Math.round((H * Number($("sharp").value)) / 200);
  const y = 2 * Math.round(((H - height) * Number($("bandY").value)) / 200);
  return { y, height };
}
function setBlur(enabled) {
  blurEnabled = !!enabled;
  updateLayoutNote();
  $("fill").classList.toggle("active", !enabled);
  $("blurControls").hidden = !enabled;
  bar = null;
  draw();
}
// Canvas filter is absent on some mobile browsers. Use a bounded two-pass
// resampling fallback rather than silently drawing unblurred footage.
const blurSurfaces = new Map();
function blurFrame(source, strength, key) {
  if (!source || !(strength > 0)) return source;
  const w=source.videoWidth||source.naturalWidth||source.width,h=source.videoHeight||source.naturalHeight||source.height;
  if(!w||!h)return source;
  const factor=Math.min(1,1080/Math.max(w,h)),cw=Math.max(2,Math.round(w*factor)),ch=Math.max(2,Math.round(h*factor));
  let entry=blurSurfaces.get(key);if(!entry){entry={out:document.createElement('canvas'),small:document.createElement('canvas')};blurSurfaces.set(key,entry);}
  const {out,small}=entry;
  const owner=key==='background-1'||key===1?media[1]:media[0];const frameTime=owner?.currentTime;
  if(!renderedSources&&owner?.play&&owner.paused&&!owner.seeking&&entry.source===source&&entry.time===frameTime&&entry.strength===strength&&entry.w===cw&&entry.h===ch)return out;
  entry.source=source;entry.time=owner?.seeking?NaN:frameTime;entry.strength=strength;entry.w=cw;entry.h=ch;
  if(out.width!==cw)out.width=cw;if(out.height!==ch)out.height=ch;
  const c=out.getContext('2d');c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
  const radius=Math.max(.3, strength*.36*Math.max(cw,ch)/1080);
  // Native canvas blur is fast when available; fill edges by overscanning.
  if(typeof c.filter==='string'){
    c.save();c.filter=`blur(${radius}px)`;
    if(c.filter!=='none' && c.filter.includes('blur(')){
      c.clearRect(0,0,cw,ch);const pad=Math.ceil(radius*2.5);c.drawImage(source,-pad,-pad,cw+2*pad,ch+2*pad);c.restore();return out;
    }c.restore();
  }
  const reduction=Math.max(1, radius*.8);
  small.width=Math.max(2,Math.round(cw/reduction));small.height=Math.max(2,Math.round(ch/reduction));
  const sc=small.getContext('2d');sc.imageSmoothingEnabled=true;sc.imageSmoothingQuality='high';sc.drawImage(source,0,0,small.width,small.height);
  c.clearRect(0,0,cw,ch);c.drawImage(small,0,0,cw,ch);return out;
}
// Background is a separate layer: never blur the foreground video.
const footageGeometry = [null,null];
let alignmentGuides = null;
function blurredPicture(b) {
 const m=frameSource(0);if(m&&(!m.play||m.readyState>=2)){
  const active=typeof editForSpan==="function"?editForSpan(spanAtTime(outputTime==null?media[0]?.currentTime||0:start()+outputTime)):null;
  const fx=active?.fx||videoFx[0];const strength=Number(fx.clipBlur)|| (fx.effect==="blur"?Number(fx.strength):0);if(strength>0){const bg=blurFrame(m,strength,"backdrop"),w=bg.videoWidth||bg.naturalWidth||bg.width,h=bg.videoHeight||bg.naturalHeight||bg.height,k=Math.max(W/w,H/h);ctx.drawImage(bg,(W-w*k)/2,(H-h*k)/2,w*k,h*k);}
 }
 picture(0,b.y,b.height);
}
function footageHit(n,x,y){
 const g=footageGeometry[n];if(!g||y<g.clipY||y>g.clipY+g.clipH||x<0||x>W)return false;
 const dx=x-g.cx,dy=y-g.cy,c=Math.cos(g.angle),s=Math.sin(g.angle);
 return Math.abs(dx*c+dy*s)<=g.dw/2 && Math.abs(dy*c-dx*s)<=g.dh/2;
}
function footageBounds(n){
 const g=footageGeometry[n];if(!g)return null;
 const c=Math.abs(Math.cos(g.angle)),s=Math.abs(Math.sin(g.angle)),w=(g.dw*c+g.dh*s)/2,h=(g.dw*s+g.dh*c)/2;
 const l=Math.max(0,g.cx-w),r=Math.min(W,g.cx+w),t=Math.max(g.clipY,g.cy-h),b=Math.min(g.clipY+g.clipH,g.cy+h);
 return r>l&&b>t?[l,t,r-l,b-t]:null;
}
function paintAlignmentGuides(){
 if(!alignmentGuides||!drag||previewClean()||busy)return;
 const c=previewContext;c.save();c.strokeStyle=window.nstudioTheme?.accent||'#26e4e9';c.lineWidth=2*W/Math.max(1,cv.getBoundingClientRect().width);c.beginPath();
 if(alignmentGuides.x){c.moveTo(W/2,0);c.lineTo(W/2,H);}
 if(alignmentGuides.y!=null){c.moveTo(0,alignmentGuides.y);c.lineTo(W,alignmentGuides.y);}
 c.stroke();c.restore();
}
function snapDragCenter(x,y,localY=H/2){
 const tolerance=8*W/Math.max(1,cv.getBoundingClientRect().width);
 const target=[H/2,localY].sort((a,b)=>Math.abs(a-y)-Math.abs(b-y))[0];
 const sx=Math.abs(x-W/2)<=tolerance,sy=Math.abs(y-target)<=tolerance;
 alignmentGuides={x:sx,y:sy?target:null};return [sx?W/2:x,sy?target:y];
}
const start = () => +$("begin").value || 0;
const end = () =>
  $("end").value === "" ? media[0]?.duration || 0 : +$("end").value;
function validTrim() { return !!media[0] && Number.isFinite(start()) && Number.isFinite(end()) && start() >= 0 && end() > start() && end() <= media[0].duration + 0.01; }
function showStatus(t) {
  $("msg").textContent = t;
}
function reset() {
  cap = bar = manualY = cuePos = null;
  manualX = W/2;
  pinned = false;
  $("bandY").value = 50;
  fitSharp();
  $("width").value = W;
  $("bannerScale").value = 100;
  $("ratio").value = Math.round(H/4)*2;
  views.forEach((v) => v.splice(0, 3, 0.5, 0.5, 1));
  focusLayer(0);
  draw();
}
function mode(v) {
  $("framing").hidden = v;
  if (v !== split) {
    if(!media[0] && media[1])stopEditorPlayback();
    if (v) {
      normalMuted = $("mute0").checked;
      $("mute0").checked = splitMuted;
    } else {
      splitMuted = $("mute0").checked;
      $("mute0").checked = normalMuted;
    }
  }
  split = v;
  updateLayoutNote();
  $("normal").classList.toggle("active", !v);
  $("split").classList.toggle("active", v);
  $("ratioBox").hidden = $("fit").parentNode.hidden = !v;
  $("second").hidden = $("secondAudio").hidden = $("target").hidden = !v;
  $("singleLabel").hidden = v;
  $("below").parentNode.hidden = !v;
  mix();
  $("mainLabel").textContent = v ? "1   Main video · top" : "Main video";
  $("target").options[0].text = v ? "Top zoom" : "Video zoom";
  $("target").options[1].disabled = !v;
  if (media[1]?.pause) media[1].pause();
  focusLayer(0);
  sync();
  draw();
  updatePost();
}
function focusLayer(n) {
  $("zoom").disabled = false;
  $("target").selectedIndex = n;
  $("zoom").value = views[n][2];
  $("panX").value = Math.round(views[n][0]*100); $("panY").value = Math.round(views[n][1]*100);
  $("scaleNote").value = Math.round(views[n][2] * 100) + "%";
}
function picture(n, y, h, fx = {}) {
  const m = frameSource(n),
    v = views[n];
  if (!m || (m.play && m.readyState < 2)) {
    boxes[n] = [0, 0];
    if(!renderedSources)footageGeometry[n]=null;
    placeholder(n, y, h);
    return;
  }
  let w = m.videoWidth || m.naturalWidth || m.width,
    b = m.videoHeight || m.naturalHeight || m.height;
  const sx=w*(fx.left||0)/100, sy=b*(fx.top||0)/100;
  w -= sx+w*(fx.right||0)/100;
  b -= sy+b*(fx.bottom||0)/100;
  const fit=n && $("fit").checked, angle=(fx.rotation||0)*Math.PI/180;
  const cs=Math.abs(Math.cos(angle)), sn=Math.abs(Math.sin(angle));
  const scale=fit ? Math.min(W/(w*cs+b*sn),h/(w*sn+b*cs))*v[2] :
    Math.max((W*cs+h*sn)/w,(h*cs+W*sn)/b)*v[2];
  const dw=w*scale,dh=b*scale;
  const dx=Math.abs(dw-W*cs-h*sn),dy=Math.abs(dh-W*sn-h*cs);
  if(!renderedSources) boxes[n]=[dx,dy,angle];
  ctx.save();
  try {
    ctx.beginPath();ctx.rect(0,y,W,h);ctx.clip();
    const ox=dx*(.5-v[0]),oy=dy*(.5-v[1]);
    const cx=W/2+ox*Math.cos(angle)-oy*Math.sin(angle),cy=y+h/2+ox*Math.sin(angle)+oy*Math.cos(angle);
    if(!renderedSources)footageGeometry[n]={cx,cy,dw,dh,angle,clipY:y,clipH:h};
    const legacyBand=n===0&&!split&&band();
    const strength=legacyBand?0:(Number(fx.clipBlur)||(fx.effect==="blur"?Number(fx.strength):0));
    if(strength>0){
      const bg=blurFrame(m,strength,`background-${n}`),bw=bg.videoWidth||bg.naturalWidth||bg.width,bh=bg.videoHeight||bg.naturalHeight||bg.height;
      const by=y,bheight=h,k=Math.max(W/bw,bheight/bh);
      ctx.save();ctx.filter='none';ctx.drawImage(bg,(W-bw*k)/2,by+(bheight-bh*k)/2,bw*k,bh*k);ctx.restore();
    }
    ctx.translate(W/2,y+h/2);ctx.rotate(angle);
    ctx.drawImage(m,sx,sy,w,b,-dw/2+ox,-dh/2+oy,dw,dh);
  } finally { ctx.restore(); }
}
let lineY = null,
  manualY = null,
  manualX = 540,
  pinned = false,
  lineX = 0,
  lineW = W;
function neon(c) {
  lineY = null;
  if (!$("neon").checked) return;
  const b = band();
  const auto = captionBox
    ? captionBox[1] + captionBox[3] - 7
    : split
      ? (logoBox?.[1] ?? topH()) - 34
      : b
        ? b.y
        : 490;
  const thick = +$("thick").value;
  lineW = Math.round((W * +$("span").value) / 100);
  lineX = clamp(manualX - lineW / 2, 0, W - lineW);
  const y = (lineY = Math.round(
    clamp(
      pinned && split ? topH() : (manualY ?? auto),
      thick / 2,
      H - thick / 2,
    ),
  ));
  $("linePos").value = y;
  const color = $("tint").value,
    gain = +$("power").value / 100;
  const radius = thick / 2 + 5 + 24 * gain;
  c.save();
  c.beginPath();c.rect(0,0,W,H);c.clip();
  const grad=c.createLinearGradient(0,y-radius,0,y+radius);
  for(const [t,a] of [[0,0],[.18,.025],[.36,.16],[.5,.45],[.64,.16],[.82,.025],[1,0]])grad.addColorStop(t,color+Math.round(255*a*gain).toString(16).padStart(2,"0"));
  c.fillStyle=grad;c.fillRect(lineX,y-radius,lineW,2*radius);
  c.fillStyle=color;c.beginPath();c.roundRect(lineX,y-thick/2,lineW,thick,Math.min(thick/2,8));c.fill();
  c.globalAlpha=.42*gain;c.fillStyle="#fff";c.beginPath();c.roundRect(lineX+thick/2,y-Math.max(1,thick/8),Math.max(0,lineW-thick),Math.max(2,thick/4),1);c.fill();
  c.restore();
}
function currentEditTime(){
  const t=outputTime==null ? media[0]?.currentTime||0 : start()+outputTime;
  return typeof editTime==="function" && validTrim() ? editTime(t) : t-start();
}
function layers(c, part = "preview") {
  const showText =
    part === "intro" ||
    (part === "preview" &&
      (!+$("intro").value ||
        currentEditTime() <
          +$("intro").value));
  const h = topH(),
    bw = +$("width").value,
    bh =
      logo && $("mark").checked
        ? Math.min(h, Math.round((bw * logo.height) / logo.width * Number($("bannerScale").value)/100))
        : 0;
  const b = band(),
    low = 0,
    high = H;
  // X 1:1 with one video: banner along the bottom edge. With a split screen it sits on the split line, like 9:16.
  const pos = bar || [W/2, b ? b.y + b.height + bh * .33 : split ? h + bh * .33 : window.nstudioXLayout37?.on ? H : H * .775];
  const bottom = clamp(pos[1], low + bh, high);
  logoBox = bh
    ? [clamp(pos[0] - bw / 2, 0, W - bw), bottom - bh, bw, bh]
    : null;
  captionBox = null;
  if ($("text").value.trim()) {
    let sz = +$("size").value,
      lines,
      lh,
      wide;
    c.textAlign = "center";
    c.textBaseline = "middle";
    do {
      c.font = sz + "px Anton, sans-serif";
      lh = Math.round(sz * 1.31);
      lines = [];
      for (const p of $("text").value.trim().toUpperCase().split("\n")) {
        let line = "";
        for (const word of p.trim().split(/\s+/)) {
          if (line && c.measureText(line + " " + word).width > W * Number($("headlineWidth").value)/100) {
            lines.push(line);
            line = "";
          }
          line = (line + " " + word).trim();
        }
        if (line) lines.push(line);
      }
      wide = Math.max(...lines.map((l) => c.measureText(l).width)) + sz * 0.9;
      if (wide < W - 12 && lines.length * lh < h * 0.56) break;
      if (sz === 12) break;
      sz--;
    } while (sz >= 12);
    const height = lines.length * lh;
    const [cx, cy] = cap || [
      W/2,
      split
        ? $("below").checked
          ? h + (bh ? bh * .33 : 0) + 14 + height / 2
          : h - bh - 14 - height / 2
        : H * (350/1920),
    ];
    const x = clamp(cx, wide / 2 + 4, W - wide / 2 - 4),
      y = clamp(cy, height / 2 + 6, H - height / 2 - 6);
    captionBox = [x - wide / 2, y - height / 2, wide, height];
    if (part !== "intro") neon(c);
    const style = $("style").value, custom=$("headlineCustomColors").checked;
    if (showText)
      lines.forEach((line, j) => {
        const w = c.measureText(line).width + sz * 0.9,
          t = y - height / 2 + j * lh;
        if (style != "outline") {
          c.fillStyle = custom?$("headlinePaper").value:style == "card" ? "white" : "#1663ed";
          c.beginPath();
          c.roundRect(x - w / 2, t - 2, w, lh + 4, sz * 0.19);
          c.fill();
        } else {
          c.strokeStyle = custom?$("headlineEdge").value:"black";
          c.lineWidth = sz * 0.13;
          c.lineJoin = "round";
          c.strokeText(line, x, t + lh * 0.54);
        }
        c.fillStyle = custom?$("headlineInk").value:style == "card" ? "#090909" : "white";
        c.fillText(line, x, t + lh * 0.54);
      });
  }
  if (part === "intro") return;
  if (!captionBox) neon(c);
  if (!showText && part === "preview") captionBox = null;
  if (logoBox) paintBanner(c, logoBox);
  if ($("blue").checked) {
    c.lineWidth = 18;
    c.strokeStyle = "#227cff";
    c.strokeRect(0, 0, W, H);
  }
}
function updateLayoutNote() {
  $("layoutMode").textContent = split ? (media[1] ? "Split screen · two layers" : "Split screen · choose bottom gameplay") : blurEnabled ? "Normal · middle" : "Normal · full screen";
  $("switchGameplay").hidden = split;
}
let safeGuideEnabled = false;
// Conservative editing guides in 1080x1920 design coordinates, not crop limits.
// Allow for dynamic captions and the UI rail beyond the static ad templates.
const guideBounds = {
  tiktok:[120,240,300,660],
  reels:[65,269,227,672],
  shorts:[48,288,192,672]
};
guideBounds.all = [0,1,2,3].map(i => Math.max(...Object.values(guideBounds).map(v=>v[i])));
const guideLayouts = {
  tiktok:{heading:"Following    |    For You",actions:["user","heart","reply","save","share"],first:885,step:148,userY:1510,footer:"Home        Friends        +        Inbox        Profile"},
  reels:{heading:"Reels      Friends",actions:["heart","reply","repost","send","more"],first:956,step:135,userY:1540,footer:"Home        Reels        Send        Search        Profile"},
  shorts:{heading:"Shorts",actions:["up","down","reply","share","remix"],first:975,step:135,userY:1580,footer:"Home        Shorts        +        Subscriptions        You"}
};
const guideGlyphs = {
  user:"M9 21a6 6 0 0 1 6-5h2a6 6 0 0 1 6 5 M16 8a3 3 0 1 0 .001 0 M16 1a15 15 0 1 0 .001 0",
  heart:"M16 28L4 16C-5 5 9 -3 16 8C23 -3 37 5 28 16Z",
  reply:"M16 3C-1 3 -2 20 6 24L4 30L13 27C35 30 37 3 16 3Z",
  save:"M6 3H26V29L16 22L6 29Z",
  send:"M2 14L30 2L19 30L14 18ZM14 18L30 2",
  share:"M2 27Q3 11 17 10V4L30 15L17 26V20Q10 19 2 27Z",
  more:"M6 16h.5M16 16h.5M26 16h.5",
  up:"M3 12H9V28H3ZM9 12L16 2Q20 2 19 11H27Q31 11 26 25Q25 28 22 28H9",
  repost:"M3 20V11Q3 7 7 7H26M21 2L26 7L21 12M29 12V21Q29 25 25 25H6M11 20L6 25L11 30",
  remix:"M28 15A12 12 0 1 0 25 24M29 8V16H21M12 10V22L21 16Z"
};
const guidePaths = Object.fromEntries(Object.entries(guideGlyphs).map(([key,d])=>[key,new Path2D(d)]));
function paintSafeGuide(c){
  const mode=$("guidePlatform").value, [l,t,r,b]=guideBounds[mode]||guideBounds.tiktok;
  const w=W-l-r,h=H-t-b,alpha=Number($("guideOpacity").value)/100;
  c.save();
  try {
    c.globalAlpha=alpha;
    c.fillStyle="#111827";
    c.fillRect(0,0,W,t); c.fillRect(0,H-b,W,b);
    c.fillRect(0,t,l,h); c.fillRect(W-r,t,r,h);
    if($("guideOutline").checked){
      c.strokeStyle="#d4e3f6"; c.lineWidth=4;
      c.setLineDash([14,10]); c.strokeRect(l,t,w,h); c.setLineDash([]);
    }
    const layout=guideLayouts[mode];
    if(!$("guideUI").checked || !layout)return;
    c.fillStyle=c.strokeStyle="#fff"; c.lineCap=c.lineJoin="round";
    c.textAlign="center"; c.font="bold 40px Arial";
    c.fillText(layout.heading,mode==="shorts"?145:W/2,122);
    layout.actions.forEach((action,i)=>{
      c.save();
      c.translate(W-93,layout.first+i*layout.step);
      c.scale(2.15,2.15);
      if(action==="down")c.rotate(Math.PI);
      c.translate(-16,-16);
      c.lineWidth=action==="more"?5:2.4;
      c.stroke(guidePaths[action==="down"?"up":action]); c.restore();
    });
    const y=layout.userY;
    c.textAlign="left"; c.font="bold 37px Arial"; c.lineWidth=4;
    c.beginPath(); c.arc(83,y-12,30,0,Math.PI*2); c.stroke();
    c.fillText("@username",130,y);
    c.font="34px Arial";
    c.fillText(mode==="shorts"?"Video title  #Shorts":"Caption and hashtags",55,y+67);
    c.fillText("♫   Original audio",55,y+125);
    c.fillRect(0,H-133,W,3);c.textAlign="center";c.font="bold 30px Arial";
    c.fillText(layout.footer,W/2,H-55,W-70);
  } finally { c.restore(); }
}
function setSafeGuide(value){if(value&&H!==1920){$("guideShow").checked=false;showStatus("Social safe-zone overlays require a 9:16 canvas.");return;}safeGuideEnabled=!!value;$("guideShow").checked=safeGuideEnabled;$("safeGuides").setAttribute("aria-pressed",String(safeGuideEnabled));$("safeGuides").classList.toggle("active",safeGuideEnabled);draw();}
const previewClean = () => document.querySelector("main").classList.contains("publishingWorkspace") || $("clean").checked || $("stage").classList.contains("previewFull");
function draw() {
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
  updateLayoutNote();
  $("splitPct").value = Math.round((topH() / H) * 100) + "%";
  updateTimeline();
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  footageGeometry[0]=footageGeometry[1]=null;
  const h = topH(),
    b = band();
  if (b) blurredPicture(b);
  else picture(0, 0, h);
  if (split) picture(1, h, H - h);
  window.composition?.paint(ctx);
  layers(ctx);
  drawCue(ctx);
  if (safeGuideEnabled && !previewClean()) paintSafeGuide(ctx);
  if (split && previewClock()?.paused !== false && !previewClean() && !safeGuideEnabled) {
    ctx.fillStyle = window.nstudioTheme?.accent || "#398cff";
    ctx.beginPath();
    ctx.roundRect(W-136, h - 24, 118, 48, 24);
    ctx.fill();
    ctx.fillStyle = window.nstudioTheme?.ink || "#071020";
    ctx.fillRect(W-104, h - 7, 54, 4);
    ctx.fillRect(W-104, h + 4, 54, 4);
  }
  if(typeof drawSelection === "function") drawSelection();
  paintAlignmentGuides();
  if(typeof syncClipInspector === "function" && !$("clipEdit").hidden) syncClipInspector();
  if(typeof syncFullPreview === "function") syncFullPreview();
}
function point(e) {
  const b = cv.getBoundingClientRect();
  return [
    ((e.clientX - b.left) * W) / b.width,
    ((e.clientY - b.top) * H) / b.height,
  ];
}
cv.onpointerdown = (e) => {
  if (busy || e.button !== 0 || $("stage").classList.contains("previewFull")) return;
  if (typeof beginResize === "function" && beginResize(e)) return;
  const [x, y] = point(e),
    hit = (b) =>
      b && x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3];
  let k =
    split && !previewClean() && (x > W-205 || $("showSplitRatio")?.checked) && Math.abs(y - topH()) < 78
      ? "ratio"
      : hit(cueBox)
        ? "cue"
        : lineY !== null &&
            x >= lineX &&
            x <= lineX + lineW &&
            Math.abs(y - lineY) < (e.pointerType === "touch" ? 48 : 24)
          ? "line"
          : hit(logoBox)
            ? "bar"
            : hit(captionBox)
              ? "cap"
              : +(y > topH());
  if (typeof k === "number" && !media[k]) {
    fingers.delete(e.pointerId);
    clearSelection();
    $(k?"quickGameplay":"quickMain").click();
    return;
  }
  if(typeof k==="number"&&!footageHit(k,x,y)){drag=null;alignmentGuides=null;fingers.delete(e.pointerId);clearSelection();return;}
  let b = k == "cue" ? cueBox : k == "bar" ? logoBox : captionBox;
  if (typeof k == "number") focusLayer(k);
  if (typeof selectLayer === "function") selectLayer(k);
  drag = {
    k,
    geometry: typeof k==="number" ? {...footageGeometry[k]} : null,
    x,
    y,
    mx: lineX + lineW / 2,
    lineY,
    h: topH(),
    v: views[k]?.slice(),
    b: b?.slice(),
  };
  cv.setPointerCapture(e.pointerId);
};
cv.onpointermove = (e) => {
  if (!drag) return;
  const [x, y] = point(e),
    { k, b, v, h } = drag,
    rawX = x - drag.x, rawY = y - drag.y;
  let dx=rawX,dy=rawY;alignmentGuides=null;
  if(!drag.resize){
    const g=drag.geometry;
    if(g || (b&&["cap","cue","bar"].includes(k))){
      const cx=g?g.cx:b[0]+b[2]/2,cy=g?g.cy:b[1]+b[3]/2;
      const [sx,sy]=snapDragCenter(cx+dx,cy+dy,g?g.clipY+g.clipH/2:H/2);dx=sx-cx;dy=sy-cy;
    }
  }
  if (drag.resize && typeof resizeSelected === "function") { resizeSelected(x,y); return; }
  if (k == "ratio") {
    $("ratio").value = h + dy;
  } else if (k == "line") {
    pinned = split && Math.abs(drag.lineY + dy - h) < 14;
    manualY = clamp(drag.lineY + dy, 0, H);
    manualX = clamp(drag.mx + dx, lineW / 2, W - lineW / 2);
  } else if (k == "cue") cuePos = [b[0] + b[2] / 2 + dx, b[1] + b[3] / 2 + dy];
  else if (k == "bar") bar = [b[0] + b[2] / 2 + dx, b[1] + b[3] + dy];
  else if (k == "cap") cap = [b[0] + b[2] / 2 + dx, b[1] + b[3] / 2 + dy];
  else if (media[k]) {
    const a=boxes[k][2]||0;
    views[k] = [
      clamp(v[0] - (dx*Math.cos(a)+dy*Math.sin(a)) / (boxes[k][0] || Infinity), 0, 1),
      clamp(v[1] - (dy*Math.cos(a)-dx*Math.sin(a)) / (boxes[k][1] || Infinity), 0, 1),
      v[2],
    ];
  }
  if(typeof k === "number") focusLayer(k);
  draw();
};
cv.onlostpointercapture =
  cv.onpointercancel =
  cv.onpointerup =
    () => {drag=null;alignmentGuides=null;draw();};
async function img(url) {
  const m = new Image();
  m.src = url;
  await m.decode();
  return m;
}
async function banner(file) {
  const seq = ++stamp;
  logo = null;
  customLogo = null;
  draw();
  const n = $("creator").value.trim().replace(/^@/, "");
  if (!file && !/^[a-z0-9_-]{1,25}$/i.test(n)) return;
  const task = file ? taskProgress.begin(file.name || "Banner", "Preparing banner image…") : null;
  try {
    let m;
    if (file) {
      const url = URL.createObjectURL(file);
      try { m = await img(url); } finally { URL.revokeObjectURL(url); }
    } else m = await makeBanner(n);
    if (seq !== stamp) return;
    if (m.width / m.height < 3) throw Error();
    customLogo = file || null;
    logo = m;
    draw();
  } catch {
    if (seq === stamp) showStatus("Choose a wide PNG banner or enter your Kick username.");
  } finally { task?.end(); }
}
let normalMuted = false,
  splitMuted = false;
function levels() {
  return [0, 1].map((n) =>
    (n === 1 && (!split || secondarySilent)) || $("mute" + n).checked
      ? 0
      : +$("vol" + n).value / 100,
  );
}
function mix() {
  const gains = levels();
  for (let n of [0, 1]) {
    $("l" + n).value = gains[n] ? Math.round(gains[n] * 100) + "%" : "Muted";
    if (media[n]?.play) {
      media[n].volume = gains[n];
      media[n].muted = !gains[n];
    }
  }
  for (const id of ["only1", "both", "align", "mute1", "vol1", "offset"])
    $(id).disabled = !media[1]?.play;
  if (secondarySilent) {
    $("mute1").checked = true;
    for (const id of ["only1", "both", "align", "mute1", "vol1"]) $(id).disabled = true;
  }
  $("remove").disabled = !media[1];
  if(typeof syncClipInspector === "function" && !$("clipEdit").hidden) syncClipInspector();
}
function secondaryTime(t, duration, offset = Number($("offset").value)||0) { return duration > 0 ? Math.max(0,t+offset)%duration : 0; }
function sync(force = true) {
  const a = media[0],
    b = media[1];
  if (!split || !a || !b?.play || !(b.duration > 0)) return;
  const t = (typeof editTime === "function" ? editTime(a.currentTime) : a.currentTime-start()) + Number($("offset").value),
    target = secondaryTime(typeof editTime === "function" ? editTime(a.currentTime) : a.currentTime-start(), b.duration);
  const distance = Math.abs(b.currentTime - target);
  const drift = Math.min(distance, Math.abs(b.duration - distance));
  if ((force && distance > .008) || (!b.seeking && drift > .16)) b.currentTime = target;
  if (t < 0 || a.paused) {
    if (!b.paused) b.pause();
  } else if (b.paused)
    b.play().catch(() => showStatus("Press Play again to enable audio."));
}
for (const n of [0, 1]) {
  // Resolve mix() at call time so the segment-editor wrapper (preview gain) runs too.
  $("vol" + n).oninput = $("mute" + n).oninput = () => mix();
  $("only" + n).onclick = () => {
    $("mute" + n).checked = false;
    if (split) $("mute" + (1 - n)).checked = true;
    mix();
  };
}
$("both").onclick = () => {
  $("mute0").checked = $("mute1").checked = false;
  mix();
};
$("offset").oninput = () => sync();
$("remove").onclick = () => {
  ++loadSerial[1];
  if(!media[0])stopEditorPlayback();
  releaseMedia(media[1]);
  if (media[1]) clearFinished();
  media[1] = null;
  if(typeof clearSelection==='function' && (selectedLayer===1 || selectedSecondary))clearSelection(false);
  secondarySilent = false;
  secondaryCredit = null;
  $("mute1").checked = true;
  $("offset").value = 0;
  $("f1").value = "";
  $("file1").textContent = "+ Choose a photo or video";
  mix();
  updatePost();
  draw();
};
async function analyseMedia(action, extra = {}) {
  const duration = action==="speech" ? editedDuration() : end() - start();
  if (action === "sync" && (!split || !media[1]?.play || secondarySilent)) throw Error("Choose two videos with audio to sync.");
  if (
    busy ||
    !media[0] ||
    !validTrim() ||
    duration < 0.1 ||
    duration > 300
  )
    throw Error("Choose a clip and trim to 0.1–300 seconds first.");
  busy = true;
  $("save").disabled = true;
  const task = taskProgress.begin(action === "speech" ? "Automatic captions" : "Sync audio", "Reading audio samples…");
  try {
    return await analysis(action, extra, duration, task);
  } finally {
    task.end();
    busy = false;
    $("save").disabled = false;
  }
}
$("align").onclick = async () => {
  showStatus("Matching the original soundtracks…");
  try {
    const original = media.slice(), originalStart = start(), originalEnd = end();
    const r = await analyseMedia("sync");
    if (original.some((m,i)=>m !== media[i]) || originalStart !== start() || originalEnd !== end()) throw Error("Media or trim changed. Sync again.");
    $("offset").value = r.offset;
    sync();
    showStatus("Matched at " + r.offset + " s. Play to check.");
  } catch (e) {
    showStatus(e.message);
  }
};
mix();
function fitSharp() {
  const m = media[0];
  if (!m) return;
  $("sharp").value = 52;
  $("percent").value = $("sharp").value + "%";
}
function releaseMedia(m) {
  if (!m) return;
  const url = m.src;
  if (m.play) { m.pause(); m.onseeked = null; m.onloadeddata = null; m.oncanplay = null; previewFrames.delete(m); m.remove(); m.removeAttribute("src"); m.load(); }
  if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
}
async function load(n, file, label, options = {}) {
  if (!file) return false;
  if (busy) { showStatus("Finish the current export or analysis first."); return false; }
  if(!n&&file.type.startsWith("image/")&&window.nstudioMainStill)
    return window.nstudioMainStill(file,label,options);
  const task = taskProgress.begin(label || file.name || "Media", n ? "Preparing secondary clip…" : "Preparing main clip…");
  const seq = ++loadSerial[n], parent = media[0];
  const url = URL.createObjectURL(file);
  let m;
  try {
    if (n && file.type.startsWith("image/")) {
      m = await img(url);
      const canvas = document.createElement("canvas");
      canvas.width = m.width;
      canvas.height = m.height;
      canvas.getContext("2d").drawImage(m, 0, 0);
      const png=await blob(canvas);
      if(!png)throw Error("Cannot prepare image.");
      file=new File([png],(file.name||"Gameplay").replace(/\.[^.]+$/,"")+".png",{type:"image/png"});
    } else {
      m = document.createElement("video");
      m.defaultMuted = m.muted = true;
      m.loop = !!n && !!media[0];
      m.playsInline = true;
      m.preload = "auto";
      m.setAttribute("aria-hidden","true");
      m.style.cssText="position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none";
      document.body.append(m);
      await new Promise((ok,bad)=>{
        let grace,settled=false;
        const finish=(error)=>{
          if(settled)return;
          settled=true;
          clearTimeout(timeout);clearTimeout(grace);
          m.onloadedmetadata=m.ondurationchange=m.onresize=m.oncanplay=m.onloadeddata=m.onerror=null;
          if(error)bad(error);else ok();
        };
        const timeout=setTimeout(()=>finish(Error("Video metadata timed out. Try opening the file again.")),30000);
        const ready=()=>{
          if(!m.videoWidth||!m.videoHeight||!Number.isFinite(m.duration)||m.duration<=0)return;
          if(m.readyState>=2)return finish();
          // A mobile browser can defer frame decoding until a playback gesture.
          if(!grace)grace=setTimeout(()=>finish(),900);
        };
        m.onloadedmetadata=m.ondurationchange=m.onresize=m.oncanplay=m.onloadeddata=ready;
        m.onerror=()=>finish(Error("NStudio could not open the video (media error "+(m.error?.code||"unknown")+")."));
        m.src=url;
        m.load();
        if(options.gesture){
          m.play().then(()=>{if(media[n]!==m){m.pause();m.currentTime=0}}).catch(()=>{});
        }
      });
      if(options.gesture){m.pause();m.currentTime=0}
      m.onloadeddata=m.onseeked=m.oncanplay=()=>{if(media[n]===m){if(!n)sync(false);draw()}};
    }
    if (seq !== loadSerial[n] || busy || (n && parent !== media[0])) { releaseMedia(m); return false; }
    if(n&&!media[0])stopEditorPlayback();
    releaseMedia(media[n]);
    if (!n) {
      stopEditorPlayback();
      if(media[1]?.play)media[1].loop=true;
      ++loadSerial[1];
    } else {
      secondarySilent = !!options.silent;
      secondaryCredit = options.credit || null;
      $("mute1").checked = true;
      $("fit").checked = false;
      if (!split) { const mainWasMuted=$("mute0").checked; mode(true); splitMuted=mainWasMuted; $("mute0").checked=mainWasMuted; }
    }
    clearFinished();
    media[n] = m;
    if(!n){
      // A replacement main clip starts with its own audio defaults. Project
      // reopening restores saved mixer values and mode-specific mutes later.
      normalMuted=splitMuted=!!options.initialMute;
      $("mute0").checked=!!options.initialMute;$("vol0").value=100;
    }
    if(typeof resetSourceCrop==="function") resetSourceCrop(n);
    if(!n && typeof clearTimelineMedia === "function") clearTimelineMedia();
    m.file = file;
    if (!n) updateSource(file);
    views[n] = [0.5, 0.5, 1];
    focusLayer(n);
    if (!n) {
      $("clock").textContent = "0:00";
      $("seek").max = m.duration;
      $("begin").value = 0;
      $("end").value = "";
      $("seek").value = 0;
      $("play").textContent = "Play";
    }
    $("file" + n).textContent = label || file.name || "Screenshot";
    if (!n) {
      if(canvasRatio==="original")setCanvasRatio("original",{refresh:false});
      cuePos = null;
      captionEngine.restore();
      fitSharp();
      $("cues").value = "";
      $("cues").dispatchEvent(new Event("input"));
    }
    if(n || !media[1]) $("offset").value = 0;
    mix();
    updatePost();
    showStatus(
      split && !media[1]
        ? "Now add a screenshot or video below."
        : "Drag to reposition. Use the mixer for audio.",
    );
    sync();
    draw();
    if(typeof syncGameplayDestination==="function")syncGameplayDestination();
    return true;
  } catch (error) {
    if(m && media[n]===m)media[n]=null;
    releaseMedia(m);
    URL.revokeObjectURL(url);
    if (seq === loadSerial[n]) {
      const detail=error?.message||"Try an H.264 MP4 or PNG screenshot.";
      showStatus("Cannot open this clip. "+detail);
      options.onError?.(detail);
    }
    return false;
  } finally {task.end()}
}
// Library imports share one destination path. A Both import reuses the same File,
// but creates independent media elements so timing and framing remain editable.
function libraryDestinationName(target) {
  return target===2 ? "both tracks" : target===1 ? "secondary video" : "main video";
}
function libraryImportSnapshot() { return { media:media.slice(), serial:loadSerial.slice() }; }
async function placeLibraryMedia(target,file,label,options={},snapshot=libraryImportSnapshot()) {
  if (![0,1,2].includes(target)) throw Error("Choose a valid destination.");
  if (busy || snapshot.media.some((m,i)=>m!==media[i]) || snapshot.serial.some((s,i)=>s!==loadSerial[i]))
    throw Error("Your edit changed; select the clip again.");
  if(target===1&&!media[0]&&!options.silent)throw Error("Choose a main video first, or select Main or Both.");
  let reason="Could not open video.";
  const opts={...options,initialMute:!!options.silent,onError:msg=>{reason=msg;options.onError?.(msg)}};
  const slots=target===2?[0,1]:[target];
  for (const n of slots) {
    options.onStage?.(n);
    if (!(await load(n,file,label,opts))) {
      if(target===2&&n===1)throw Error("Main video added, but the secondary copy failed: "+reason+". Select Secondary to retry.");
      throw Error(reason);
    }
    // Gameplay starts muted on either track. Streamer audio stays on the main
    // track; load() keeps its secondary copy muted by default.
  }
  if(target===1&&(media[0]!==snapshot.media[0]||loadSerial[0]!==snapshot.serial[0]))throw Error("Main video changed during the secondary import. Reopen the intended project and retry.");
  if(typeof selectLayer==="function")selectLayer(target===2?0:target);
  updatePost();draw();
  return true;
}

function tick() {
  const m=previewClock();
  if(!m)return;
  const main=m===media[0];
  if(main && typeof skipDeleted==='function' && skipDeleted(m))return;
  const ended=main?(typeof atEditedEnd==='function'?atEditedEnd(m.currentTime):m.currentTime>=end()||m.ended):m.ended||m.currentTime>=m.duration;
  if(ended)stopEditorPlayback();
  if(main)sync(false);
  if(typeof syncExtraAudio==='function')syncExtraAudio();
  draw();
  if(!m.paused && m===previewClock())requestId=requestAnimationFrame(tick);
}
$("play").onclick = async () => {
  const m=previewClock();
  if(!m||!m.play)return;
  // A second press can stop an in-flight play request too.
  if(!m.paused || $('play').textContent==='Pause'){stopEditorPlayback();draw();return;}
  cancelAnimationFrame(requestId);
  if(typeof stopAllAudioPreviews==='function')stopAllAudioPreviews();
  const main=m===media[0];
  if(main && !validTrim())return showStatus('Check your trim start and end times.');
  if(main){if(m.currentTime<start()||m.currentTime>=end()||(typeof atEditedEnd==='function'&&atEditedEnd(m.currentTime)))m.currentTime=typeof sourceAt==='function'?sourceAt(0):start();}
  else {m.loop=false;if(m.ended||m.currentTime>=m.duration)m.currentTime=0;}
  const epoch=++playbackEpoch;
  $('play').textContent='Pause';
  try{await m.play();}catch{if(epoch===playbackEpoch){stopEditorPlayback();draw();showStatus('Playback interrupted. Press Play to retry.');}return;}
  if(epoch!==playbackEpoch||m!==previewClock())return;
  if(main)sync();
  tick();
};
$("seek").oninput = () => {
  if (media[0]) {
    media[0].currentTime = +$("seek").value;
    if(typeof syncExtraAudio === "function") syncExtraAudio(true);
    $("clock").textContent = (+$("seek").value).toFixed(1) + " s";
    sync();
    draw();
  }
};
$("begin").onchange = () => {
  if (media[0]) {
    if (!validTrim())
      return showStatus("Choose a start within the clip.");
    $("seek").value = 0;
    $("clock").textContent = "0:00";
    media[0].currentTime = start();
    sync();
    draw();
  }
};
$("end").onchange = () => { if (media[0] && !validTrim()) showStatus("Choose an end after the start and within the clip."); draw(); };
$("fit").onchange = () => {
  focusLayer(1);
  draw();
};
$("neon").onchange = () => {
  $("neonTools").hidden = !$("neon").checked;
  draw();
};
$("follow").onclick = () => {
  manualY = null;
  pinned = false;
  draw();
};
$("snap").onclick = () => {
  pinned = true;
  manualY = split ? topH() : H / 2;
  draw();
};
$("linePos").oninput = () => {
  pinned = false;
  manualY = +$("linePos").value;
  draw();
};
$("thick").oninput = $("span").oninput = $("power").oninput = () => draw();
$("tint").oninput = () => {
  $("hex").value = $("tint").value.toUpperCase();
  draw();
};
$("hex").oninput = () => {
  const raw = $("hex").value.trim().replace(/^#/, "");
  if (/^[a-f0-9]{6}$/i.test(raw)) {
    $("tint").value = "#" + raw;
    draw();
  }
};
$("hex").onblur = () => {
  $("hex").value = $("tint").value.toUpperCase();
};
$("middle").onclick = () => setBlur(true);
$("blurBtn").onclick = () => setBlur(true);
$("fill").onclick = () => setBlur(false);
$("bandY").oninput = () => draw();
$("sharp").oninput = () => {
  $("percent").textContent = $("sharp").value + "%";
  bar = null;
  draw();
};
$("split").onclick = () => mode(true);
$("normal").onclick = () => mode(false);
$("switchGameplay").onclick = () => { mode(true); tab("library"); };
$("reset").onclick = reset;
$("target").onchange = () => focusLayer($("target").selectedIndex);
$("zoom").oninput = () => {
  views[$("target").selectedIndex][2] = +$("zoom").value;
  focusLayer($("target").selectedIndex);
  draw();
};
$("ratio").oninput = () => draw();
for (let id of ["size", "text", "style", "blue", "mark", "width"])
  $(id).oninput = () => draw();
$("creator").oninput = () => {
  $("mark").checked = !!$("creator").value.trim();
  banner();
};
$("custom").onchange = (e) => {
  $("mark").checked = true;
  banner(e.target.files[0]);
};
for (let n of [0, 1])
  $("f" + n).onchange = (e) =>
    { const file = e.target.files[0]; e.target.value = ""; if (file) load(n, file, file.name); };
function blob(c) {
  return new Promise((ok) => c.toBlob(ok, "image/png"));
}
$("save").onclick = async () => {
  if (busy) return;
  if (!media[0] || (split && !media[1]))
    return showStatus("Add the missing media or choose Normal for one video.");
  if ($("mark").checked && !logo)
    return showStatus("Enter the Kick username or switch off Show banner.");
  const duration = typeof editedDuration === "function" ? editedDuration() : end()-start();
  if (split && !$("offset").checkValidity())
    return showStatus(
      "Choose an offset between −300 and 300 seconds in 0.01 second steps.",
    );
  if (
    !validTrim() ||
    duration < 0.1 ||
    duration > 300
  )
    return showStatus("Trim to 0.1–300 seconds within the main clip.");
  if (captionBox && (captionBox[2] > 1072 || captionBox[3] > H - 12))
    return showStatus("Please shorten the caption.");
  if (
    logoBox &&
    captionBox &&
    captionBox[1] + captionBox[3] > logoBox[1] &&
    captionBox[1] < logoBox[1] + logoBox[3] &&
    captionBox[0] + captionBox[2] > logoBox[0] &&
    captionBox[0] < logoBox[0] + logoBox[2]
  )
    return showStatus("Move the caption clear of the banner first.");
  if (!media[0].paused) $("play").click();
  clearFinished();
  if (
    !$("intro").checkValidity() ||
    !$("rate").checkValidity() ||
    !+$("rate").value
  )
    return showStatus("Check the bitrate and headline duration.");
  await exportVideo(duration);
};
$("clean").onchange = () => draw();
cv.onwheel = (e) => {
  if(busy || $("stage").classList.contains("previewFull"))return;
  const [, y] = point(e),
    n = +(split && y > topH());
  if (!media[n] || (n && $("fit").checked)) return;
  e.preventDefault();
  views[n][2] = clamp(views[n][2] - Math.sign(e.deltaY) * 0.05, .1, 4);
  focusLayer(n);
  draw();
};
$("intro").oninput = () => draw();
$("below").onchange = () => {
  cap = null;
  draw();
};
$("expand").onclick = () => {
  const large = document.body.classList.toggle("large");
  $("expand").textContent = large ? "Fit preview" : "Enlarge preview";
  if (large) cv.scrollIntoView({ block: "start" });
};
for (const [id, d] of [
  ["less", -0.1],
  ["more", 0.1],
  ["centre", 0],
]) {
  $(id).onclick = () => {
    const n = $("target").selectedIndex;
    if (n) $("fit").checked = false;
    if (!d) views[n] = [0.5, 0.5, 1];
    else views[n][2] = clamp(views[n][2] + d, .1, 4);
    focusLayer(n);
    draw();
  };
}
$("preset").onclick = () => {
  mode(true);
  $("ratio").value = Math.round(H/4)*2;
  $("look").value = "Streamer";
  cuePos = cap = bar = null;
  $("below").checked = true;
  $("intro").value = 0;
  $("size").value = 55;
  $("style").value = "card";
  $("width").value = W;
  $("bannerScale").value = 100;
  $("mark").checked = !!logo;
  $("mute1").checked = true;
  $("mute0").checked = false;
  $("fit").checked = false;
  focusLayer(0);
  mix();
  $("look").onchange();
  showStatus(
    "Layout applied. Enter a Kick name, add an opening headline and generate captions.",
  );
};
$("storeQuick").onclick = () => quick("save");
$("useQuick").onclick = () => quick("use");
$("deleteQuick").onclick = () => quick("clear");
$("slot").onchange = () => {
  $("quickInfo").textContent =
    "Use saved to load this slot or save your current bottom video.";
};

function updateTimeline(){
 const duration=validTrim()?end()-start():0, total=media[0]?.duration||0;
 const fmt=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,"0")}`;
 $("timelineDuration").textContent=fmt(duration)+(media[1]&&split?" · gameplay matched":"");
 $("mainTrack").style.left=(total?100*start()/total:0)+"%";
 $("mainTrack").style.width=(total?100*duration/total:0)+"%";
 $("bottomTrack").style.width=media[1]&&split&&(duration||!media[0])?"100%":"0%";
}
$("panX").oninput=()=>{views[$("target").selectedIndex][0]=+$("panX").value/100;draw()};
$("panY").oninput=()=>{views[$("target").selectedIndex][1]=+$("panY").value/100;draw()};
$("bannerScale").oninput=$("headlineWidth").oninput=()=>draw();
$("bannerSnap").onclick=()=>{bar=null;draw()};
$("bannerReset").onclick=()=>{bar=null;$("width").value=1080;$("bannerScale").value=100;draw()};
$("headlineReset").onclick=()=>{cap=null;draw()};
$("headlineTop").onclick=()=>{cap=[W/2,H*(350/1920)];draw()};
$("referenceSingle").onclick=()=>{mode(false);setBlur(true);$("sharp").value=52;$("percent").textContent="52%";$("bandY").value=50;views[0]=[.5,.5,1];cap=bar=null;$("size").value=55;$("style").value="card";$("bannerScale").value=100;$("width").value=W;focusLayer(0);draw()};
$("referenceSplit").onclick=()=>$("preset").click();
$("openLibrary").onclick=()=>tab("library");
for(const [id,get] of [["jumpStart",start],["jumpEnd",end]]) $(id).onclick=()=>{if(!media[0])return;$("seek").value=get();$("seek").oninput()};

$("safeGuides").onclick=()=>{setSafeGuide(!safeGuideEnabled);if(safeGuideEnabled)tab("safeZones");};
$("saveCover").onclick=async()=>{
  if(busy)return;
  if(!media[0]||(split&&!media[1]))return showStatus("Add the missing clip before saving a cover.");
  if(media.some((m,n)=>(!n||split)&&m?.seeking))return showStatus("Wait for the preview to finish seeking.");
  const canvas=document.createElement('canvas');
  try {
    const dims=exportDimensions();canvas.width=dims.width;canvas.height=dims.height;
    const c=canvas.getContext("2d",{alpha:false});
    c.scale(canvas.width/W,canvas.height/H);
    c.imageSmoothingQuality="high";
    const sources=[frameSource(0),split?frameSource(1):null];
    if(!sources[0]||(split&&!sources[1]))throw Error("Frame unavailable");
    paintOutput(c,sources,media[0].currentTime-start());
    const image=await blob(canvas);
    if(!image)throw Error("Frame unavailable");
    const url=URL.createObjectURL(image),a=document.createElement("a");
    a.href=url;a.download="NStudio-cover.png";a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    showStatus("Cover image saved.");
  }catch{showStatus("Could not save cover image.");}
  finally{canvas.width=canvas.height=1;}
};
$("masterPreset").onclick=()=>{$("res").value="2160";$("fps").value="60";$("rate").value="65";estimate();clearFinished()};

// Quick-start tiles: the two things every edit needs, one click each.
$("quickMain").onclick=()=>{if(busy)return;$("f0").click();};
$("quickGameplay").onclick=()=>{if(busy)return;tab("library");if(typeof renderGameplay==="function")renderGameplay();};
$("quickRatio").onclick=()=>{if(busy)return;tab("frame");setTimeout(()=>$("canvasRatio")?.focus(),0);};
$("quickBanner").onclick=()=>{if(busy)return;tab("brand");};
$("quickCaptions").onclick=()=>{if(busy)return;tab("words");};
$("quickPublish").onclick=()=>{if(busy)return;tab("publish");};
// Header Export: open Publish when a finished MP4 is ready, otherwise the export settings.
const headerExport=$("exportTab").onclick;
$("exportTab").onclick=()=>{if(busy)return;if(finishedFile)tab("publish");else headerExport();};
$("quickSwap").onclick=async()=>{
  if(busy||!media[0]?.file||!media[1]?.file)return showStatus("Add a main clip and gameplay to swap them.");
  const a=media[0].file,b=media[1].file,la=$("file0").textContent,lb=$("file1").textContent;
  if(!(await load(0,b,lb)))return;
  if(!(await load(1,a,la,{silent:true,restore:true}))){showStatus("Gameplay could not be swapped back.");return;}
  $("file0").textContent=lb;$("file1").textContent=la;mix();sync();draw();showStatus("Main video and gameplay swapped.");
};
function syncQuickStart(){
  const main=media[0]?.file?.name||$("file0").textContent,game=media[1]?.file?.name||$("file1").textContent;
  const short=s=>s&&s.length>26?s.slice(0,24)+"…":s;
  $("quickMainName").textContent=media[0]?short(main):"Add your clip";
  $("quickGameplayName").textContent=media[1]?short(game):"Add secondary";
  $("quickMain").classList.toggle("loaded",!!media[0]);$("quickGameplay").classList.toggle("loaded",!!media[1]);
  $("quickSwap").disabled=busy||!media[0]||!media[1];
  $("quickRatio").textContent=canvasRatio==="original"?"Original":canvasRatio;
}
const quickStartDraw=draw;draw=function(){quickStartDraw();syncQuickStart();};
// The tools column starts below the quick-start card + chips; keep that offset in sync.
function syncLeftTop(){const panel=$("leftPanel");if(panel)document.querySelector("main").style.setProperty("--left-top",Math.round(panel.getBoundingClientRect().height)+"px");}
new ResizeObserver(syncLeftTop).observe($("leftPanel"));syncLeftTop();
