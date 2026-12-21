// Curated channel presets. Local-only; no API call or media download is needed.
// Channel names are not a live ranking. See docs/BANNER-SOURCES.md for the references.
(() => {
  const featured = [["Clavicular", "clavicular"], ["Adin Ross", "adinross"], ["N3on (Neon)", "n3on"], ["xQc", "xqc"], ["LosPollosTV", "lospollostv"], ["Cuffem", "cuffem"], ["DeenTheGreat", "deenthegreat"], ["GymSkin", "gymskin"], ["WestCOL", "westcol"], ["Trainwreckstv", "trainwreckstv"], ["Ice Poseidon", "iceposeidon"]];
  const more = [["3li_Boltx", "3li_boltx"], ["3mr", "3mr"], ["Absi", "absi"], ["Ac7ionMan", "ac7ionman"], ["Adriano Zendejas", "adrianozendejas32"], ["aktor", "aktor"], ["allanstag", "allanstag"], ["Asmongold", "asmongold"], ["Atro", "atro"], ["BEROiq", "beroiq"], ["Biscoitao", "biscoitao"], ["Bistecone", "bistecone"], ["BruceDropEmOff", "brucedropemoff"], ["Brunenger", "brunenger"], ["Buddha", "buddha"], ["Chanty", "chanty"], ["Coringa", "coringa"], ["Coscu", "coscu"], ["Cry", "cry"], ["DavoXeneize", "davooxeneize"], ["dayana1126", "dayana1126"], ["DeshaeFrost", "deshaefrost"], ["Drb7h", "drb7h"], ["ElmiilloR", "elmiillor"], ["fontinnelerj", "fontinnelerj"], ["fujisawanana", "fujisawanana"], ["Fwaz", "fwaz"], ["G2G", "g2g"], ["gabepeixe", "gabepeixe"], ["Gaules", "gaules"], ["GMHikaru", "gmhikaru"], ["JonVlogs", "jonvlogs"], ["Kanel Joseph", "kaneljoseph"], ["korekore_ch", "korekore_ch"], ["LaCobraaa", "lacobraaa"], ["LaSapaaaaa", "lasapaaaaa"], ["Lonche", "lonche"], ["Maddyson", "maddyson"], ["Maherco", "maherco"], ["MessyMaj", "messymaj"], ["MrStivenTC", "mrstiventc"], ["NEEXcsgo", "neexcsgo"], ["niter", "niter"], ["Odablock", "odablock"], ["odayyouyou", "odayyouyou"], ["PaymoneyWubby", "paymoneywubby"], ["PeanutsLive", "peanutslive"], ["Polex", "polex"], ["Razzgo", "razzgo"], ["Reydelacity", "reydelacity"], ["Roshtein", "roshtein"], ["RRaenee", "rraenee"], ["Samulx", "samulx"], ["Spreen", "spreen"], ["SxB", "sxb"], ["Tarboun", "tarboun"], ["TJR", "tjr"], ["Togi", "togi"], ["yetz", "yetz"], ["YoloAventuras", "yoloaventuras"], ["YourRAGE", "yourrage"], ["zEkO", "zeko"]];
  const search = $("bannerSearch"), select = $("bannerPreset"), help = $("bannerPresetHelp");
  const normalize = s => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const all = new Map([...featured,...more].map(([name,slug])=>[slug,name]));
  function render() {
    const q = normalize(search.value);
    select.replaceChildren(new Option("Select a streamer…", ""));
    let count = 0;
    for (const [label, list] of [["Quick picks", featured], ["More streamers", more]]) {
      const group = document.createElement("optgroup"); group.label = label;
      for (const [name, slug] of list) {
        if (q && !normalize(name).includes(q) && !normalize(slug).includes(q)) continue;
        group.append(new Option(name + " · @" + slug, slug)); count++;
      }
      if (group.children.length) select.append(group);
    }
    select.disabled = !count;
    help.textContent = count ? count + " presets · choose one to apply its banner." : "No matching streamer. Enter any Kick username below.";
  }
  search.addEventListener("input", render);
  select.addEventListener("change", () => {
    const slug = select.value;
    if (!all.has(slug)) return;
    $("custom").value = "";
    $("creator").value = slug;
    // Use the existing renderer and invalidate a previously exported video.
    $("creator").dispatchEvent(new Event("input", {bubbles:true}));
    help.textContent = "Applied KICK.COM/" + slug.toUpperCase();
    select.value = ""; // Action picker, not another project setting; repeat selection is possible.
  });
  $("creator").addEventListener("input", () => {
    const slug = $("creator").value.trim().replace(/^@/, "").toLowerCase();
    help.textContent = all.has(slug) ? "Selected " + all.get(slug) + "." : "Custom Kick username.";
  });
  $("reset_brand").addEventListener("click", () => {search.value = ""; render();});
  render();
})();
