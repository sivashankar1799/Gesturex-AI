/* GestureX AI — gesture command dispatcher + voice + macro */
window.GestureDispatch = (function () {
    let voiceEnabled = true;
    let lastSpoken = '';
    let lastTime = 0;
  
    // macro recording
    let macroRecording = false;
    let macro = [];
    let macroStart = 0;
  
    function setVoice(on) { voiceEnabled = on; }
  
    function speak(text) {
      if (!voiceEnabled || !('speechSynthesis' in window)) return;
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.rate = 1.02; u.pitch = 1.0; u.volume = 0.9;
        window.speechSynthesis.speak(u);
      } catch (e) {}
    }
  
    // Called when a new stable gesture is detected
    function dispatch(gesture, command, confidence, callbacks) {
      const now = Date.now();
      if (gesture === lastSpoken && now - lastTime < 2500) return false;
      lastSpoken = gesture; lastTime = now;
  
      if (macroRecording) {
        macro.push({ gesture, command, t: now - macroStart });
      }
  
      // speak gesture + command
      let phrase = gesture;
      if (command) phrase += '. ' + command;
      speak(phrase);
  
      // command side-effects
      if (callbacks) {
        if (command === 'Screenshot' && callbacks.onScreenshot) callbacks.onScreenshot();
        if (command === 'Activate AI' && callbacks.onActivate) callbacks.onActivate();
        if (command === 'Stop AI' && callbacks.onStop) callbacks.onStop();
      }
      return true;
    }
  
    function startMacro() { macroRecording = true; macro = []; macroStart = Date.now(); }
    function stopMacro() { macroRecording = false; return macro.slice(); }
    function playMacro(onStep) {
      if (!macro.length) { speak('No macro recorded.'); return; }
      speak('Replaying macro sequence.');
      macro.forEach(step => {
        setTimeout(() => {
          if (onStep) onStep(step);
          speak(step.gesture);
        }, step.t + 300);
      });
    }
    function isMacroRecording() { return macroRecording; }
  
    return { setVoice, speak, dispatch, startMacro, stopMacro, playMacro, isMacroRecording };
  })();