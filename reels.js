/* Palandus — captura e compressão de vídeo para Reels (tudo no telemóvel, sem bibliotecas).
   Objetivo: clipes verticais de até 20 s com menos de ~4 MB (o proxy aceita 4,4 MB). */
(function () {
  var MAXS = 20, MAXB = 4.3 * 1024 * 1024;
  function pickMime() {
    var L = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1,mp4a', 'video/mp4'];
    if (!window.MediaRecorder) return '';
    for (var i = 0; i < L.length; i++) { try { if (MediaRecorder.isTypeSupported(L[i])) return L[i]; } catch (e) { /* ok */ } }
    return '';
  }
  function supported() { return !!(window.MediaRecorder && pickMime() && HTMLCanvasElement.prototype.captureStream); }
  function canRecord() { return !!(window.MediaRecorder && pickMime() && navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }
  function mk(chunks, mime) { var t = (mime || 'video/webm').split(';')[0]; return new Blob(chunks, { type: t }); }
  function tooBig(b) { return b.size > MAXB; }

  /* gravação direta da câmara: devolve { stream, stop():Promise<{blob,dur}> , cancel() } */
  function camera(facing) {
    return navigator.mediaDevices.getUserMedia({ video: { facingMode: facing || 'user', width: { ideal: 480 }, height: { ideal: 854 }, frameRate: { ideal: 24, max: 30 } }, audio: { echoCancellation: true, noiseSuppression: true } });
  }
  function record(stream, onTick) {
    var mime = pickMime(), ch = [], t0 = Date.now(), rec, done, timer, res;
    rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 650000, audioBitsPerSecond: 56000 } : { videoBitsPerSecond: 650000 });
    done = new Promise(function (ok) { res = ok; });
    rec.ondataavailable = function (e) { if (e.data && e.data.size) ch.push(e.data); };
    rec.onstop = function () { clearInterval(timer); res({ blob: mk(ch, rec.mimeType || mime), dur: Math.min(MAXS, Math.round((Date.now() - t0) / 1000)) }); };
    rec.start(500);
    timer = setInterval(function () { var s = (Date.now() - t0) / 1000; if (onTick) onTick(s, MAXS); if (s >= MAXS && rec.state !== 'inactive') rec.stop(); }, 200);
    return { stop: function () { if (rec.state !== 'inactive') rec.stop(); return done; }, cancel: function () { clearInterval(timer); ch = []; rec.onstop = null; try { if (rec.state !== 'inactive') rec.stop(); } catch (e) { /* ok */ } } };
  }
  function stopStream(s) { try { s.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ok */ } }

  /* ficheiro do telemóvel -> clipe leve (reproduz em tempo real e regrava a 480 px) */
  function transcode(file, onProg, vbps) {
    vbps = vbps || 650000;
    return new Promise(function (ok, no) {
      if (!supported()) return no(new Error('Este navegador não consegue preparar vídeos. Usa a gravação pela câmara.'));
      var url = URL.createObjectURL(file), v = document.createElement('video'), cleaned = false;
      v.muted = false; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto'; v.src = url;
      var ac = null, cv = document.createElement('canvas'), cx = cv.getContext('2d'), rec, ch = [], raf = 0, t0 = 0, dur = 0, mime = pickMime();
      function clean() { if (cleaned) return; cleaned = true; cancelAnimationFrame(raf); try { v.pause(); } catch (e) { /* ok */ } URL.revokeObjectURL(url); try { if (ac) ac.close(); } catch (e) { /* ok */ } }
      function fail(m) { clean(); no(new Error(m)); }
      v.onerror = function () { fail('Não consegui abrir esse vídeo.'); };
      v.onloadedmetadata = function () {
        if (!v.videoWidth) return fail('Vídeo inválido.');
        dur = Math.min(MAXS, isFinite(v.duration) && v.duration > 0 ? v.duration : MAXS);
        var s = Math.min(1, 480 / Math.min(v.videoWidth, v.videoHeight), 854 / Math.max(v.videoWidth, v.videoHeight));
        cv.width = Math.max(2, Math.round(v.videoWidth * s / 2) * 2); cv.height = Math.max(2, Math.round(v.videoHeight * s / 2) * 2);
        var out = cv.captureStream(24), hasAudio = false;
        try { var AC = window.AudioContext || window.webkitAudioContext; ac = new AC(); var src = ac.createMediaElementSource(v), dst = ac.createMediaStreamDestination(); src.connect(dst); dst.stream.getAudioTracks().forEach(function (t) { out.addTrack(t); hasAudio = true; }); if (ac.state === 'suspended') ac.resume(); } catch (e) { /* sem áudio */ }
        try { rec = new MediaRecorder(out, mime ? { mimeType: mime, videoBitsPerSecond: vbps, audioBitsPerSecond: 56000 } : { videoBitsPerSecond: vbps }); } catch (e) { return fail('Não consegui preparar o vídeo.'); }
        rec.ondataavailable = function (e) { if (e.data && e.data.size) ch.push(e.data); };
        rec.onstop = function () { var b = mk(ch, rec.mimeType || mime); clean(); ok({ blob: b, dur: Math.max(1, Math.round(dur)), audio: hasAudio, cut: isFinite(v.duration) && v.duration > MAXS + 0.5, full: isFinite(v.duration) ? v.duration : 0 }); };
        v.currentTime = 0;
        var go = function () { rec.start(500); t0 = performance.now(); loop(); };
        var p = v.play(); if (p && p.then) p.then(go, function () { v.muted = true; v.play().then(go, function () { fail('O navegador bloqueou a leitura do vídeo. Toca outra vez.'); }); }); else go();
      };
      function loop() {
        cx.drawImage(v, 0, 0, cv.width, cv.height);
        var el = (performance.now() - t0) / 1000; if (el > 3 && v.currentTime < 0.05) { if (rec.state !== 'inactive') rec.stop(); return; } if (onProg) onProg(Math.min(1, el / dur));
        if (v.ended || el >= dur || v.currentTime >= dur) { if (rec.state !== 'inactive') rec.stop(); return; }
        raf = requestAnimationFrame(loop);
      }
    });
  }
  window.ReelMedia = { supported: supported, canRecord: canRecord, camera: camera, record: record, stopStream: stopStream, transcode: transcode, tooBig: tooBig, MAXS: MAXS };
})();
