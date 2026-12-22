"use strict";
// Decode the selected media track, not the preview element (monitor mute is UI-only).
// A demuxed fallback handles containers Safari/Chrome cannot decode as a whole.
async function readAudio(m, rate = 48000) {
  const input = await openInput(m.file);
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) return null; // A genuinely silent source is valid.
    const first = await track.getFirstTimestamp();
    const end = await track.computeDuration();
    const audio = new OfflineAudioContext(2, 1, rate);
    const native = async () => {
      const decoded = await audio.decodeAudioData(await m.file.arrayBuffer());
      if (!decoded.length) throw Error("Empty decoded audio track.");
      // Some native decoders strip leading container edit-list silence.
      if (first > .03 && Math.abs(decoded.duration - (end-first)) < .08 && decoded.duration < end-.025) {
        const pad=Math.round(first*rate), aligned=new AudioBuffer({numberOfChannels:decoded.numberOfChannels,length:pad+decoded.length,sampleRate:rate});
        for(let ch=0;ch<decoded.numberOfChannels;ch++) aligned.copyToChannel(decoded.getChannelData(ch),ch,pad);
        return aligned;
      }
      return decoded;
    };
    const demux = async () => {
      const M=await MB;
      if (!await track.canDecode()) throw Error("Audio decoder unavailable.");
      const sr=await track.getSampleRate(), channels=await track.getNumberOfChannels();
      if (!(end>0 && sr>0 && channels>0)) throw Error("Invalid audio track metadata.");
      const length=Math.ceil(end*sr), result=new AudioBuffer({numberOfChannels:channels,length,sampleRate:sr});
      let written=0;
      for await (const {buffer,timestamp} of new M.AudioBufferSink(track).buffers()) {
        if(buffer.sampleRate!==sr || buffer.numberOfChannels!==channels) throw Error("Audio format changed during decoding.");
        const at=Math.round(timestamp*sr), from=Math.max(0,-at), to=Math.max(0,at), count=Math.min(buffer.length-from,length-to);
        if(count<=0)continue;
        for(let ch=0;ch<channels;ch++)result.copyToChannel(buffer.getChannelData(ch).subarray(from,from+count),ch,to);
        written+=count;
      }
      if(!written)throw Error("No audio samples decoded.");
      if(sr===rate)return result;
      const resample=new OfflineAudioContext(channels,Math.ceil(length*rate/sr),rate), node=resample.createBufferSource();
      node.buffer=result;node.connect(resample.destination);node.start();return resample.startRendering();
    };
    // Prefer timestamp-aware decoding for tracks which start late or have alternatives.
    const preferDemux=first>.03 || (await input.getAudioTracks()).length>1;
    try { return await (preferDemux?demux():native()); }
    catch(firstError) {
      try{return await (preferDemux?native():demux());}
      catch(secondError){throw Error("Cannot decode the audio in this clip. Try an AAC/H.264 MP4. "+(secondError.message||""));}
    }
  } finally { input.dispose(); }
}
function mono(buffer, from, length) {
  if (!buffer) throw Error("No audio track. Try another video.");
  const sr = buffer.sampleRate,
    lo = Math.floor(sr * from),
    hi = Math.min(buffer.length, lo + Math.round(sr * length));
  const samples = new Float32Array(Math.max(0, hi - lo));
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const ch = buffer.getChannelData(c);
    for (let i = 0; i < samples.length; i++)
      samples[i] += ch[i + lo] / buffer.numberOfChannels;
  }
  return samples;
}
function envelope(samples) {
  const data = new Float32Array(Math.floor(samples.length / 320));
  let prev = 0;
  for (let i = 0; i < data.length; i++) {
    let energy = 0;
    for (let j = i * 320; j < (i + 1) * 320; j++)
      energy += samples[j] * samples[j];
    const level = Math.log(1e-6 + energy);
    data[i] = i ? clamp(level - prev, -1, 1) : 0;
    prev = level;
  }
  return data;
}
async function matchAudio(x, y) {
  const overlap = Math.max(
    75,
    Math.min(350, Math.floor(Math.min(x.length, y.length) * 0.55)),
  );
  const scores = [];
  for (let k = overlap - x.length; k <= y.length - overlap; k++) {
    const n = Math.min(x.length, y.length - k);
    let a = 0,
      b = 0,
      c = 0;
    for (let i = Math.max(0, -k); i < n; i++) {
      a += x[i] * x[i];
      b += y[i + k] * y[i + k];
      c += x[i] * y[i + k];
    }
    if (a * b > 1e-5) scores.push([c / Math.sqrt(a * b), k]);
    if (k % 1000 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  scores.sort((a, b) => b[0] - a[0]);
  const best = scores[0],
    other = best && scores.find((v) => Math.abs(v[1] - best[1]) > 5);
  if (!best || best[0] < 0.24 || best[0] - (other?.[0] || 0) < 0.06)
    throw Error("No clear match. Try a manual offset.");
  return { offset: best[1] / 50 };
}
async function analysis(action, extra, duration, task) {
  if (action === "sync"){
    const samples=mono(await readAudio(media[0],16000),start(),duration);
    return matchAudio(
      envelope(samples),
      envelope(mono(await readAudio(media[1], 16000), 0, 300)),
    );
  }
  const samples=new Float32Array(Math.round(duration*16000));
  if(extra.source==="main"){
    const buf=await readAudio(media[0],16000);
    let pos=0;
    for(const [a,b] of sourceSegments()){
      const at=Math.round(pos*16000);
      samples.set(mono(buf,a,b-a).subarray(0,samples.length-at),at);
      pos+=b-a;
    }
  }else{
    const buf=await soundtrack(duration);
    if(!buf)throw Error("No timeline audio. Enable a track or choose Original main audio.");
    const ac=new OfflineAudioContext(1,samples.length,16000),node=ac.createBufferSource();
    node.buffer=buf;node.connect(ac.destination);node.start();
    samples.set((await ac.startRendering()).getChannelData(0));
  }
  task?.update("Preparing speech recognition…");
  if(extra.backend==="local"){
    const controller=new AbortController();
    task?.cancellation(()=>controller.abort(),"Cancel captions");
    task?.update("Transcribing locally with AI Studio…");
    try{
      const response=await fetch("/api/longform/captions",{
        method:"POST",body:samples,signal:controller.signal,
        headers:{"Content-Type":"application/octet-stream","X-Caption-Model":extra.accuracy,"X-Caption-Language":extra.lang}
      });
      const body=await response.json().catch(()=>({}));
      if(!response.ok||!Array.isArray(body.words))throw Error(body.error||"Local captions unavailable. Restart NStudio or choose the Backup engine.");
      return body.words;
    }catch(e){
      if(controller.signal.aborted)throw Error("Caption processing cancelled.");
      throw e;
    }
  }
  return new Promise((ok, bad) => {
    const worker = new Worker("speech.js?v=16");
    const done = () => {
      worker.terminate();
      clearTimeout(timeout);
    };
    const timeout = setTimeout(() => {
      done();
      bad(Error("Caption processing timed out. Try a shorter clip."));
    }, 600000);
    task?.cancellation(() => { done(); bad(Error("Caption processing cancelled.")); }, "Cancel captions");
    worker.onerror = () => {
      done();
      bad(Error("Speech engine could not start in NStudio."));
    };
    worker.onmessage = ({ data }) => {
      if (data.message) {
        showStatus(data.message);
        const match = data.message.match(/(\d+)%$/);
        task?.update(data.message, match ? +match[1] : null, match ? 100 : null);
        return;
      }
      done();
      if (data.error) bad(Error(data.error));
      else ok(data.words);
    };
    worker.postMessage({ samples, extra, duration }, [samples.buffer]);
  });
}
// All positions are on the edited timeline. Secondary loops follow the VIDEO
// clock, including any silent tail, rather than restarting at the audio end.
async function soundtrack(duration) {
  const gains=levels(), rate=48000;
  let ac;
  const context=()=>ac??=new OfflineAudioContext(2,Math.ceil(duration*rate),rate);
  const add=(buf,gainValue,at,offset,len)=>{
    if(!(gainValue>0 && len>0 && at<duration && offset>=0 && offset<buf.duration))return;
    len=Math.min(len,buf.duration-offset,duration-at);
    if(!(len>0))return;
    const node=context().createBufferSource(), gain=ac.createGain();
    node.buffer=buf;gain.gain.value=gainValue;
    node.connect(gain).connect(ac.destination);node.start(at,offset,len);
  };
  for(const n of split?[0,1]:[0]) {
    if(!media[n]?.play)continue;
    const spans=!n&&typeof sourceSegments==='function'?sourceSegments():null;
    const gainFor=a=>typeof segmentGain==='function'?segmentGain(a,gains[0]):gains[0];
    if(spans?!spans.some(([a,b])=>gainFor((a+b)/2)>0):!(gains[n]>0))continue;
    const offset=Number($("offset").value)||0;
    const ranges=n && (window.secondaryAudibleRanges?.(duration,offset)??[[Math.max(0,-offset),duration]]);
    if(n&&!ranges.length)continue;
    $("renderInfo").textContent=`Decoding ${n?'secondary':'main'} audio…`;
    const buf=await readAudio(media[n]);
    if(!buf)continue;
    // An enabled real audio track stays in the output even if this selection is silent.
    context();
    if(spans){
      let pos=0;
      for(const [a,b] of spans){add(buf,gainFor((a+b)/2),pos,a,b-a);pos+=b-a;}
    } else if(n) {
      const period=Number(media[n].duration);
      if(!(period>0 && Number.isFinite(period)))throw Error("Invalid secondary video duration.");
      // Avoid scheduling thousands of nodes for extremely short looping media.
      if(period<.1)throw Error("Secondary video is too short to mix safely. Use at least 0.1 seconds.");
      for(const [from,to] of ranges){
        let at=from,source=(from+offset)%period;
        while(at<to-1e-8){
          const len=Math.min(period-source,to-at);
          if(!(len>0))break;
          add(buf,gains[n],at,source,len);at+=len;source=0;
        }
      }
    } else add(buf,gains[n],0,start(),duration);
  }
  if(typeof extraAudioTracks!=='undefined' && extraAudioTracks.some(a=>a.volume>0&&audioLength(a,duration)>0)){
    $("renderInfo").textContent="Mixing detached audio, music and effects…";
    await addExtraSoundtrack(context(),duration);
  }
  if(!ac)return null;
  const buf=await ac.startRendering();
  let peak=1;
  for(let ch=0;ch<2;ch++){const a=buf.getChannelData(ch);for(let i=0;i<a.length;i++)peak=Math.max(peak,Math.abs(a[i]));}
  if(peak>1)for(let ch=0;ch<2;ch++){const a=buf.getChannelData(ch);for(let i=0;i<a.length;i++)a[i]/=peak;}
  return buf;
}
async function frames(m, n, count, fps, resources) {
  if (!m?.play) return null;
  const M = await MB,
    input = await openInput(m.file);
  resources.push(input);
  const track = await input.getPrimaryVideoTrack();
  if (!track || !(await track.canDecode()))
    throw Error(
      "Video decoder unavailable. Try an H.264 MP4.",
    );
  const first = await track.getFirstTimestamp(),
    last = await track.computeDuration(),
    sink = new M.CanvasSink(track, { poolSize: 3 });
  const offset = n ? +$("offset").value : start();
  // Source times are often rounded (many files store whole milliseconds), so asking for a frame exactly
  // on its edge can return the one before: a doubled frame, then a skipped one. Every continuous piece
  // is moved a few milliseconds off the edge once, which keeps the motion even.
  const rate = (await track.computePacketStats(100)).averagePacketRate, packets = new M.EncodedPacketSink(track);
  const parts = !n && typeof sourceSegments === "function" ? sourceSegments() : [];
  async function nudge(t) {
    if (!(rate > 1)) return 0;
    const packet = await packets.getPacket(t + .001, { metadataOnly: true });
    if (!packet) return 0;
    const step = 1 / (rate * Math.max(1, Math.round(fps / rate))), into = (t - packet.timestamp) / step, part = into - Math.floor(into);
    return (part < .2 ? .2 - part : part > .8 ? 1.2 - part : 0) * step;
  }
  async function* times() {
    let before = null, shift = 0;
    for (let i = 0; i < count; i++) {
      const at = n ? secondaryTime(i/fps,m.duration,offset) : Math.max(0, typeof sourceAt === "function" ? sourceAt(i/fps) : i/fps+offset);
      if (before === null || Math.abs(at - before - 1/fps) > 1e-6) shift = await nudge(at);
      before = at;
      // Never past a cut: the next source frame there was removed from the video.
      const cut = parts.find(([a, b]) => at >= a - 1e-6 && at < b), t = cut ? Math.max(at, Math.min(at + shift, cut[1] - .0005)) : at + shift;
      // Clamp to the real video track when its audio/container extends beyond it.
      yield clamp(t, first, Math.max(first,last-0.000001));
    }
  }
  return sink.canvasesAtTimestamps(times());
}
async function allowAAC(M) {
  if (await M.canEncodeAudio("aac",{numberOfChannels:2,sampleRate:48000,bitrate:160000})) return;
  globalThis.Mediabunny = M;
  if (!globalThis.MediabunnyAacEncoder)
    await new Promise((ok, bad) => {
      const tag = document.createElement("script");
      tag.src = "aac.js";
      tag.onload = ok;
      tag.onerror = bad;
      document.head.append(tag);
    });
  MediabunnyAacEncoder.registerAacEncoder();
  if(!await M.canEncodeAudio("aac",{numberOfChannels:2,sampleRate:48000,bitrate:160000}))throw Error("AAC audio encoding unavailable in NStudio.");
}
// The video encoder and PNG cover intentionally share one UI-free composition.
function paintOutput(c,sources,time) {
  ctx=c; outputTime=time; renderedSources=sources;
  try {
    c.fillStyle="#000"; c.fillRect(0,0,W,H);
    const h=topH(),b=band();
    if(b) blurredPicture(b);
    else picture(0,0,h);
    if(split) picture(1,h,H-h);
    window.composition?.paint(c);
    layers(c); drawCue(c);
  } finally {
    ctx=previewContext;
    outputTime=renderedSources=null;
  }
}
// Never offer a file as a successful export if muxing dropped a stream or
// produced a materially different duration. Checking packets needs no decoder.
async function verifyExport(file,duration,fps,expectsAudio,width,height) {
  const input=await openInput(file);
  try {
    const video=await input.getPrimaryVideoTrack(), audio=await input.getPrimaryAudioTrack();
    if(!video || !(await video.computePacketStats(1)).packetCount)throw Error("Export has no video frames. Try again.");
    const tolerance=Math.max(.12,2/fps);
    if(Math.abs(await video.computeDuration()-duration)>tolerance)throw Error("Export video duration does not match the timeline. Try again.");
    if(await video.getDisplayWidth()!==width || await video.getDisplayHeight()!==height)throw Error("Export dimensions do not match the selected ratio.");
    if(expectsAudio){
      if(!audio || !(await audio.computePacketStats(1)).packetCount)throw Error("Export is missing its audio track. Try again.");
      if(Math.abs(await audio.computeDuration()-duration)>tolerance)throw Error("Export audio duration does not match the timeline. Try again.");
    }
  } finally {input.dispose();}
}
// The H.264 level tells players how fast a file has to be decoded. The default one ignores the frame
// rate (1080p 60 was marked as a 30 fps file), which can make TVs and phones stutter.
function h264Level(width,height,fps,bitrate) {
  const blocks=Math.ceil(width/16)*Math.ceil(height/16), speed=blocks*fps;
  const levels=[[31,3600,108000,14e6],[32,5120,216000,20e6],[40,8192,245760,20e6],[42,8704,522240,50e6],[50,22080,589824,135e6],[51,36864,983040,240e6],[52,36864,2073600,240e6]];
  // High profile may use 1.25 times the level's base bitrate. 5.2 is the highest most players know.
  const found=levels.find(([,size,rate,bits])=>blocks<=size && speed<=rate && bitrate<=bits*1.25);
  return found?.[0]??52;
}
// Encoders write their own level into the file header (graphics cards ignore a requested one), so raise it there.
function markLevel(meta,level) {
  const config=meta?.decoderConfig, d=config?.description;
  if(!d || !/^avc1/.test(config.codec||""))return;
  const bytes=ArrayBuffer.isView(d)?new Uint8Array(d.buffer,d.byteOffset,d.byteLength):new Uint8Array(d);
  // avcC: version 1, profile, flags, level, ..., then the first SPS (type 7) with its own copy of the level.
  if(bytes[0]!==1 || (bytes[8]&31)!==7 || bytes[3]!==bytes[11] || bytes[3]>=level)return;
  bytes[3]=bytes[11]=level;
  config.codec="avc1."+[...bytes.subarray(1,4)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
async function exportVideo(duration) {
  if(busy)return;
  if(!(Number.isFinite(duration)&&duration>0))return showStatus("Choose a valid edited video first.");
  cancelAnimationFrame(requestId);
  media[0]?.pause?.();media[1]?.pause?.();
  if(typeof syncExtraAudio==="function")syncExtraAudio(true);
  if(typeof stopAllAudioPreviews==="function")stopAllAudioPreviews();
  $("play").textContent="Play";
  clearFinished();
  if(bestRate)estimate();
  const {width,height}=exportDimensions(),
    fps = +$("fps").value || sourceRate,
    bitrate = +$("rate").value * 1e6;
  const count = Math.ceil(duration * fps - 1e-8),
    resources = [],
    streams = [];
  if ((duration * (bitrate+160000)) / 8 > 1.5e9)
    return showStatus(
      "Trim or lower bitrate to keep the export below 1.5 GB.",
    );
  let out,
    completed = false;
  busy = true;
  stopJob = false;
  $("rendering").hidden = false;
  $("cancelRender").disabled=false;
  document.querySelector("main").inert = true;
  document.querySelector("header").inert = true;
  $("renderInfo").textContent = "Checking video and audio…";
  $("renderBar").removeAttribute("value");
  $("cancelRender").disabled = false;
  try {
    const M = await MB;
    cueFrames(end()-start());
    if (stopJob) throw Error("Export cancelled.");
    const format={width,height,bitrate,frameRate:fps};
    const hardwareAcceleration = await M.canEncodeVideo("avc",{...format,hardwareAcceleration:"prefer-hardware"})
      ? "prefer-hardware" : "no-preference";
    if (hardwareAcceleration==="no-preference" && !(await M.canEncodeVideo("avc", format)))
      throw Error(
        "H.264 encoding unavailable here. Try Mobile or update Safari or Chrome.",
      );
    // The software encoder (used when the graphics card can't do this size and speed) plans for 60 fps at
    // most, so above that it would make the file bigger than asked, up to twice at 120 fps.
    const askFor=hardwareAcceleration==="prefer-hardware" ? bitrate : Math.round(bitrate*60/Math.max(60,fps));
    const level=h264Level(width,height,fps,bitrate);
    const audio = await soundtrack(duration);
    if(stopJob) throw Error("Export cancelled.");
    if (audio) {$("renderInfo").textContent="Preparing AAC audio encoder…";await allowAAC(M);}
    if(stopJob)throw Error("Export cancelled.");
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const c = canvas.getContext("2d", { alpha: false });
    c.scale(width / W, height / H);
    c.imageSmoothingEnabled=true;c.imageSmoothingQuality="high";
    out = new M.Output({
      format: new M.Mp4OutputFormat({ fastStart: "in-memory" }),
      target: new M.BufferTarget(),
    });
    const video = new M.CanvasSource(canvas, {
      codec: "avc",
      bitrate: askFor,
      keyFrameInterval: 2, hardwareAcceleration,
      onEncodedPacket: (packet, meta) => markLevel(meta, level),
    });
    out.addVideoTrack(video, { frameRate: fps });
    let sound;
    if (audio) {
      sound = new M.AudioBufferSource({ codec: "aac", bitrate: 160000 });
      out.addAudioTrack(sound);
    }
    streams.push(await frames(media[0], 0, count, fps, resources));
    if (split && media[1].play)
      streams.push(await frames(media[1], 1, count, fps, resources));
    await out.start();
    const sources = [null, media[1]],
      audioRate = audio?.sampleRate;
    let sample = 0;
    for (let i = 0; i < count; i++) {
      if (stopJob) throw Error("Export cancelled.");
      for (let n = 0; n < streams.length; n++) {
        const v = await streams[n].next();
        if (v.value) sources[n] = v.value.canvas;
        else throw Error("Frame unavailable at "+(i/fps).toFixed(2)+"s. Check the source or try another MP4.");
      }
      const t = i / fps;
      paintOutput(c,sources,typeof sourceAt === "function" ? sourceAt(t)-start() : t);
      await video.add(t, Math.min(1 / fps, duration - t));
      while (sound && sample < audio.length && (i === count - 1 || sample / audioRate <= t)) {
        const len = Math.min(12000, audio.length - sample);
        if (len > 0) {
          const piece = new AudioBuffer({
            numberOfChannels: 2,
            length: len,
            sampleRate: audioRate,
          });
          for (let ch = 0; ch < 2; ch++)
            piece.copyToChannel(
              audio.getChannelData(ch).subarray(sample, sample + len),
              ch,
            );
          await sound.add(piece);
          sample += len;
        }
      }
      if (i % 5 === 0) {
        $("renderBar").value = (100 * i) / count;
        $("renderInfo").textContent =
          width + " × " + height + " · " + Math.round((100 * i) / count) + "%";
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    if (stopJob) throw Error("Export cancelled.");
    $("renderInfo").textContent="Finalizing and checking MP4…";
    $("renderBar").removeAttribute("value");
    $("cancelRender").disabled=true;
    await out.finalize();
    completed = true;
    const file=new File([out.target.buffer], "NStudio-" + Math.min(width,height) + "p.mp4", {type:"video/mp4"});
    await verifyExport(file,duration,fps,!!audio,width,height);
    finish(file,true);
    showStatus(audio?"MP4 ready · audio and duration verified. Review before posting.":"MP4 ready · no enabled source audio. Review before posting.");
  } catch (e) {
    console.warn(e);
    showStatus(
      e.message?.slice(0, 150) || "Try a shorter clip at 720p / 30 FPS.",
    );
  } finally {
    if (out && !completed)
      try {
        await out.cancel();
      } catch {}
    for (const s of streams)
      try {
        await s.return();
      } catch {}
    for (const item of resources) item.dispose();
    busy = false;
    $("rendering").hidden = true;
    $("cancelRender").disabled=false;
    document.querySelector("main").inert = false;
    document.querySelector("header").inert = false;
    draw();
  }
}
$("cancelRender").onclick = () => (stopJob = true);
