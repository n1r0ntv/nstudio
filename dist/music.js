'use strict';
// Original procedural instrumental beds. No recorded samples or borrowed melodies.
const musicBeds=[
 {name:'After hours',mood:'sad',bpm:68,root:57,chords:[[0,3,7],[-4,0,3],[-2,2,5],[-5,-2,2]],tone:'piano'},
 {name:'Soft memories',mood:'sad',bpm:76,root:60,chords:[[0,3,7],[-4,0,3],[-2,2,5],[-5,-2,2]],tone:'pad'},
 {name:'Awkward bounce',mood:'funny',bpm:116,root:60,chords:[[0,4,7],[2,5,9],[5,9,12],[7,11,14]],tone:'pluck'},
 {name:'Little detour',mood:'funny',bpm:132,root:55,chords:[[0,4,7],[5,9,12],[2,5,9],[7,11,14]],tone:'pluck'},
 {name:'Quiet tension',mood:'suspense',bpm:82,root:48,chords:[[0,3,7],[1,4,8],[0,3,7],[-1,2,6]],tone:'pad'},
 {name:'Night signal',mood:'suspense',bpm:100,root:50,chords:[[0,3,7],[-2,2,5],[-1,2,6],[0,3,7]],tone:'pluck'},
 {name:'Blue room',mood:'clean',bpm:86,root:60,chords:[[0,4,7,11],[-3,0,4,7],[-5,-1,2,5],[-2,2,5,9]],tone:'piano'},
 {name:'Easy afternoon',mood:'clean',bpm:92,root:57,chords:[[0,4,7],[5,9,12],[2,5,9],[7,11,14]],tone:'pad'},
 {name:'Rush mode',mood:'energy',bpm:138,root:52,chords:[[0,3,7],[-2,2,5],[-5,-2,2],[-4,0,3]],tone:'pluck'},
 {name:'Level up',mood:'energy',bpm:124,root:55,chords:[[0,4,7],[5,9,12],[2,5,9],[7,11,14]],tone:'piano'},
 {name:'Midnight talk',mood:'reaction',bpm:98,root:55,chords:[[0,3,7],[5,8,12],[3,7,10],[7,10,14]],tone:'piano'},
 {name:'Side quest',mood:'reaction',bpm:110,root:57,chords:[[0,4,7],[-2,2,5],[5,9,12],[7,11,14]],tone:'pluck'}
];
function musicWav(bed,seconds=30){
 const sr=22050,n=Math.round(Math.max(.5,Math.min(300,seconds))*sr),arr=new ArrayBuffer(44+n*2),v=new DataView(arr),beat=60/bed.bpm;
 const str=(o,s)=>[...s].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));str(0,'RIFF');v.setUint32(4,36+n*2,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,n*2,true);
 const freqs=bed.chords.map(c=>c.map(x=>440*Math.pow(2,(bed.root+x-69)/12)));
 for(let i=0;i<n;i++){const t=i/sr,b=t/beat,bar=Math.floor(b/4),q=b%4,phase=q%1,ch=freqs[bar%freqs.length],f=ch[Math.floor(q*2)%ch.length],a=phase*beat,env=Math.min(1,a/.012)*Math.exp(-a*(bed.tone==='pluck'?7:3)),lead=(Math.sin(2*Math.PI*f*a)+.19*Math.sin(4*Math.PI*f*a))*env*.17;
 let pad=0;const bt=q*beat;for(const cf of ch)pad+=Math.sin(2*Math.PI*cf*bt)*Math.min(1,bt/.16,(4*beat-bt)/.12)*.035;const bass=Math.sin(2*Math.PI*ch[0]/2*a)*Math.min(1,a/.02)*Math.exp(-a*3)*.13;
 const rhythm=bed.mood==='energy'||bed.mood==='funny'?.09*Math.sin(2*Math.PI*(45*a+6*(1-Math.exp(-a*22))))*Math.exp(-a*19):0;
 const fade=Math.max(0,Math.min(1,t/.3,(n/sr-t)/.4));const sample=(lead+pad+bass+rhythm)*fade;v.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,sample))*32767),true);}
 return new File([arr],bed.name+'.wav',{type:'audio/wav'});
}
let musicPreview=null,musicPreviewURL=null,musicPreviewSerial=0;
function stopMusicPreview(){musicPreviewSerial++;if(musicPreview){musicPreview.onended=musicPreview.onerror=null;musicPreview.pause();musicPreview.removeAttribute("src");musicPreview.load();}if(musicPreviewURL)URL.revokeObjectURL(musicPreviewURL);musicPreview=null;musicPreviewURL=null;}
function renderMusic(){const list=$('musicList'),q=$('musicSearch').value.trim().toLowerCase();list.replaceChildren();for(const bed of musicBeds.filter(b=>(b.name+' '+b.mood).toLowerCase().includes(q))){const row=document.createElement('div');row.className='soundRow';const label=document.createElement('span');label.textContent=bed.name+' · '+bed.mood;const preview=document.createElement('button');preview.textContent='▶';preview.title='Preview '+bed.name;preview.onclick=()=>{stopAllAudioPreviews();musicPreviewURL=URL.createObjectURL(musicWav(bed,8));const a=musicPreview=new Audio(musicPreviewURL);a.onended=a.onerror=()=>{if(musicPreview===a)stopMusicPreview();};a.play().catch(()=>{if(musicPreview===a)stopMusicPreview();});};const add=document.createElement('button');add.textContent='Add';add.onclick=async()=>{stopAllAudioPreviews();if(!validTrim())return showStatus('Choose a main video first.');const at=0;try{await addAudio(musicWav(bed,Math.min(960/bed.bpm,Math.max(.5,editedDuration()-at))),bed.name,at,.14,null,{loop:true});showStatus('Music added. Adjust its volume in Audio.');}catch(e){showStatus(e.message);}};row.append(label,preview,add);list.append(row);}}
renderMusic();
// Conservative lexical cues. Not semantic AI: sarcasm and context may be missed.
function chooseMood(words){const t=(words||[]).map(x=>x[2]||'').join(' ').toLowerCase();const patterns={sad:/\b(sad|died|death|passed away|grief|crying|heartbroken|funeral|sorry for your loss|morto|morta|triste|piangere|lutto|perdita)\b/g,funny:/\b(laugh|laughing|hilarious|funny|awkward|cringe|joke|lmao|ridere|divertente|imbarazzante|risata)\b/g,suspense:/\b(scared|terrified|warning|danger|secret|afraid|serious|threat|paura|pericolo|segreto|serio)\b/g,energy:/\b(insane|crazy|amazing|unbelievable|let.s go|incredible|pazzesco|incredibile|andiamo)\b/g};const scores=Object.entries(patterns).map(([k,re])=>[k,(t.match(re)||[]).length]);if(scores[0][1])return 'sad';scores.sort((a,b)=>b[1]-a[1]);return scores[0][1]?scores[0][0]:'clean';}
function funnyMoments(words){return (words||[]).filter(x=>/\b(funny|cringe|awkward|joke|lmao|hilarious|ridere|imbarazzante)\b/i.test(x[2])).map(x=>Number(x[1])).filter(Number.isFinite);}

// Recognizable creator music, CC BY 4.0. No guarantee of automated claim results.
const creatorMusic=[['monkeys','Monkeys Spinning Monkeys','funny','USUAN1400011'],['sneaky','Sneaky Snitch','funny','USUAN1100772'],['duck','Fluffing a Duck','funny','USUAN1100768'],['carefree','Carefree','clean','USUAN1400037'],['heartbreaking','Heartbreaking','sad','USUAN1100208'],['heavyheart','Heavy Heart','sad','USUAN1600002'],['hiddenagenda','Hidden Agenda','suspense','USUAN1200102'],['forecast','Local Forecast - Elevator','clean','USUAN1300012'],['upbeat','Upbeat Forever','energy','USUAN1500063'],['wholesome','Wholesome','reaction','USUAN1900022']];
const musicFiles=new Map();
function creatorCredit(track){return `Music: ${track[1]} — Kevin MacLeod (https://incompetech.com/music/royalty-free/index.html?isrc=${track[3]}), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/); mixed with video.`;}
async function fetchCreatorMusic(track){if(musicFiles.has(track[0]))return musicFiles.get(track[0]);const controller=new AbortController();return taskProgress.run(track[1],'Requesting music…',async task=>{const r=await fetch('/api/music/'+track[0],{method:'POST',signal:controller.signal});if(!r.ok)throw Error('Music source unavailable. Open Source to download the official MP3.');const f=new File([await taskProgress.blob(r,task,'Downloading music',50*1024*1024,controller.signal)],track[1]+'.mp3',{type:'audio/mpeg'});if(musicFiles.size>=3)musicFiles.delete(musicFiles.keys().next().value);musicFiles.set(track[0],f);return f;},{cancel:()=>controller.abort(),cancelLabel:'Cancel download'});}
function renderCreatorMusic(){const list=$('creatorMusicList');list.replaceChildren();for(const track of creatorMusic.filter(x=>x[1].toLowerCase().includes($('musicSearch').value.toLowerCase())||x[2].includes($('musicSearch').value.toLowerCase()))){const row=document.createElement('div');row.className='soundRow';const label=document.createElement('span');label.textContent=track[1]+' · '+track[2];const source=document.createElement('a');source.href='https://incompetech.com/music/royalty-free/index.html?isrc='+track[3];source.target='_blank';source.rel='noopener noreferrer';source.textContent='Source';const preview=document.createElement('button');preview.textContent='▶';preview.title='Preview '+track[1];preview.onclick=async()=>{preview.disabled=true;stopAllAudioPreviews();const token=musicPreviewSerial;try{const f=await fetchCreatorMusic(track);if(token!==musicPreviewSerial)return;musicPreviewURL=URL.createObjectURL(f);const a=musicPreview=new Audio(musicPreviewURL);a.onended=a.onerror=()=>{if(musicPreview===a)stopMusicPreview();};await a.play();}catch(e){if(token===musicPreviewSerial){stopMusicPreview();$('musicStatus').textContent=e.message;}}finally{preview.disabled=false;}};const add=document.createElement('button');add.textContent='Add';add.onclick=async()=>{if(!validTrim())return showStatus('Choose a main video first.');stopAllAudioPreviews();const original=media[0];add.disabled=true;try{const f=await fetchCreatorMusic(track);if(original!==media[0]||busy)throw Error('The project changed. Add music again.');await addAudio(f,track[1],0,.14,creatorCredit(track),{loop:true});$('musicStatus').textContent='Added. Attribution included when exporting for publishing.';}catch(e){$('musicStatus').textContent=e.message;}finally{add.disabled=false;}};row.append(label,preview,add,source);list.append(row);}}
$('musicSearch').oninput=()=>{renderCreatorMusic();renderMusic()};$('musicStop').onclick=()=>stopAllAudioPreviews();renderCreatorMusic();
function activeMusicCredits(){return [...new Set(extraAudioTracks.filter(a=>a.credit&&a.at<editedDuration()&&a.volume>0).map(a=>a.credit))].join('\n');}

// A preview is transient. Reuse its bytes for Import only while the link matches.
(() => {
  const field=$('tiktokAudioLink'), add=$('tiktokAudioImport'), status=$('tiktokAudioStatus');
  const preview=document.createElement('button');
  preview.textContent='Preview sound';
  preview.id='tiktokAudioPreview';
  add.before(preview);
  let cached=null, loading=null;
  field.addEventListener('input',()=>{
    cached=null;
    if(loading)loading.abort();
    stopAllAudioPreviews();
    status.textContent='Use audio you have permission to reuse.';
  });
  preview.onclick=async()=>{
    if(busy||add.disabled)return;
    let parsed;
    const url=field.value.trim();
    try {
      parsed=new URL(url);
      if(parsed.protocol!=='https:'||!['www.tiktok.com','tiktok.com','vm.tiktok.com','vt.tiktok.com','m.tiktok.com'].includes(parsed.hostname)||parsed.username||parsed.password||parsed.port)throw Error();
    } catch {status.textContent='Paste a valid HTTPS TikTok video or sound link.';return;}
    stopAllAudioPreviews();
    const token=musicPreviewSerial;
    preview.disabled=add.disabled=true;
    const task=taskProgress.begin("TikTok sound", "Preparing sound preview…");
    try{
      if(cached?.url!==url){
        status.textContent='Loading sound preview…';
        loading=new AbortController();
        task.cancellation(()=>loading?.abort(),"Cancel preview");
        const r=await localImportFetch('/api/tiktok/audio',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url,permission:true}),signal:loading.signal});
        if(!r.ok)throw Error('Preview unavailable. Try a permitted video link or import an audio file.');
        const blob=await taskProgress.blob(r,task,"Downloading sound",50*1024*1024,loading.signal);
        task.cancellation(null);task.update("Opening audio preview…");
        if(!blob.size||blob.size>50*1024*1024)throw Error('Empty or oversized sound.');
        if(field.value.trim()!==url)return;
        cached={url,file:new File([blob],'TikTok sound.'+(blob.type==='audio/mpeg'?'mp3':blob.type==='audio/ogg'?'ogg':blob.type.endsWith('webm')?'webm':'m4a'),{type:blob.type})};
      }
      if(token!==musicPreviewSerial){status.textContent='Preview stopped.';return;}
      musicPreviewURL=URL.createObjectURL(cached.file);
      const a=musicPreview=new Audio(musicPreviewURL);
      a.onended=a.onerror=()=>{if(musicPreview===a)stopMusicPreview()};
      await a.play();
      status.textContent='TikTok rights may not transfer to other platforms.';
    }catch(e){
      if(token===musicPreviewSerial){stopMusicPreview();status.textContent=e.message;}
    }finally{task.end();preview.disabled=add.disabled=false;loading=null;}
  };
  add.addEventListener('click',async e=>{
    if(!cached||cached.url!==field.value.trim())return;
    e.stopImmediatePropagation();
    if(!validTrim()||busy)return showStatus('Choose a main clip before importing audio.');
    stopAllAudioPreviews();
    add.disabled=true;
    try{
      await addAudio(cached.file,'TikTok sound',0,.55,null,{loop:true});
      draw();
      status.textContent='Sound added. Check reuse permissions before publishing.';
    }catch(err){status.textContent=err.message;}
    finally{add.disabled=false;}
  },true);
  window.addEventListener('pagehide',()=>{loading?.abort();stopAllAudioPreviews();});
})();
