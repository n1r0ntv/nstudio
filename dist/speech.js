let speechModel;
function report(message) {
  postMessage({ message });
}
self.onmessage = async ({ data }) => {
  try {
    postMessage({ words: await run(data) });
  } catch (error) {
    postMessage({ error: error.message });
  }
};
async function run({ extra, samples, duration }) {
  // Use the first active portion for language detection. Preserve the original
  // sample positions for transcription and video synchronization.
  let onset = -1;
  for (let i=0; i<samples.length; i+=1600) {
    let sum=0;
    for (let n=i;n<Math.min(i+1600,samples.length);n++) sum+=samples[n]**2;
    if (sum>0.000004) {onset=Math.max(0,i-3200); break;}
  }
  if (onset<0) throw Error("No audible main audio. Check the source or trim.");
  try {
    if (!speechModel) {
      report("Loading multilingual Whisper for this browser…");
      const { pipeline, env } = await import("./transformers.min.js");
      env.allowLocalModels = false;
      env.backends.onnx.wasm.numThreads = 1;
      env.backends.onnx.wasm.wasmPaths = new URL(".", location.href).href;
      speechModel = await pipeline(
        "automatic-speech-recognition",
        "Xenova/whisper-" + (["tiny","base","small"].includes(extra.accuracy) ? extra.accuracy : "base"),
        {
          device: "wasm",
          dtype: "q8",
          progress_callback: (p) => {
            if (p.status === "progress")
              report("Loading captions · " + Math.round(p.progress) + "%");
          },
        },
      );
    }
    report("Transcribing on this device…");
    let language = extra.lang;
    if (language === "auto") {
      const { Tensor } = await import("./transformers.min.js");
      const model = speechModel.model,
        config = model.generation_config;
      const { input_features } = await speechModel.processor(
        samples.subarray(onset, onset + 480000),
      );
      const token = new Tensor(
        "int64",
        BigInt64Array.of(BigInt(config.decoder_start_token_id)),
        [1, 1],
      );
      const answer = await model({ input_features, decoder_input_ids: token });
      const logits = answer.logits.data;
      const best = Object.entries(config.lang_to_id).sort(
        (a, b) => logits[b[1]] - logits[a[1]],
      )[0];
      language = best[0].slice(2, -2);
      for (const value of Object.values(answer)) value?.dispose?.();
      input_features.dispose();
      token.dispose();
    }
    const words=[];
    // Decode overlapping windows rather than relying on a single long pipeline
    // call: the final short window is always included. Keep absolute source times.
    const sr=16000, core=22, pad=3, length=Math.min(duration,samples.length/sr);
    const options={language,task:"transcribe"};
    for(let base=0;base<length;base+=core){
      const lo=Math.max(0,base-pad),hi=Math.min(length,base+core+pad);
      const chunk=samples.slice(Math.round(lo*sr),Math.round(hi*sr));
      let peak=0;for(const x of chunk)peak=Math.max(peak,Math.abs(x));
      if(peak<0.00005)continue;
      const gain=Math.min(8,Math.max(1,0.6/peak));if(gain>1)for(let i=0;i<chunk.length;i++)chunk[i]*=gain;
      report(`Transcribing ${Math.floor(base/60)}:${String(Math.floor(base%60)).padStart(2,"0")} of ${Math.floor(length/60)}:${String(Math.floor(length%60)).padStart(2,"0")} · ${Math.floor(base/length*100)}%`);
      let result, timed=[];
      try{result=await speechModel(chunk,{...options,return_timestamps:"word"});timed=alignedChunks(result.chunks||[],chunk.length/sr);}catch(e){console.warn("Word timestamp fallback",e);}
      const count=t=>String(t||"").trim().split(/\s+/).filter(Boolean).length;
      const expected=count(result?.text),got=timed.reduce((n,r)=>n+count(r[2]),0);
      if(!timed.length||got<expected||timed.some(r=>r[1]-r[0]>5)){
        const phrases=await speechModel(chunk,{...options,return_timestamps:true});
        const rows=alignedChunks(phrases.chunks||[],chunk.length/sr);
        if(rows.length){const expanded=rows.flatMap(([a,b,text])=>{const list=text.trim().split(/\s+/);return list.map((w,i)=>[a+(b-a)*i/list.length,a+(b-a)*(i+1)/list.length,w]);});if(expanded.length>=got||!timed.length)timed=expanded;}
      }
      for(const [a,b,text] of timed){const middle=lo+(a+b)/2;if(middle<base||middle>=Math.min(length,base+core))continue;const start=Math.max(0,lo+a),end=Math.min(duration,lo+b);if(end>start)words.push([start,end,text]);}
    }
    if(!words.length)throw Error("Could not align speech reliably. Try a clearer audio track or a higher accuracy model.");
    report("Finalizing caption timing · 100%");return words.sort((a,b)=>a[0]-b[0]);
  } catch (e) {
    if (e.message?.startsWith("Could not align")) throw e;
    console.warn(e);
    throw Error(
      "Speech model unavailable. Check your connection or enter timed captions manually.",
    );
  }
}

// A missing end stamp inside a phrase must not swallow every subsequent word.
function alignedChunks(chunks, duration) {
  let boundary = duration;
  const result = [];
  for (let i = chunks.length - 1; i >= 0; i--) {
    const {timestamp, text} = chunks[i];
    if (!text?.trim() || !timestamp) continue;
    const a = timestamp[0] ?? chunks[i-1]?.timestamp?.[1] ?? 0;
    if (a < 0 || a >= boundary) continue;
    const b = Math.min(boundary, timestamp[1] > a ? timestamp[1] : boundary);
    result.push([a, b, text]);
    boundary = a;
  }
  return result.reverse();
}
