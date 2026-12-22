/* Local text helpers; no network calls, credentials or fabricated trend data. */
(()=>{
 const by=id=>document.getElementById(id), button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;return b};
 const fire=el=>el.dispatchEvent(new Event('input',{bubbles:true}));
 const insert=(el,text)=>{const a=el.selectionStart??el.value.length,b=el.selectionEnd??a;el.setRangeText(text,a,b,'end');fire(el);el.focus()};
 const phrases=()=>by('cues').value.split('\n').map(x=>x.trim().split(/\s+/).slice(2).join(' ')).filter(x=>x.length>3);
 const clipName=()=>{const n=media[0]?.file?.name||by('f0')?.files?.[0]?.name||'';return n.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').slice(0,100)};
 const words=()=>{const stop=new Set('the and that this with from have what when your just like you are was for not but they there then can will all about che non per una sono con come della delle quello questo cosa alla anche gli dei del lui lei'.split(' ')),counts=new Map();for(const w of (phrases().join(' ')+' '+by('text').value+' '+clipName()).toLowerCase().match(/[\p{L}][\p{L}\p{N}]{2,}/gu)||[])if(!stop.has(w))counts.set(w,(counts.get(w)||0)+1);return [...counts].sort((a,b)=>b[1]-a[1]).map(x=>x[0]).slice(0,12)};
 const italian=()=>by('lang')?.value==='it'||/\b(che|non|sono|questa|questo|ragazzi|perché)\b/i.test(phrases().join(' '));
 function choices(kind){const p=phrases(),quote=(p.find(x=>x.length>=12&&x.length<=90)||p[0]||clipName()||'').slice(0,90),topic=words().slice(0,3).join(' · '),it=italian();if(kind==='keywords')return words();if(!quote)return it?['Guarda fino alla fine','Il momento da non perdere']:['Watch until the end','The moment to watch'];return [...new Set([quote,it?'Il momento: '+quote:'The moment: '+quote,it?'Da non perdere: '+quote:'Don’t miss this: '+quote,topic])].filter(Boolean)}
 function show(id,items,fn){const box=by(id);box.replaceChildren();box.hidden=false;if(!items.length){box.textContent='Generate captions or enter text to get relevant suggestions.';return}for(const s of items)box.append(button(s,()=>{fn(s);box.hidden=true}));}
 by('headlineSuggest').onclick=()=>show('headlineSuggestions',choices('headline'),s=>{by('text').value=s.slice(0,240);fire(by('text'))});
 by('addCredits').onclick=()=>{const credits=[split&&secondaryCredit?secondaryCredit:'',typeof finishedMusicCredits==='undefined'?'':finishedMusicCredits].filter(Boolean).join('\n');if(credits){if(!by('desc').value.includes(credits))insert(by('desc'),'\n\n'+credits)}else by('tagStatus').textContent='No source credits are attached to this export.'};
 by('captionSuggest').onclick=()=>show('captionSuggestions',choices('keywords'),s=>{const el=by('cueKeywords');el.value=[el.value,s].filter(Boolean).join(', ');fire(el)});
 const d=document.createElement('dialog');d.id='emojiDialog';d.innerHTML='<div class="row"><b>Emoji library</b><button type="button" id="emojiClose">Close</button></div><input id="emojiSearch" placeholder="Search emoji or name" aria-label="Search emoji"><select id="emojiCategory" aria-label="Emoji category"></select><div id="emojiGrid"></div><button type="button" id="emojiMore">Show more</button><small id="emojiCount"></small>';document.body.append(d);
 const data=window.NStudioEmojiData||[],categories=[...new Set(data.map(x=>x[2]))];by('emojiCategory').append(new Option('All emoji',''),...categories.map(x=>new Option(x,x)));let target,limit=180;
 const emojiAliases={funny:'😂 🤣 😆 😹 😜 🤪 😝 😛 🤡 💀 😭 🗿',happy:'😀 😃 😄 😁 😊 🙂 ☺️ 😇 🥰 😍 🤩 🥳 😆 😌',angry:'😠 😡 🤬 😤 👿 💢 😾 🔥',sad:'😢 😭 😞 😔 😟 😥 ☹️ 🙁 🥺 💔',love:'❤️ 💕 💖 💗 💘 💝 💞 💓 🥰 😍 😘 💋 🫶',laugh:'😂 🤣 😆 😹 😄',cry:'😭 😢 🥹 😿',shock:'😱 😳 😮 🤯 😲 🫢',scared:'😨 😰 😱 🫣 😬',cool:'😎 🥶 🆒 🔥',fire:'🔥 ❤️‍🔥 🧯',win:'🏆 🥇 🎉 🙌',money:'💰 💵 💸 🤑 💳',sleep:'😴 💤 🛌',think:'🤔 🧐 💭',sus:'🤨 🧐 👀',gym:'💪 🏋️ 🏋️‍♂️ 🏋️‍♀️',football:'⚽ 🏟️ 🥅',game:'🎮 🕹️ 👾',clap:'👏 🙌',heart:'❤️ 🩷 🧡 💛 💚 💙 🩵 💜 🤍 🖤 🤎',embarrassed:'😳 🫣 🙈',celebrate:'🥳 🎉 🎊 🙌 🍾',silly:'🤪 😜 😝 🤡',rabbia:'😠 😡 🤬',felice:'😀 😃 😄 😊 🥳',ridere:'😂 🤣 😆',amore:'❤️ 🥰 😍',triste:'😢 😭 😔',happiness:'😀 😁 😊 🥳',hilarious:'😂 🤣 😆 💀'};
 function render(){const q=by('emojiSearch').value.trim().toLowerCase(),cat=by('emojiCategory').value,aliases=(emojiAliases[q]||'').split(' '),terms=q.split(/\s+/).filter(Boolean),matches=data.filter(x=>(!cat||x[2]===cat)&&(!q||aliases.includes(x[0])||x[0].includes(q)||terms.every(t=>x[1].toLowerCase().includes(t))));if(q)matches.sort((a,b)=>{const rank=x=>aliases.includes(x[0])?aliases.indexOf(x[0]):x[1].toLowerCase().startsWith(q)?100:x[1].toLowerCase().includes(q)?200:300;return rank(a)-rank(b)});const grid=by('emojiGrid');grid.replaceChildren();for(const [e,n] of matches.slice(0,limit)){const b=button(e,()=>{d.close();if(target.id==='cueEmoji'){target.value=e;fire(target)}else insert(target,e)});b.title=n;b.setAttribute('aria-label',n);grid.append(b)}by('emojiCount').textContent=`${Math.min(limit,matches.length)} / ${matches.length} matching emoji`;by('emojiMore').hidden=matches.length<=limit;}
 function open(el){target=el;limit=180;by('emojiSearch').value='';by('emojiCategory').value='';render();d.showModal();by('emojiSearch').focus()}
 by('emojiClose').onclick=()=>d.close();by('emojiMore').onclick=()=>{limit+=180;render()};for(const id of ['emojiSearch','emojiCategory'])by(id).oninput=()=>{limit=180;render()};by('headlineEmoji').onclick=()=>open(by('text'));by('captionEmoji').onclick=()=>open(by('cueEmoji'));by('descriptionEmoji').onclick=()=>open(by('desc'));
 const styles=by('captionStyleCards'),look=by('look');for(const o of look.options){const b=button('',()=>{look.value=o.value;look.dispatchEvent(new Event('change',{bubbles:true}));fire(look);mark()});const sample=document.createElement('b');sample.textContent=/emoji/i.test(o.value)?'Hey 🔥':/colour|accent/i.test(o.value)?'Hey world':'Hey world';sample.style.color=/yellow|gold/i.test(o.value)?'#ffda39':/blue|ice/i.test(o.value)?'#75bcff':/lime/i.test(o.value)?'#baff54':'white';const name=document.createElement('small');name.textContent=o.value;b.dataset.style=o.value;b.append(sample,name);styles.append(b)}function mark(){for(const b of styles.children)b.setAttribute('aria-pressed',String(b.dataset.style===look.value))}look.addEventListener('change',mark);look.addEventListener('input',mark);mark();
 const desc=by('desc'),tagBox=by('tagSuggestions');let current=[];
 // Curated tag vocabulary, not filenames, titles, names or arbitrary speech tokens.
 const base={TikTok:['clips','tiktokclips','streamerclips','streamhighlights','contentcreator','fyp'],Instagram:['reels','reelsvideo','clips','streamerclips','contentcreator'],YouTube:['shorts','youtubeshorts','clips','streamhighlights','contentcreator'],X:['clips','kick','kickclips','streamerclips','streamhighlights']};
 const topics=[
  [/\b(love|relationship|couple|romance|dating|amore|coppia)\b/i,['love','lovestory','loveyou','lovequotes','lovelife','loveedit','relationshipgoals','relationships','couplegoals','couple','romance','dating']],
  [/\b(clavicular|clav|looksmaxxing|looksmax|mogging|mog|mewing)\b/i,['clavicular','looksmaxxing','looksmax','mogging','mewing','selfimprovement']],
  [/\b(fortnite|battle royale|victory royale)\b/i,['fortnite','fortniteclips','fortnitemoments','battleroyale','victoryroyale']],
  [/\b(viral|trending|trend|edit|fyp)\b/i,['viral','viralclips','trending','edit','edits','fyp','foryou','foryoupage']],
  [/\b(anime|manga|cosplay)\b/i,['anime','animeedit','animeclips','manga','cosplay']],
  [/\b(dance|dancing|choreography|ballo)\b/i,['dance','dancetiktok','dancechallenge','dancing']],
  [/\b(pet|dog|cat|animal|cane|gatto)\b/i,['pets','petsoftiktok','dogsoftiktok','catsoftiktok','animals','cuteanimals']],
  [/\b(beauty|hair|barber|haircut)\b/i,['beauty','haircut','barber','hairstyle','hairtok']],
  [/\b(basketball|nba|hoops)\b/i,['basketball','nba','nbaclips','hoops','basketballhighlights']],
  [/\b(study|school|student|exam|college)\b/i,['study','studytok','studentlife','school','studywithme']],

  [/\b(football|soccer|fifa|fc\s?2[567]|goal|penalty|calcio|gol|rigore)\b/i,['football','footballclips','footballtiktok','soccer','fifa','fifaclips','eafc']],
  [/\b(minecraft|creeper|redstone|parkour)\b/i,['minecraft','minecraftclips','minecraftparkour','parkour']],
  [/\b(gta|gtav|fivem|los santos|roleplay)\b/i,['gta5','gtav','fivem','gtarp','roleplay']],
  [/\b(game|gaming|gameplay|gamer|controller|fps|fortnite|warzone|valorant|ranked|boss fight|videogiochi)\b/i,['gaming','gamingclips','gameplay','gamermoments','gamingcommunity']],
  [/\b(stream|streamer|streaming|livestream|twitch|kick|chat|live)\b/i,['streamerclips','streamhighlights','livestream','streamer','kickstreaming']],
  [/\b(funny|laugh|hilarious|joke|comedy|meme|ridere|risata|divertente)\b/i,['funnyclips','funnyvideos','comedy','memes','funnymoments']],
  [/\b(reaction|react|shocked|surprised|reazione|assurdo)\b/i,['reaction','reactionvideo','reactions','reactionclips']],
  [/\b(gym|fitness|workout|lifting|palestra|allenamento)\b/i,['fitness','gym','workout','fitnessmotivation']],
  [/\b(food|cooking|recipe|burger|pizza|cibo|ricetta)\b/i,['food','foodie','foodvideos','cooking']],
  [/\b(music|song|rap|singing|musica|canzone)\b/i,['music','musicclips','musiclover']],
  [/\b(podcast|interview|discussion|intervista)\b/i,['podcast','podcastclips','interview']],
  [/\b(car|cars|driving|racing|motorsport|auto|macchina)\b/i,['cars','cartok','carclips','motorsport']],
  [/\b(makeup|fashion|outfit|skincare|moda)\b/i,['fashion','style','makeup','skincare']],
  [/\b(travel|holiday|vacation|viaggio|vacanza)\b/i,['travel','travelclips','travelvlog']],
  [/\b(motivation|discipline|mindset|motivazione)\b/i,['motivation','mindset','selfimprovement']]
 ];
 const related=['gaming','gamingclips','gameplay','streamer','streamerclips','streamhighlights','funnyclips','funnyvideos','reaction','highlights','viralclips','clipped','gamingcommunity','kickstreaming','twitchclips'];
 function prefix(){const a=desc.selectionStart??desc.value.length,m=desc.value.slice(0,a).match(/(?:^|\s)(#[\p{L}\p{N}_]*)$/u);return m?{a:a-m[1].length,b:a+(desc.value.slice(a).match(/^[\p{L}\p{N}_]*/u)||[''])[0].length,q:m[1].slice(1).toLowerCase()}:null}
 function tags(){
  const p=prefix(),chosen=by('tagPlatform').value,without=p?desc.value.slice(0,p.a)+desc.value.slice(p.b):desc.value;
  const already=new Set((without.match(/#[\p{L}\p{N}_]+/gu)||[]).map(x=>x.slice(1).toLowerCase()));
  const context=phrases().join(' ')+' '+without.replace(/#[\p{L}\p{N}_]*/gu,'');
  const matched=topics.filter(([test])=>test.test(context)).flatMap(([,tags])=>tags);
  const all=[...new Set([...matched,...(base[chosen]||base.TikTok),...related,...topics.flatMap(([,t])=>t)])];
  const q=p?.q||'';
  const direct=q?all.filter(x=>x.startsWith(q)).sort((a,b)=>Number(b===q)-Number(a===q)):all;
  const similar=q?topics.filter(([,t])=>t.some(x=>x.startsWith(q))).flatMap(([,t])=>t):[];
  return [...new Set([...direct,...similar])].filter(x=>!already.has(x)).slice(0,14);
 }
 function addTag(s){const p=prefix();if(p){desc.setRangeText('#'+s+' ',p.a,p.b,'end');fire(desc);desc.focus()}else{insert(desc,(desc.selectionStart>0&&!/\s$/.test(desc.value.slice(0,desc.selectionStart))?' ':'')+'#'+s+' ')}tagBox.hidden=true;desc.setAttribute('aria-expanded','false')}
 function suggest(){current=tags();show('tagSuggestions',current.map(x=>'#'+x),s=>addTag(s.slice(1)));if(!current.length)tagBox.textContent='No matching suggestions. You can type your own hashtag.';desc.setAttribute('aria-expanded','true')}
 desc.addEventListener('input',()=>{if(prefix())suggest();else tagBox.hidden=true});desc.addEventListener('keydown',e=>{if(e.key==='Escape'){tagBox.hidden=true;desc.setAttribute('aria-expanded','false')}if(e.key==='Tab'&&!e.shiftKey&&prefix()&&tags().length){e.preventDefault();addTag(tags()[0])}});by('showTagSuggestions').onclick=suggest;by('tagPlatform').onchange=suggest;
 by('copyHash').onclick=async()=>{insert(desc,'#');try{await navigator.clipboard.writeText('#');by('tagStatus').textContent='Copied # and inserted at cursor.'}catch{by('tagStatus').textContent='Inserted # at cursor.'}};
 for(const id of ['headlineCustomColors','headlineInk','headlinePaper','headlineEdge','cueAccent1','cueAccent2','cueAccent3','cueEmoji'])by(id).addEventListener('input',()=>{clearFinished();draw()});
})();
