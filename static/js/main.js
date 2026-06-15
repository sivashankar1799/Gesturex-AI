/* GestureX AI — main application controller */
(function () {
    // ---------- Elements ----------
    const video = document.getElementById('webcam');
    const processed = document.getElementById('processed');
    const pctx = processed.getContext('2d');
    const skelCanvas = document.getElementById('skeleton3d');
    const airCanvas = document.getElementById('airdraw');
  
    const connDot = document.getElementById('conn-dot');
    const connText = document.getElementById('conn-text');
    const clockEl = document.getElementById('clock');
    const handCount = document.getElementById('hand-count');
  
    const gestureName = document.getElementById('gesture-name');
    const confFill = document.getElementById('conf-fill');
    const confVal = document.getElementById('conf-val');
    const ciValue = document.getElementById('ci-value');
    const radarCenter = document.getElementById('radar-center');
  
    const historyList = document.getElementById('history-list');
    const histCount = document.getElementById('hist-count');
  
    const fpsVal = document.getElementById('fps-val');
    const latVal = document.getElementById('lat-val');
  
    const chatLog = document.getElementById('chat-log');
    const chatInput = document.getElementById('chat-input');
  
    const awOutput = document.getElementById('airwrite-output');
    const awIndicator = document.getElementById('airwrite-indicator');
    const sampleStatus = document.getElementById('sample-status');
  
    // ---------- State ----------
    let socket = io();
    let streaming = false;
    let busy = false;
    let lastFrameTime = 0;
    let frames = 0, fpsTimer = Date.now();
    let currentHands = [];
    let recordingSamples = false;
    let collectedSamples = [];
    let aiActive = false;
    let gaugeChart = null;
  
    // ---------- Init modules ----------
    Skeleton.init(skelCanvas);
    AirWrite.init(airCanvas);
    initGauge();
    tickClock();
    loadHistory();
  
    // ---------- Socket ----------
    socket.on('connect', () => {
      connDot.classList.add('online');
      connText.textContent = 'ONLINE';
    });
    socket.on('disconnect', () => {
      connDot.classList.remove('online');
      connText.textContent = 'OFFLINE';
    });
    socket.on('status', d => { if (d.model) console.log('Model:', d.model); });
  
    socket.on('result', payload => {
      busy = false;
      const r = payload.result;
      if (payload.image) {
        const img = new Image();
        img.onload = () => {
          processed.width = processed.clientWidth;
          processed.height = processed.clientHeight;
          pctx.drawImage(img, 0, 0, processed.width, processed.height);
        };
        img.src = payload.image;
      }
      handleResult(r);
      latVal.textContent = Math.round(performance.now() - lastFrameTime);
    });
  
    // ---------- Camera ----------
    document.getElementById('btn-start').addEventListener('click', startCamera);
  
    async function startCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
        video.srcObject = stream;
        await video.play();
        streaming = true;
        Skeleton.resize(); AirWrite.init(airCanvas);
        document.getElementById('btn-start').textContent = '■ CAMERA ON';
        GestureDispatch.speak('Camera online. Neural interface active.');
        requestAnimationFrame(loop);
      } catch (e) {
        alert('Camera access denied or unavailable: ' + e.message);
      }
    }
  
    const grabCanvas = document.createElement('canvas');
    const gctx = grabCanvas.getContext('2d');
  
    function loop() {
      if (!streaming) return;
      const now = performance.now();
      // send ~12 fps to backend
      if (!busy && now - lastFrameTime > 80 && video.videoWidth) {
        busy = true;
        lastFrameTime = now;
        grabCanvas.width = 480;
        grabCanvas.height = 360;
        gctx.drawImage(video, 0, 0, grabCanvas.width, grabCanvas.height);
        const data = grabCanvas.toDataURL('image/jpeg', 0.6);
        socket.emit('frame', { image: data });
  
        // fps
        frames++;
        if (Date.now() - fpsTimer >= 1000) {
          fpsVal.textContent = frames;
          frames = 0; fpsTimer = Date.now();
        }
      }
      requestAnimationFrame(loop);
    }
  
    // ---------- Result handling ----------
    let lastDispatched = '';
    function handleResult(r) {
      currentHands = r.hands || [];
      handCount.textContent = currentHands.length + (currentHands.length === 1 ? ' HAND' : ' HANDS');
  
      // 3D skeleton
      Skeleton.update(currentHands);
  
      // air write tracking (index fingertip when pointing)
      handleAirWrite(currentHands);
  
      if (!currentHands.length) {
        setGesture('NO SIGNAL', 0, 'STANDBY', '—');
        return;
      }
  
      const primary = r.primary || currentHands[0];
      let g = primary.gesture;
      let conf = primary.confidence;
      let cmd = primary.command;
  
      // swipe overrides
      for (const h of currentHands) {
        if (h.swipe === 'Swipe Left') { g = 'Swipe Left'; cmd = 'Previous Action'; conf = 0.85; }
        else if (h.swipe === 'Swipe Right') { g = 'Swipe Right'; cmd = 'Next Action'; conf = 0.85; }
        else if (h.swipe === 'Swipe Down') { AirWrite.clear(); awOutput.textContent = ''; }
      }
  
      setGesture(g.toUpperCase(), conf, cmd || '—', symbolFor(g));
  
      // record samples for training
      if (recordingSamples && primary.landmarks) {
        collectedSamples.push({ label: document.getElementById('gesture-label').value.trim(), landmarks: primary.landmarks });
        sampleStatus.textContent = 'SAMPLES: ' + collectedSamples.length;
        if (collectedSamples.length >= 30) toggleRecord();
      }
  
      // dispatch (voice + commands) on change for known gestures
      if (g !== 'Unknown' && g !== lastDispatched) {
        lastDispatched = g;
        gestureName.classList.remove('pulse'); void gestureName.offsetWidth; gestureName.classList.add('pulse');
        const fired = GestureDispatch.dispatch(g, cmd, conf, {
          onScreenshot: takeScreenshot,
          onActivate: () => { aiActive = true; addChat('ai', 'AI core activated. Systems nominal.'); },
          onStop: () => { aiActive = false; addChat('ai', 'AI core suspended.'); },
        });
        if (fired) {
          logGesture(g, cmd, conf);
          if (g === 'Peace Sign') {/* screenshot handled in dispatch */}
          if (g === 'OK Sign') triggerChat('', g);
        }
      }
      if (g === 'Unknown') lastDispatched = '';
  
      updateGauge(conf);
    }
  
    function symbolFor(g) {
      const map = {
        'Open Palm': '✋', 'Fist': '✊', 'Thumbs Up': '👍', 'Peace Sign': '✌',
        'Pointing Finger': '☝', 'OK Sign': '👌', 'Rock Sign': '🤘',
        'Swipe Left': '⟸', 'Swipe Right': '⟹', 'Unknown': '?'
      };
      return map[g] || '◉';
    }
  
    function setGesture(name, conf, cmd, sym) {
      gestureName.textContent = name;
      confFill.style.width = Math.round(conf * 100) + '%';
      confVal.textContent = Math.round(conf * 100) + '%';
      ciValue.textContent = cmd;
      radarCenter.textContent = sym;
    }
  
    // ---------- Air write ----------
    let fistHeldStart = 0;
    function handleAirWrite(hands) {
      if (!AirWrite.isActive()) return;
      let pointing = null;
      let fist = false;
      for (const h of hands) {
        if (h.gesture === 'Pointing Finger') pointing = h;
        if (h.gesture === 'Fist') fist = true;
      }
      if (pointing && pointing.landmarks) {
        const tip = pointing.landmarks[8];
        AirWrite.addPoint(tip[0], tip[1]);
      }
      // fist held ~1s triggers recognition
      if (fist) {
        if (!fistHeldStart) fistHeldStart = Date.now();
        else if (Date.now() - fistHeldStart > 1000) {
          fistHeldStart = 0;
          recognizeStrokes();
        }
      } else {
        fistHeldStart = 0;
      }
    }
  
    document.getElementById('btn-airdraw').addEventListener('click', () => {
      const on = !AirWrite.isActive();
      AirWrite.setActive(on);
      awIndicator.textContent = 'AIR-DRAW: ' + (on ? 'ON' : 'OFF');
      awIndicator.classList.toggle('on', on);
      GestureDispatch.speak(on ? 'Air draw mode engaged.' : 'Air draw mode disabled.');
    });
    document.getElementById('btn-clear-draw').addEventListener('click', () => {
      AirWrite.clear(); awOutput.textContent = '';
    });
    document.getElementById('btn-recognize').addEventListener('click', recognizeStrokes);
  
    function recognizeStrokes() {
      if (!AirWrite.hasContent()) { awOutput.textContent = '—'; return; }
      fetch('/api/airwrite', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ points: AirWrite.getNormPoints(), width: 480, height: 360 }),
      }).then(r => r.json()).then(d => {
        typewriter(awOutput, d.text || '?');
        GestureDispatch.speak('Recognized character ' + (d.text || 'unknown'));
        AirWrite.clear();
      }).catch(() => { awOutput.textContent = 'ERR'; });
    }
  
    function typewriter(el, text) {
      el.textContent = '';
      let i = 0;
      const t = setInterval(() => {
        el.textContent += text[i] || '';
        if (++i >= text.length) clearInterval(t);
      }, 90);
    }
  
    // ---------- Screenshot ----------
    document.getElementById('btn-screenshot').addEventListener('click', takeScreenshot);
    function takeScreenshot() {
      const out = document.createElement('canvas');
      out.width = processed.width || 640;
      out.height = processed.height || 480;
      const octx = out.getContext('2d');
      octx.fillStyle = '#05080c';
      octx.fillRect(0, 0, out.width, out.height);
      try { octx.drawImage(processed, 0, 0, out.width, out.height); } catch (e) {}
      try { octx.drawImage(airCanvas, 0, 0, out.width, out.height); } catch (e) {}
      out.toBlob(blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'gesturex_capture_' + Date.now() + '.png';
        a.click();
        URL.revokeObjectURL(url);
      });
    }
  
    // ---------- History ----------
    function logGesture(g, cmd, conf) {
      socket.emit('log_gesture', { gesture: g, command: cmd, confidence: conf });
      const li = document.createElement('li');
      const now = new Date().toLocaleTimeString();
      li.innerHTML = `<span class="hg">${g}</span><span>${cmd || ''}</span><span class="ht">${now}</span>`;
      historyList.prepend(li);
      while (historyList.children.length > 20) historyList.removeChild(historyList.lastChild);
      histCount.textContent = historyList.children.length;
    }
    function loadHistory() {
      fetch('/api/history').then(r => r.json()).then(list => {
        list.reverse().forEach(e => {
          const li = document.createElement('li');
          li.innerHTML = `<span class="hg">${e.gesture}</span><span>${e.command || ''}</span><span class="ht">${e.time}</span>`;
          historyList.appendChild(li);
        });
        histCount.textContent = historyList.children.length;
      }).catch(() => {});
    }
  
    // ---------- Export PDF ----------
    document.getElementById('btn-export').addEventListener('click', () => {
      window.open('/api/export/pdf', '_blank');
    });
  
    // ---------- Voice toggle ----------
    const voiceBtn = document.getElementById('btn-voice');
    let voiceOn = true;
    voiceBtn.addEventListener('click', () => {
      voiceOn = !voiceOn;
      GestureDispatch.setVoice(voiceOn);
      voiceBtn.classList.toggle('active', voiceOn);
      voiceBtn.textContent = voiceOn ? '🔊 VOICE' : '🔇 MUTED';
    });
  
    // ---------- Chat ----------
    document.getElementById('chat-send').addEventListener('click', () => triggerChat(chatInput.value));
    chatInput.addEventListener('keydown', e => { if (e.key === 'Enter') triggerChat(chatInput.value); });
  
    function triggerChat(message, gesture) {
      if (message && message.trim()) addChat('user', message);
      chatInput.value = '';
      fetch('/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: message || '', gesture: gesture || '' }),
      }).then(r => r.json()).then(d => {
        addChat('ai', d.reply);
        GestureDispatch.speak(d.reply);
      }).catch(() => addChat('ai', 'Connection error.'));
    }
    function addChat(who, text) {
      const div = document.createElement('div');
      div.className = 'chat-msg ' + who;
      div.textContent = text;
      chatLog.appendChild(div);
      chatLog.scrollTop = chatLog.scrollHeight;
    }
    addChat('ai', 'GestureX AI online. Show a gesture or type a command.');
  
    // ---------- Training ----------
    document.getElementById('btn-record').addEventListener('click', toggleRecord);
    function toggleRecord() {
      const label = document.getElementById('gesture-label').value.trim();
      if (!recordingSamples) {
        if (!label) { alert('Enter a gesture name first.'); return; }
        recordingSamples = true;
        collectedSamples = [];
        sampleStatus.textContent = 'RECORDING… 0';
        document.getElementById('btn-record').classList.add('rec');
        document.getElementById('btn-record').textContent = '■ STOP REC';
        GestureDispatch.speak('Recording samples for ' + label);
      } else {
        recordingSamples = false;
        document.getElementById('btn-record').classList.remove('rec');
        document.getElementById('btn-record').textContent = '● RECORD SAMPLES';
        sampleStatus.textContent = 'CAPTURED: ' + collectedSamples.length;
        // register gesture definition
        const cmd = document.getElementById('gesture-command').value.trim();
        fetch('/api/gestures', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: label, command: cmd }),
        });
      }
    }
  
    document.getElementById('btn-retrain').addEventListener('click', () => {
      if (!collectedSamples.length) { alert('Record some samples first.'); return; }
      sampleStatus.textContent = 'TRAINING…';
      fetch('/api/train', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ samples: collectedSamples }),
      }).then(r => r.json()).then(d => {
        if (d.ok) {
          sampleStatus.textContent = 'TRAINED ✓ ' + d.samples + ' samples';
          GestureDispatch.speak('Model retrained successfully.');
        } else {
          sampleStatus.textContent = 'ERR: ' + (d.error || 'failed');
        }
      }).catch(() => sampleStatus.textContent = 'TRAIN ERROR');
    });
  
    // ---------- Macro ----------
    document.getElementById('btn-macro-rec').addEventListener('click', function () {
      if (!GestureDispatch.isMacroRecording()) {
        GestureDispatch.startMacro();
        this.classList.add('rec'); this.textContent = '■ STOP MACRO';
        GestureDispatch.speak('Macro recording started.');
      } else {
        const m = GestureDispatch.stopMacro();
        this.classList.remove('rec'); this.textContent = '⦿ REC MACRO';
        GestureDispatch.speak('Macro recorded with ' + m.length + ' steps.');
      }
    });
    document.getElementById('btn-macro-play').addEventListener('click', () => {
      GestureDispatch.playMacro(step => {
        setGesture(step.gesture.toUpperCase(), 0.9, step.command || '—', symbolFor(step.gesture));
        logGesture(step.gesture, step.command, 0.9);
      });
    });
  
    // ---------- Gauge (Chart.js radial) ----------
    function initGauge() {
      const ctx = document.getElementById('accuracy-gauge').getContext('2d');
      gaugeChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
          labels: ['Accuracy', 'Remaining'],
          datasets: [{
            data: [0, 100],
            backgroundColor: ['#00f5ff', 'rgba(0,128,255,0.12)'],
            borderColor: ['#00f5ff', 'transparent'],
            borderWidth: 1, circumference: 270, rotation: 225, cutout: '72%',
          }],
        },
        options: {
          responsive: true, maintainAspectRatio: true,
          plugins: { legend: { display: false }, tooltip: { enabled: false } },
          animation: { duration: 300 },
        },
      });
    }
    function updateGauge(conf) {
      if (!gaugeChart) return;
      const pct = Math.round(conf * 100);
      gaugeChart.data.datasets[0].data = [pct, 100 - pct];
      gaugeChart.update('none');
    }
  
    // ---------- Clock ----------
    function tickClock() {
      setInterval(() => {
        clockEl.textContent = new Date().toLocaleTimeString('en-GB');
      }, 1000);
    }
  })();