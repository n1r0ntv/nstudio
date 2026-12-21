"use strict";
// Loaded after edit.js. The preview and exporter share the same frozen frame painters.
let cueBox = null,
  cuePos = null;
const captionEngine = (() => {
  const presets = {
    "Paper punch": ["Anton", "#000000", "#000000", "#ffffff", 74, 0],
    "Keywords": ["Lilita", "#ffda39", "#101010", "#ffffff", 76, 7],
    "Classic white": ["Arial", "#ffffff", "#121212", "#111111", 66, 5],
    "Bold yellow": ["Anton", "#ffda39", "#0b0b0b", "#171717", 78, 8],
    "Electric blue": ["Lilita", "#52b3ff", "#101622", "#142744", 72, 7],
    "Lime punch": ["Anton", "#baff54", "#111111", "#161616", 82, 9],
    "Soft pink": ["Arial", "#ff9fd1", "#30202c", "#201820", 65, 4],
    "Newsroom": ["Arial", "#ffffff", "#000000", "#242424", 54, 3],
    "Comic": ["Lilita", "#ffec84", "#151515", "#222222", 82, 9],
    "Clean serif": ["Georgia", "#f6f1df", "#181818", "#202020", 62, 3],
    "High contrast": ["Anton", "#ffffff", "#000000", "#000000", 96, 13],
    "Subtle subtitle": ["Arial", "#e5e7eb", "#111111", "#141414", 46, 2],
    "Retro mono": ["monospace", "#ffffff", "#101010", "#111111", 58, 4],
    "Orange impact": ["Anton", "#ff9b43", "#111111", "#181818", 80, 8],
    Spotlight: ["Anton", "#ffffff", "#10101d", "#221c3c", 70, 7],
    Streamer: ["Lilita", "#ffffff", "#000000", "#000000", 72, 7],
    Punch: ["Anton", "#8dc5ff", "#11131b", "#152031", 92, 9],
    Karaoke: ["Arial", "#6cf6ff", "#080817", "#0c1132", 64, 5],
    Box: ["Arial", "#ffffff", "#15182c", "#2346cc", 60, 0],
    Pop: ["Anton", "#fff348", "#090909", "#182745", 66, 6],
    Plain: ["Georgia", "#ffffff", "#10111a", "#182745", 54, 3],
    Minimal: ["Arial", "#ffffff", "#111111", "#171717", 58, 2],
    Gaming: ["Anton", "#ffffff", "#000000", "#151515", 88, 10],
    Golden: ["Lilita", "#ffe058", "#141414", "#171717", 76, 6],
    Ice: ["Anton", "#83c9ff", "#10243b", "#171717", 76, 7],
    "Word pop": ["Lilita", "#ffffff", "#000000", "#171717", 84, 8],
    "Blue box": ["Arial", "#ffffff", "#000000", "#194782", 64, 0],
    "Emoji punch": ["Lilita", "#ffffff", "#141414", "#171717", 76, 7],
    "Colour mix": ["Anton", "#ffffff", "#111111", "#171717", 70, 6],
    "Colour + emoji": ["Lilita", "#ffffff", "#111111", "#171717", 72, 7],
    "Accent pop": ["Anton", "#ffffff", "#101010", "#171717", 82, 8],
    "Clean box": ["Arial", "#ffffff", "#000000", "#171717", 58, 0],
  };
  const keys = ["font", "ink", "edge", "paper", "pt", "stroke"];
  const language = document.createElement("select");
  language.id = "lang";
  language.setAttribute("aria-label", "Speech language");
  language.append(new Option("Detect language · keep original", "auto"));
  const names = new Intl.DisplayNames(["en"], { type: "language" });
  for (const code of "it en es fr de pt ar nl pl ro tr ru uk hi ur ja ko zh af am as az ba be bg bn bo br bs ca cs cy da el et eu fa fi fo gl gu ha haw he hr ht hu hy id is jw ka kk km kn la lb ln lo lt lv mg mi mk ml mn mr ms mt my ne no oc pa ps sa sd si sk sl sn so sq sr su sv sw ta te tg th tk tl tt uz vi yi yo".split(
    " ",
  )) {
    language.append(new Option(names.of(code), code));
  }
  $("transcribe").before(language);
  $("look").replaceChildren(
    ...Object.keys(presets).map((k) => new Option(k, k)),
  );
  $("look").setAttribute("aria-label", "Subtitle preset");
  $("font").setAttribute("aria-label", "Subtitle font");
  const note = document.createElement("small");
  note.textContent =
    "Spotlight follows each word. Punch shows one at a time. Karaoke colours the line as you speak.";
  $("look").parentNode.after(note);
  const keywordLabel = document.createElement("label");
  const keywords = document.createElement("input");
  keywords.id = "cueKeywords";
  keywords.placeholder = "win, goal, clutch";
  keywords.maxLength = 250;
  keywordLabel.append("Words to highlight", keywords);
  note.after(keywordLabel);
  keywords.oninput = () => { clearFinished(); draw(); };
  // A non-destructive caption filter: original transcript and speech onsets remain intact.
  // Whole words are matched with Unicode letter/number boundaries, not substrings.
  const defaultBlurWords = [...new Set(`fuck fucks fucked fucking fucker fuckers fuckin fuckin' fuk fukin fkn fck fcking fuckhead fuckheads fuckface fuckfaces fuckwit fuckwits fuckup fuckups fuckoff motherfuck motherfucker motherfuckers motherfucking motherfuckin motherfucked shit shits shitty shitting shitter shitters shithead shitheads shitface shitfaces bullshit bullshits bullshitting horseshit batshit dipshit dipshits dumbshit dumbshits chickenshit jackshit holyshit apeshit shitshow shitstorm shite shites sh1t ass asses asshole assholes arse arses arsehole arseholes dumbass dumbasses smartass smartasses jackass jackasses badass badasses bitch bitches bitching bitched bitchy biatch biatches bastard bastards cunt cunts cunty dick dicks dickhead dickheads dickwad dickwads dickface cock cocks cocksucker cocksuckers pussy pussies prick pricks wanker wankers wank wanking wanked twat twats bollocks bollock bugger buggers buggering piss pissed pisses pissing pisshead pissheads pisstake damn damned dammit goddamn goddammit goddamned hell douche douchebag douchebags slut sluts whore whores skank skanks tosser tossers knobhead knobheads bellend bellends sod sods nonce nonces retard retards retarded faggot faggots fag fags nigger niggers nigga niggas chink chinks spic spics kike kikes dyke dykes
cazzo cazzi cazzata cazzate cazzone cazzoni cazzaro cazzari cazzeggio cazzeggiare incazzato incazzata incazzati incazzate incazzare incazzarsi scazzato scazzata scazzati scazzate scazzare fanculo vaffanculo affanculo fottiti fottuto fottuta fottuti fottute fottere fottiamo fottete fottendo fotte fotti merda merde merdoso merdosa merdosi merdose smerdare stronzo stronza stronzi stronze stronzata stronzate stronzissimo stronzissima coglione coglioni coglionata coglionate coglionazzo coglionazzi rincoglionito rincoglionita rincoglioniti rincoglionite testa-di-cazzo rompicazzo rompicoglioni minchia minchiate minchiata minchione minchioni minkia minghia puttana puttane puttanata puttanate puttaniere troia troie troiata troiate zoccola zoccole bastardo bastarda bastardi bastarde porcodio porcodii diocane dioporco diomerda porcamadonna dio-boia madonnaccia cristo-dio culo culi culone culoni culata inculare inculato inculata inculati inculate inculamento
affanculo frocio froci ricchione ricchioni finocchio finocchi checca checche sborrata sborrate sborra sborrare sborrone segaiolo segaioli sega seghe pompino pompini bocchino bocchini cornuto cornuta cornuti cornute maiala maiale baldracca baldracche
mierda mierdas joder jodido jodida jodidos jodidas cojones cojonudo coño coños cabrón cabron cabrones cabrona cabronas puta putas puto putos putada putadas gilipollas gilipollas pendejo pendeja pendejos pendejas carajo carajos chingar chingada chingado chingón chingon pinche mamón mamon mamones culero culera culeros culeras verga vergas hijoputa hijoputas maricón maricon maricones marica maricas
merde merdes putain putains pute putes connard connards connasse connasses conne connes enculé encule enculés encules enculée salope salopes salaud salauds bordel bordels foutre foutu foutue niquer nique niqué niques branleur branleurs bâtard batard bâtards batards fils-de-pute
scheiße scheisse scheiß scheiss scheißer scheisser fick ficken fick fickt gefickt fucker arsch arschloch arschlöcher wichser wichsen hurensohn hurensöhne fotze fotzen schlampe schlampen bastard bastarde verdammt
porra caralho caralhos foda foder fodido fodida fodidos fodidas fodendo merda merdas puta puto putas putos buceta cu cuzão cuzao arrombado arrombada desgraçado desgracado desgraçada desgraçada babaca babacas
`.trim().split(/\s+/u).filter(w => /^[\p{L}\p{N}][\p{L}\p{N}'’-]*$/u.test(w)))].concat(["porco dio", "dio cane", "dio porco", "dio merda", "porca madonna", "figlio di puttana", "figli di puttana", "testa di cazzo", "son of a bitch", "hijo de puta", "fils de pute"]).join(", ");
  const blurPanel = document.createElement("details");
  blurPanel.id = "captionBlur";
  blurPanel.innerHTML = `<summary>Caption Blur · swear words</summary>
    <div class="captionBlurBody">
      <label><input type="checkbox" id="cueBlurEnabled" checked> Automatically censor swear words</label>
      <label>Mask style<select id="cueBlurStyle"><option value="edges">Keep first &amp; last · f**k</option><option value="first">Keep first · f***</option><option value="full">Mask entire word · ****</option><option value="replace">Replace with custom text</option></select></label>
      <label id="cueBlurSymbolLabel">Mask character<input id="cueBlurSymbol" value="*" maxlength="4" placeholder="*"></label>
      <label id="cueBlurReplacementLabel" hidden>Replacement text<input id="cueBlurReplacement" value="[censored]" maxlength="40"></label>
      <label>Blocked words (editable)<textarea id="cueBlurWords" rows="7" spellcheck="false" maxlength="40000"></textarea></label>
      <small>Separate words with commas or new lines. Add <code>word = replacement</code> for an individual override. Delete words you want to allow.</small>
      <div class="row"><button type="button" id="cueBlurReset">Restore defaults</button><small id="cueBlurCount"></small></div>
      <label>Test a caption<input data-blur-test value="What the fuck!" maxlength="200"></label>
      <output id="cueBlurExample" aria-live="polite"></output>
      <small>Preview and export only. Audio and original caption text are unchanged. Check captions for missed words or alternate spellings.</small>
    </div>`;
  $("saveCaptionRows").after(blurPanel);
  const blurIds = ["cueBlurEnabled", "cueBlurStyle", "cueBlurSymbol", "cueBlurReplacement", "cueBlurWords"];
  const blurDefaults = [true, "edges", "*", "[censored]", defaultBlurWords];
  const blurStorage = "nstudio.captionBlur.v1";
  function blurValues() { return blurIds.map(id => $(id)[$(id).type === "checkbox" ? "checked" : "value"]); }
  function loadBlurValues(values) {
    blurIds.forEach((id, i) => { $(id)[$(id).type === "checkbox" ? "checked" : "value"] = typeof values?.[i] === typeof blurDefaults[i] ? values[i] : blurDefaults[i]; });
    if (!["edges", "first", "full", "replace"].includes($("cueBlurStyle").value)) $("cueBlurStyle").value = "edges";
  }
  function loadBlurPreferences() {
    try { loadBlurValues(JSON.parse(localStorage.getItem(blurStorage) || "null")); }
    catch { loadBlurValues(blurDefaults); }
  }
  function saveBlurPreferences() { try { localStorage.setItem(blurStorage, JSON.stringify(blurValues())); } catch {} }
  loadBlurPreferences();
  // Canonicalize for accent-aware case-insensitive matching while retaining punctuation in the original.
  const blurKey = value => value.normalize("NFC").toLowerCase().replace(/’/gu, "'");
  let ruleSource = null, rules = new Map(), matcher = null;
  function updateBlurRules() {
    const source = $("cueBlurWords").value;
    if (source === ruleSource) return;
    ruleSource = source;
    rules = new Map();
    for (const entry of source.split(/[,\n]+/u)) {
      const pos = entry.indexOf("=");
      const key = blurKey((pos < 0 ? entry : entry.slice(0, pos)).trim()).replace(/\s+/gu, " ");
      if (!key || key.length > 100 || !/[\p{L}\p{N}]/u.test(key)) continue;
      rules.set(key, pos < 0 ? null : entry.slice(pos + 1).trim().slice(0, 80));
    }
    // The token expression is bounded by non-word characters; never match ass inside class.
    const escaped = [...rules.keys()].sort((a, b) => b.length - a.length).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "['’]").replace(/ /g, "\\s+"));
    matcher = escaped.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${escaped.join("|")})(?![\\p{L}\\p{N}])`, "giu") : null;
  }
  function makeCensor() {
    updateBlurRules();
    const [enabled, style, mask, replacement] = blurValues();
    const char = Array.from(mask.trim() || "*")[0];
    if (!enabled || !matcher) return text => text;
    const re = matcher, dictionary = rules;
    return text => text.normalize("NFC").replace(re, match => {
      const override = dictionary.get(blurKey(match).replace(/\s+/gu, " "));
      if (override !== null && override !== undefined) return override;
      if (style === "replace") return replacement || "[censored]";
      return match.replace(/[\p{L}\p{N}]+/gu, part => {
        const letters = Array.from(part), n = letters.length;
        if (style === "edges" && n >= 3) return letters[0] + char.repeat(n - 2) + letters[n - 1];
        if (style === "first" && n >= 2) return letters[0] + char.repeat(n - 1);
        return char.repeat(n);
      });
    });
  }
  // Apply a single filter pass to a line, preserving the number and boundaries of timed items.
  // Phrases can be masked across word boundaries; custom replacements stay at their first word onset.
  function maskTimed(items, censor) {
    updateBlurRules();
    if (!$("cueBlurEnabled").checked || !matcher) return items.slice();
    items = items.map(item => item.normalize("NFC"));
    const joined = items.join(" ");
    const output = items.map(() => "");
    const spans = []; let offset = 0;
    for (const item of items) { spans.push([offset, offset + item.length]); offset += item.length + 1; }
    const appendRange = (start, end) => spans.forEach(([a,b], i) => { const l=Math.max(a,start), r=Math.min(b,end); if(l<r) output[i] += joined.slice(l,r); });
    // Use the same matching expression as the preview sample, including curly apostrophes.
    let cursor = 0;
    for (const match of joined.matchAll(matcher)) {
      const start = match.index, end = start + match[0].length;
      appendRange(cursor,start);
      const changed = censor(match[0]);
      const positions = spans.map(([a,b],i)=>({a,b,i})).filter(({a,b})=>a<end&&b>start);
      const chunks = changed.split(/\s+/u);
      if (positions.length > 1 && chunks.length === positions.length) positions.forEach(({i},k)=>output[i]+=chunks[k]);
      else if (positions.length) output[positions[0].i] += changed;
      cursor=end;
    }
    appendRange(cursor,joined.length);
    return output;
  }
  let lastBlurPanel = null;
  function refreshBlurPanel() {
    const signature = JSON.stringify([...blurValues(), blurPanel.querySelector("[data-blur-test]").value]);
    if (lastBlurPanel === signature) return;
    lastBlurPanel = signature;
    updateBlurRules();
    const style = $("cueBlurStyle").value;
    $("cueBlurSymbolLabel").hidden = style === "replace";
    $("cueBlurReplacementLabel").hidden = style !== "replace";
    $("cueBlurCount").textContent = rules.size + " blocked entries";
    $("cueBlurExample").textContent = makeCensor()(blurPanel.querySelector("[data-blur-test]").value);
  }
  for (const id of blurIds) $(id).addEventListener("input", () => { saveBlurPreferences(); clearFinished(); refreshBlurPanel(); draw(); });
  blurPanel.querySelector("[data-blur-test]").addEventListener("input", refreshBlurPanel);
  $("cueBlurReset").onclick = () => { loadBlurValues(blurDefaults); saveBlurPreferences(); clearFinished(); refreshBlurPanel(); draw(); };
  refreshBlurPanel();
  const normalize = t => t.normalize("NFC").toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  const apply = () =>
    keys.forEach((id, i) => ($(id).value = presets[$("look").value][i]));
  $("look").value = "Streamer";
  apply();
  $("look").onchange = () => {
    apply();
    draw();
  };
  for (const id of [...keys, "visible", "cues", "cueAccent1","cueAccent2","cueAccent3","cueEmoji"]) $(id).oninput = () => draw();
  const stamps = new Map();
  let cache = "",
    frames = [];
  function transcribed(words, duration, target=null) {
    const nextStamps = new Map();
    const rows = [];
    let group = [],
      previous = 0;
    function flush() {
      if (!group.length) return;
      const row = [
        group[0].a,
        group.at(-1).b,
        group.map((w) => w.text).join(" "),
      ].join(" ");
      rows.push(row);
      nextStamps.set(row, group);
      group = [];
    }
    for (const [from, to, raw] of words) {
      const text = raw.trim().replace(/\s+/g, " ");
      let a = Math.max(previous, +from.toFixed(3)),
        b = Math.min(duration, +to.toFixed(3));
      if (!text) continue;
      if (!(a < b)) { if(group.length && b>group.at(-1).a+.02){const prior=group.at(-1);a=Math.max(prior.a+.01,Math.min(b-.01,(prior.a+b)/2));prior.b=a;previous=a;}else continue;}
      if (
        group.length &&
        (a - previous > 0.35 ||
          group.length >= 4 ||
          b - group[0].a > 2.5 ||
          group.reduce((n, w) => n + w.text.length, text.length) > 27)
      )
        flush();
      group.push({ a, b, text });
      previous = b;
      if (/[.?!。！？]$/u.test(text)) flush();
    }
    flush();
    if(target)for(const [row,times] of nextStamps)target.set(row,times);
    else if (rows.length) compile.restore(nextStamps);
    return rows.join("\n");
  }
  // Whisper sees the edited clock. Stored cues are trim-relative in source order.
  // Group each retained span separately so no line bridges a deletion or reorder.
  function projectWords(words,spans,begin){
    let cursor=0,first=null;
    const stamps=new Map();
    for(const [a,b] of spans){
      const endTime=cursor+b-a,part=[];
      for(const [from,to,text] of words){
        if(!Number.isFinite(from)||!Number.isFinite(to)||typeof text!=="string")continue;
        const middle=(from+to)/2;
        if(middle<cursor||middle>=endTime)continue;
        part.push([a-begin+Math.max(0,from-cursor),a-begin+Math.min(b-a,to-cursor),text]);
      }
      const rows=transcribed(part,Math.round((b-begin)*1000)/1000,stamps);
      if(rows&&first===null)first=Number(rows.split(" ")[0]);
      cursor=endTime;
    }
    const rows=[...stamps.keys()].sort((a,b)=>parseFloat(a)-parseFloat(b));
    return {stamps,rows,first};
  }
  const captionStatus=(message)=>{
    $("captionStatus36").textContent=message;
    showStatus(message);
  };
  $("transcribe").onclick = async () => {
    if(busy)return;
    const src = media[0],
      begin = start(),
      duration = editedDuration(),spans=sourceSegments();
    if (!src || !validTrim() || duration < 0.1 || duration > 300)
      return captionStatus("Choose a main video with 0.1–300 seconds of retained footage.");
    if($("captionEditStatus").textContent==="Unsaved text changes")
      return captionStatus("Save your caption edits before generating new captions.");
    if (
      $("cues").value.trim() &&
      !await nConfirm("Replace the existing timed captions?")
    )
      return;
    const original = $("cues").value;
    const button = $("transcribe");
    button.disabled = true;
    if(!src.paused)stopEditorPlayback();
    captionStatus("Preparing audio from the edited timeline…");
    try {
      const words = await analyseMedia("speech", {
        lang: language.value,
        accuracy: $("accuracy").value,
        source:$("captionSource").value,backend:$("captionBackend").value,
      });
      if (src !== media[0] || begin !== start() || JSON.stringify(spans)!==JSON.stringify(sourceSegments()))
        throw Error("Media or trim changed. Run captions again.");
      if ($("cues").value !== original||$("captionEditStatus").textContent==="Unsaved text changes") throw Error("Caption edits kept. Run captions again to replace them.");
      if (!words?.length)
        throw Error("No speech detected. Try choosing the spoken language.");
      const {rows,stamps,first}=projectWords(words,spans,begin);
      if (!rows.length) throw Error("No usable speech timing found.");
      cutCommit();
      compile.restore(stamps);
      $("cues").value = rows.join("\n");
      $("visible").checked = true;
      $("cues").dispatchEvent(new Event("input",{bubbles:true}));
      src.currentTime = begin + first;
      $("seek").value=editTime(src.currentTime);
      sync();
      draw();
      captionStatus(rows.length+" caption lines ready. Select a timestamp to review.");
    } catch (err) {
      captionStatus(err.message);
    } finally {
      button.disabled = false;
    }
  };
  function compile(duration) {
    if (!$("visible").checked || !$("cues").value.trim()) return [];
    const look = $("look").value;
    const [family, ink, edge, paper, pt, stroke] = keys.map((k) => $(k).value);
    const accents=["cueAccent1","cueAccent2","cueAccent3"].map(id=>$(id).value);
    const pos = cuePos || [
      W / 2,
      split ? topH() - (look === "Streamer" ? 164 : 0) : H * 0.68,
    ];
    const id = JSON.stringify([
      duration,
      look,
      keywords.value,
      blurValues(),
      ...["cueAccent1","cueAccent2","cueAccent3","cueEmoji"].map(id=>$(id).value),
      family,
      ink,
      edge,
      paper,
      pt,
      stroke,
      pos,
      $("cues").value,
    ]);
    if (id === cache) return frames;
    const censor = makeCensor();
    const highlighted = new Set(keywords.value.split(/[,\s]+/).map(censor).map(normalize).filter(Boolean));
    const result = [];
    let last = 0;
    for (const [index, line] of $("cues").value.split("\n").entries()) {
      const row = line.trim();
      if (!row) continue;
      const [from, to, ...words] = row.split(/\s+/);
      const a = Number(from),
        b = Number(to);
      if (!(a >= last && b > a && b <= duration + 0.001 && words.length))
        throw Error(
          "Check caption line " +
            (index + 1) +
            ". Use increasing times inside the trim, e.g. 0 1.5 Hello",
        );
      last = b;
      const dynamic = ["Streamer", "Punch", "Karaoke", "Spotlight", "Word pop"].includes(
        look,
      );
      const moments = stamps.get(row);
      const maskedWords = maskTimed(words, censor);
      const timed = dynamic
        ? maskTimed(moments?.map((w) => w.text) ?? words, censor)
        : [maskedWords.join(" ")];
      for (let i = 0; i < timed.length; i++) {
        if (result.length >= 900)
          throw Error(
            "Over 900 caption frames. Choose Pop, Box or Plain, or shorten the trim.",
          );
        const startTime = (k) =>
          k >= timed.length ? b : (dynamic ? (moments?.[k]?.a ?? a + ((b - a) * k) / timed.length) : a);
        const items = ["Colour mix","Colour + emoji","Emoji punch","Accent pop"].includes(look) ? maskedWords.concat(["Colour + emoji","Emoji punch"].includes(look)&&$("cueEmoji").value.trim() ? [$("cueEmoji").value.trim()] : []) : ["Streamer", "Punch", "Word pop"].includes(look)
          ? [timed[i].toUpperCase()]
          : look === "Keywords" ? maskedWords : look === "Paper punch" ? [maskedWords.join(" ").toUpperCase()] : timed;
        result.push({
          a: startTime(i),
          b: Math.min(duration, startTime(i + 1)),
          paint(c, time = startTime(i)) {
            c.save();
            c.textAlign = "left";
            c.textBaseline = "middle";
            c.lineJoin = "round";
            let size = +pt,
              width,
              gap,
              weights;
            do {
              c.font =
                (["Anton", "Lilita"].includes(family) ? "" : "bold ") +
                size +
                "px " +
                family +
                ", sans-serif";
              gap = c.measureText(" ").width;
              weights = items.map((t) => c.measureText(t).width);
              width =
                weights.reduce((a, b) => a + b, 0) + gap * (items.length - 1);
              if (width <= W - 96) break;
            } while (--size >= 18);
            if (width > W - 96) {
              c.restore();
              throw Error("Shorten caption line " + (index + 1) + ".");
            }
            const w = width + 60,
              h = size * 1.55 + 16;
            const x = clamp(pos[0], w / 2 + 8, W - w / 2 - 8),
              y = clamp(pos[1], h / 2 + 8, H - h / 2 - 8);
            let cursor = x - width / 2;
            if (["Pop","Word pop","Accent pop","Emoji punch"].includes(look)) {
              const p = clamp((time - startTime(i)) / Math.min(.15, (startTime(i+1)-startTime(i))*.6), 0, 1);
              const scale = .78 + .22 * (1 - Math.pow(1-p,3));
              c.translate(x,y); c.scale(scale,scale); c.translate(-x,-y);
            }
            if (["Paper punch", "Box", "Karaoke", "Blue box", "Clean box"].includes(look)) {
              c.fillStyle = look === "Paper punch" ? paper : paper + "ef";
              c.beginPath();
              c.roundRect(x - w / 2, y - h / 2, w, h, 20);
              c.fill();
            }
            c.lineWidth = +stroke * 2;
            items.forEach((word, j) => {
              c.fillStyle =
                (look === "Keywords" && !highlighted.has(normalize(word))) ||
                (look === "Karaoke" && j > i) ||
                (look === "Spotlight" && j !== i)
                  ? "#ffffff"
                  : ink;
              if (["Colour mix","Colour + emoji","Accent pop"].includes(look)) c.fillStyle = j===0 ? ink : accents[(j-1)%3];
              c.strokeStyle = edge;
              if (+stroke) c.strokeText(word, cursor, y + size * 0.045);
              c.fillText(word, cursor, y + size * 0.045);
              cursor += weights[j] + gap;
            });
            c.restore();
            return [x - w / 2, y - h / 2, w, h];
          },
        });
      }
    }
    cache = id;
    frames = result;
    return result;
  }
  // A spelling correction must not redistribute the original Whisper onsets.
  compile.correct = (oldRow, newRow) => {
    const original = stamps.get(oldRow);
    if (!original || newRow === oldRow) return;
    stamps.delete(oldRow);
    if (newRow) {
      const words = newRow.split(/\s+/).slice(2);
      if (words.length === original.length) {
        stamps.set(newRow, original.map((w, i) => ({ ...w, text: words[i] })));
      } else {
        // Keep unchanged prefix and suffix words anchored when text is inserted.
        const first = original[0].a, last = original.at(-1).b;
        const starts = Array(words.length);
        starts[0] = first;
        for (let i=1; i<Math.min(words.length, original.length); ++i) {
          if (words[i] !== original[i].text || words[i-1] !== original[i-1].text) break;
          starts[i] = original[i].a;
        }
        for (let i=1; i<Math.min(words.length, original.length); ++i) {
          const j = words.length-i;
          if (starts[j] != null || words[j] !== original.at(-i).text) break;
          starts[j] = original.at(-i).a;
        }
        starts.push(last);
        for (let i=1; i<starts.length; ++i) {
          if (starts[i] != null) continue;
          let after=i+1;
          while(starts[after] == null) ++after;
          for (let k=i; k<after; ++k)
            starts[k]=starts[i-1]+(starts[after]-starts[i-1])*(k-i+1)/(after-i+1);
          i=after;
        }
        if (starts.every((a,i) => !i || a > starts[i-1]))
          stamps.set(newRow, words.map((text,i) => ({text,a:starts[i],b:starts[i+1]})));
      }
    }
    cache = "";
  };
  compile.transcribed = transcribed;
  compile.censor = text => makeCensor()(text);
  compile.maskTimed = items => maskTimed(items, makeCensor());
  compile.refreshBlur = refreshBlurPanel;
  compile.loadBlurPreferences = loadBlurPreferences;
  compile.save = () => Array.from(stamps.entries());
  compile.restore = (entries = []) => {
    stamps.clear();
    for (const [key, value] of entries) stamps.set(key, value);
    cache = "";
  };
  compile.refreshKeywords = () => {keywordLabel.hidden = $("look").value !== "Keywords";};
  return compile;
})();
function cueFrames(duration) {
  return captionEngine(duration);
}
function drawCue(c) {
  cueBox = null;
  if (!media[0]) return;
  try {
    const time = outputTime ?? media[0].currentTime - start();
    const current = cueFrames(end() - start()).find(
      (frame) => frame.a <= time && time < frame.b,
    );
    if (current) cueBox = current.paint(c,time);
    $("cues").setCustomValidity("");
  } catch (err) {
    $("cues").setCustomValidity(err.message);
  }
}

// Keep advanced timing separate from the text editor. All content stays plain text.
const cueTiming = $("cues").closest("details");
cueTiming.hidden = false;
cueTiming.querySelector("summary").textContent = "Advanced timing · start, end, text";
$("cues").setAttribute("aria-label","Caption timing in seconds");
let captionEditorSource = null;
function refreshCaptionRows() {
  captionEngine.refreshKeywords();
  captionEngine.refreshBlur();
  const source = $("cues").value;
  if (source === captionEditorSource) return;
  captionEditorSource = source;
  const rows = $("captionRows");
  rows.replaceChildren();
  const frag = document.createDocumentFragment();
  for (const line of source.split("\n")) {
    const m = line.trim().match(/^(\S+)\s+(\S+)\s+(.+)$/);
    if (!m) continue;
    const input = document.createElement("textarea");
    input.rows = 2;
    input.className = "captionTextRow";
    input.value = m[3];
    input.dataset.start = m[1];
    input.dataset.end = m[2];
    input.dataset.row = line.trim();
    input.title = m[1] + " – " + m[2] + " s";
    input.setAttribute("aria-label", "Caption " + (frag.children.length + 1));
    const lineRow=document.createElement("div"),jump=document.createElement("button");
    lineRow.className="captionLine36";
    jump.type="button";jump.textContent=formatTime(+m[1]);jump.title="Go to caption at "+m[1]+" s";
    jump.onclick=()=>{
      if(busy||!validTrim())return;
      const t=start()+Number(m[1]);
      const span=sourceSegments().find(([a,b])=>t<b&&start()+Number(m[2])>a);
      if(!span)return showStatus("This line is outside the retained footage.");
      stopEditorPlayback();
      media[0].currentTime=Math.max(t,span[0]);$("seek").value=editTime(media[0].currentTime);
      sync();focusCaption(input.dataset.row,false);draw();input.focus();
    };
    lineRow.append(jump,input);frag.append(lineRow);
  }
  rows.append(frag);
  $("saveCaptionRows").disabled = !rows.children.length;
  $("captionEditStatus").textContent = $("cues").validationMessage ||
    (rows.children.length ? "Edit words here. Select Save captions when done." : "Generate captions or enter timing below.");
}
const captionDraw = draw;
draw = function(){ captionDraw(); refreshCaptionRows(); };
$("captionRows").oninput = () => {
  $("captionEditStatus").textContent = "Unsaved text changes";
};
$("saveCaptionRows").onclick = async () => {
  if (busy) return;
  const rows = [...$("captionRows").querySelectorAll("textarea")];
  if ($("cues").value.split("\n").filter(s=>s.trim()).length !== rows.length)
    return showStatus("Fix missing text in Advanced timing first.");
  const next = rows.map(r => {
    const text = r.value.trim().replace(/\s+/g, " ");
    return text ? [r.dataset.start,r.dataset.end,text].join(" ") : "";
  });
  if (next.some(line => !line) && !await nConfirm("Remove empty caption lines?")) return;
  rows.forEach((r,i) => captionEngine.correct(r.dataset.row, next[i]));
  const scroll = $("captionRows").scrollTop;
  $("cues").value = next.filter(Boolean).join("\n");
  $("cues").dispatchEvent(new Event("input", {bubbles:true}));
  $("captionRows").scrollTop = scroll;
  $("captionEditStatus").textContent = $("cues").validationMessage || "Captions saved.";
};
refreshCaptionRows();
