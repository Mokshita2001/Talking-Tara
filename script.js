(function() {
  'use strict';

  const els = {
    start: document.getElementById('startBtn'),
    stop: document.getElementById('stopBtn'),
    echo: document.getElementById('echoMode'),
    micStatus: document.getElementById('micStatus'),
    taraStatus: document.getElementById('taraStatus'),
    youSaid: document.getElementById('youSaid'),
    taraSaid: document.getElementById('taraSaid'),
    mouth: document.querySelector('.mouth-wave'),
    voiceSelect: document.getElementById('voiceSelect'),
    langSelect: document.getElementById('langSelect'),
    avatar: document.querySelector('.avatar'),
    gardenUrl: document.getElementById('gardenUrl'),
    applyGardenBtn: document.getElementById('applyGardenBtn'),
    dogUrl: document.getElementById('dogUrl'),
    loadDogBtn: document.getElementById('loadDogBtn'),
    dogVideo: document.getElementById('dogVideo'),
    dogImage: document.getElementById('dogImage')
  };

  const hasRecognition = 'SpeechRecognition' in window || 'webkitSpeechRecognition' in window;
  const hasSynthesis = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

  let Recognition = null;
  let recognition = null;
  let listening = false;
  let speaking = false;
  let userRequestedStop = false;
  // simplified: no Lottie

  function setMicStatus(text, cls) {
    els.micStatus.textContent = 'Mic: ' + text;
    els.micStatus.className = 'badge ' + (cls || '');
  }
  function setTaraStatus(text, cls) {
    els.taraStatus.textContent = 'Tara: ' + text;
    els.taraStatus.className = 'badge ' + (cls || '');
  }
  function setSpeaking(on) {
    speaking = on;
    els.mouth.classList.toggle('speaking', !!on);
    setTaraStatus(on ? 'speaking' : 'quiet', on ? 'busy' : '');
    if (els.avatar) {
      els.avatar.classList.toggle('speaking', !!on);
    }
    // Control dog video playback if present
    if (els.dogVideo && !els.dogVideo.hidden) {
      try {
        if (on) els.dogVideo.play(); else els.dogVideo.pause();
      } catch {}
    }
  }

  function populateVoices() {
    if (!hasSynthesis) return;
    const voices = window.speechSynthesis.getVoices();
    const prev = els.voiceSelect.value;
    els.voiceSelect.innerHTML = '';

    const lang = (els.langSelect && els.langSelect.value) ? els.langSelect.value : 'en-US';
    const base = lang.split('-')[0].toLowerCase();
    const langVoices = voices.filter(v => v.lang.toLowerCase() === lang.toLowerCase() || v.lang.toLowerCase().startsWith(base + '-'));
    const list = langVoices.length ? langVoices : voices; // fallback to all voices if none match

    list.forEach(v => {
      const opt = document.createElement('option');
      opt.value = v.name;
      opt.textContent = `${v.name} (${v.lang})`;
      els.voiceSelect.appendChild(opt);
    });

    // Ranking: baby/child > female > en-US > Google
    const childLike = /(child|kid|boy|girl|young|cute|baby|teen)/i;
    const femaleLike = /(female|woman|girl|aria|zira|sara|emma|lisa)/i;
    function score(v) {
      let s = 0;
      const id = (v.name + ' ' + v.lang).toLowerCase();
      if (childLike.test(id)) s += 1000;
      if (femaleLike.test(id)) s += 500;
      if (new RegExp('^' + base + '(-|$)', 'i').test(v.lang)) s += 200;
      if (/google/i.test(v.name)) s += 50;
      return s;
    }

    const best = list.slice().sort((a,b) => score(b) - score(a))[0] || voices[0];
    const toSelect = (prev && Array.from(els.voiceSelect.options).some(o => o.value === prev)) ? prev : (best?.name || '');
    if (toSelect) els.voiceSelect.value = toSelect;
  }

  function speak(text) {
    if (!hasSynthesis) return;
    if (!text || !text.trim()) return;

    // Cancel anything queued
    window.speechSynthesis.cancel();

    const u = new SpeechSynthesisUtterance(text);
    if (els.langSelect && els.langSelect.value) {
      u.lang = els.langSelect.value;
    }
    const selected = els.voiceSelect.value;
    const voice = window.speechSynthesis.getVoices().find(v => v.name === selected);
    if (voice) u.voice = voice;
    // Apply a consistent cute baby-like tone
    const wobble = () => (Math.random() * 0.06) - 0.03; // -0.03..+0.03
    u.rate = Math.min(1.4, Math.max(0.7, 1.12 + wobble()));
    u.pitch = Math.min(2.0, Math.max(0.0, 1.7 + wobble()));
    u.volume = 1;

    u.onstart = () => setSpeaking(true);
    u.onend = () => {
      setSpeaking(false);
      els.taraSaid.textContent = text;
      // after speaking, optionally restart listening if echo mode is on
      if (listening && els.echo.checked && recognition && !userRequestedStop) {
        try { recognition.start(); setMicStatus('listening…', 'good'); } catch {}
      } else if (!listening) {
        setMicStatus('idle');
      }
    };
    u.onerror = () => setSpeaking(false);

    window.speechSynthesis.speak(u);
  }

  function initRecognition() {
    if (!hasRecognition) return null;
    Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new Recognition();
    rec.lang = (els.langSelect && els.langSelect.value) ? els.langSelect.value : 'en-US';
    rec.continuous = false; // we'll manually restart in echo mode after speaking
    rec.interimResults = false;

    rec.onstart = () => setMicStatus('listening…', 'good');
    rec.onend = () => {
      // onend fires after stop() or after a result; we'll only auto-restart from speak() onend
      if (!speaking && listening && els.echo.checked && !userRequestedStop) {
        // user likely was silent; try to restart after a short delay
        setTimeout(() => {
          if (listening && !speaking && !userRequestedStop) {
            try { rec.start(); setMicStatus('listening…', 'good'); } catch {}
          }
        }, 250);
      } else if (!listening) {
        setMicStatus('idle');
      }
    };

    rec.onresult = (e) => {
      const idx = e.resultIndex;
      const result = e.results[idx];
      const text = result && result[0] ? result[0].transcript : '';
      const finalText = (result && result.isFinal) ? text : text;
      if (!finalText) return;

      els.youSaid.textContent = finalText;

      // Stop recognition to avoid picking up Tara's voice
      try { rec.stop(); } catch {}

      speak(finalText);
    };

    rec.onerror = (e) => {
      console.warn('Recognition error:', e);
      setMicStatus('error', 'error');
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        alert('Microphone permission was denied. Please allow mic access and try again.');
      }
    };

    return rec;
  }

  function startListening() {
    if (!hasRecognition) return;
    if (!recognition) recognition = initRecognition();
    if (!recognition) return;

    userRequestedStop = false;
    listening = true;
    els.start.disabled = true;
    els.stop.disabled = false;

    try { recognition.start(); setMicStatus('listening…', 'good'); }
    catch (e) { console.warn(e); }
  }

  function stopListening() {
    userRequestedStop = true;
    listening = false;
    els.start.disabled = false;
    els.stop.disabled = true;

    try { recognition && recognition.stop(); } catch {}
    try { window.speechSynthesis.cancel(); } catch {}
    setSpeaking(false);
    setMicStatus('idle');
  }

  function checkSupport() {
    if (!hasRecognition || !hasSynthesis) {
      const missing = [!hasRecognition && 'Speech Recognition', !hasSynthesis && 'Speech Synthesis']
        .filter(Boolean)
        .join(' and ');
      setMicStatus('unsupported', 'error');
      setTaraStatus('unsupported', 'error');
      alert('Your browser is missing: ' + missing + '\nPlease use Chrome or Edge on desktop for best results.');
    }
  }

  // Wire up UI
  els.start.addEventListener('click', startListening);
  els.stop.addEventListener('click', stopListening);
  els.echo.addEventListener('change', () => {
    // when disabling echo mid-session, ensure we stop autorestarts
    if (!els.echo.checked && recognition) {
      userRequestedStop = true;
    }
  });

  // Voices
  if (hasSynthesis) {
    populateVoices();
    // Some browsers load voices asynchronously
    window.speechSynthesis.onvoiceschanged = populateVoices;
  }

  // Language changes
  if (els.langSelect) {
    els.langSelect.addEventListener('change', () => {
      // Stop current operations
      try { recognition && recognition.stop(); } catch {}
      try { window.speechSynthesis.cancel(); } catch {}
      listening = false; speaking = false; userRequestedStop = false;
      els.start.disabled = false; els.stop.disabled = true;
      setMicStatus('idle'); setTaraStatus('quiet');

      // Re-init recognition with new language
      recognition = null;
      populateVoices();
    });
  }

  // Initial support check
  checkSupport();

  // Garden background application
  if (els.applyGardenBtn && els.gardenUrl) {
    els.applyGardenBtn.addEventListener('click', () => {
      const url = (els.gardenUrl.value || '').trim();
      if (!url) return;
      document.body.style.setProperty('--garden-url', `url("${url}")`);
    });
  }

  // Dog media loader
  function showSVGAndHideMedia() {
    const svg = document.querySelector('svg.tara');
    if (svg) svg.hidden = false;
    if (els.dogVideo) { els.dogVideo.hidden = true; els.dogVideo.removeAttribute('src'); els.dogVideo.load?.(); }
    if (els.dogImage) { els.dogImage.hidden = true; els.dogImage.removeAttribute('src'); }
  }
  function hideSVG() {
    const svg = document.querySelector('svg.tara');
    if (svg) svg.hidden = true;
  }
  function loadDog(url) {
    if (!url) { showSVGAndHideMedia(); return; }
    const lower = url.toLowerCase();
    const isVideo = /(\.mp4|\.webm)$/i.test(lower);
    const isGif = /\.gif$/i.test(lower);
    if (isVideo) {
      if (els.dogImage) els.dogImage.hidden = true;
      if (els.dogVideo) {
        els.dogVideo.src = url;
        els.dogVideo.hidden = false;
        hideSVG();
        // Autoplay muted is allowed
        els.dogVideo.play?.();
      }
    } else {
      if (els.dogVideo) { els.dogVideo.hidden = true; els.dogVideo.pause?.(); }
      if (els.dogImage) {
        els.dogImage.src = url;
        els.dogImage.hidden = false;
        hideSVG();
      }
    }
  }
  if (els.loadDogBtn && els.dogUrl) {
    els.loadDogBtn.addEventListener('click', () => {
      const url = (els.dogUrl.value || '').trim();
      loadDog(url);
    });
  }

})();
