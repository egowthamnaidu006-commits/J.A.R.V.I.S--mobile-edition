// ===== 1. API KEY & SMART MODELS =====
let API_KEY = localStorage.getItem('jarvis_key');
if (!API_KEY) {
  API_KEY = prompt('Enter your Gemini API Key:');
  if (API_KEY) localStorage.setItem('jarvis_key', API_KEY);
}
const MODELS = ["gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-flash-latest"];

// ===== 2. MEMORY SYSTEM =====
let MEMORY = [];
try {
  const storedMemory = JSON.parse(localStorage.getItem('jarvis_memory') || '[]');
  if (Array.isArray(storedMemory)) {
    MEMORY = storedMemory.filter(
      m => m && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string'
    );
  }
} catch (e) {
  MEMORY = [];
}

function saveMemory() {
  localStorage.setItem('jarvis_memory', JSON.stringify(MEMORY));
}

const chat = document.getElementById('chat');
const input = document.getElementById('msg');
const micBtn = document.getElementById('mic-btn');
const clearBtn = document.getElementById('clear-btn');
const camBtn = document.getElementById('cam-btn');
const imgInput = document.getElementById('img-input');

MEMORY.forEach(m => {
  add((m.role === 'user' ? 'YOU: ' : 'J.A.R.V.I.S: ') + m.text, m.role === 'user' ? 'user' : 'ai');
});

// ===== 2.5. ORB VISUAL STATE =====
let orbInstance = null;
if (typeof Orbs === 'function') {
  try {
    orbInstance = new Orbs('#orb');
  } catch (e) {
    orbInstance = null;
  }
}

function setJarvisVisualState(state) {
  const coreText = document.getElementById('core-text');
  if (coreText) coreText.innerText = state;
  if (!orbInstance || typeof orbInstance.setColor !== 'function') return;
  switch (state) {
    case 'IDLE':
      orbInstance.setColor('#00ffff');
      break;
    case 'LISTENING':
      orbInstance.setColor('#00ff00');
      break;
    case 'THINKING':
      orbInstance.setColor('#ffa500');
      break;
  }
}

// ===== 3. TOOLS & HELPERS =====
async function fetchToolJson(url, options = {}, timeoutMs = 10000) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const response = await fetch(url, { ...options, ...(controller ? { signal: controller.signal } : {}) });
    return await response.json();
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

async function handleTools(text) {
  const t = text.toLowerCase();

  if (/\btime\b/.test(t)) {
    return 'The time is ' + new Date().toLocaleTimeString() + ', Boss.';
  }

  if (t.includes('weather')) {
    return await new Promise(res => {
      if (!navigator.geolocation) {
        res('Geolocation is not supported on this device, Boss.');
        return;
      }
      navigator.geolocation.getCurrentPosition(
        async p => {
          try {
            const url = `https://api.open-meteo.com/v1/forecast?latitude=${p.coords.latitude}&longitude=${p.coords.longitude}&current_weather=true`;
            const d = await fetchToolJson(url);
            res(`It is ${d.current_weather.temperature} degrees Celsius now, Boss.`);
          } catch (e) {
            res('Weather service error, Boss.');
          }
        },
        () => res('I need location permission for weather, Boss.')
      );
    });
  }

  const m = t.match(/(\d+)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)/i);
  if (t.includes('timer') && m) {
    const amount = parseInt(m[1], 10);
    const unit = m[2].toLowerCase();
    const factor = /^(hours?|hrs?|h)/.test(unit)
      ? 3600000
      : /^(seconds?|secs?|s)/.test(unit)
      ? 1000
      : 60000;
    const duration = amount * factor;
    setTimeout(() => {
      speak(`Timer done! ${amount} ${unit} completed.`);
    }, duration);
    return `Timer set for ${amount} ${unit}.`;
  }

  if (t.includes('translate')) {
    const q = text.replace(/translate\s*(this)?/i, '').trim() || 'hello';
    try {
      const url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(q) + '&langpair=en|te';
      const d = await fetchToolJson(url);
      return 'In Telugu: ' + d.responseData.translatedText;
    } catch (e) {
      return 'Translate error, Boss.';
    }
  }

  if (/^\s*(?:please\s+)?(?:open\s+youtube|youtube\s+open|youtube)(?:\s+please)?[.!?]*\s*$/i.test(text)) {
    window.open('https://youtube.com', '_blank', 'noopener, noreferrer');
    return 'Opening YouTube, Boss.';
  }

  if (/^\s*(?:please\s+)?(?:open\s+google|google\s+open|google)(?:\s+please)?[.!?]*\s*$/i.test(text)) {
    window.open('https://google.com', '_blank', 'noopener, noreferrer');
    return 'Opening Google, Boss.';
  }

  const playMatch = text.match(/^\s*(?:play|youtube(?:\s+search)?(?:\s+for)?|search\s+(?:on\s+)?youtube(?:\s+for)?)\s+(.+?)\s*$/i);
  if (playMatch) {
    const videoQuery = playMatch[1].trim();
    window.open('https://www.youtube.com/results?search_query=' + encodeURIComponent(videoQuery), '_blank', 'noopener, noreferrer');
    return 'Searching YouTube for ' + videoQuery + ', Boss.';
  }

  const googleSearch = text.match(/^\s*(?:google\s+search|search\s+(?:on\s+)?google)(?:\s+for)?\s+(.+?)\s*$/i);
  if (googleSearch) {
    const query = googleSearch[1].trim();
    window.open('https://www.google.com/search?q=' + encodeURIComponent(query), '_blank', 'noopener, noreferrer');
    return 'Searching Google for ' + query + ', Boss.';
  }

  const searchMatch = text.match(/^\s*(?:search|look\s+up)(?:\s+for\s+)?(.+?)\s*$/i);
  if (searchMatch) {
    const query = searchMatch[1].trim();
    try {
      const url = 'https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=1&srsearch=' + encodeURIComponent(query) + '&format=json&origin=*';
      const data = await fetchToolJson(url);
      const result = data?.query?.search?.[0];
      if (!result) return 'I could not find that, Boss.';
      const snippet = String(result.snippet || '').replace(/<[^>]*>/g, '');
      return 'Wikipedia summary: ' + result.title + (snippet ? '. ' + snippet : '');
    } catch (e) {
      return 'Search error, Boss.';
    }
  }

  return null;
}

// ===== 3.5. AGENT MODE ENGINE =====
const AGENT_TOOLS = Object.freeze({
  time: async () => handleTools('current time'),
  weather: async () => handleTools('weather'),
  news: async () => handleTools('search artificial intelligence news'),
  crypto: async () => handleTools('search bitcoin price')
});

const AGENT_TOOL_NAMES = Object.freeze({
  time: 'time',
  weather: 'weather',
  news: 'news',
  crypto: 'crypto'
});

function isAgentModeRequest(text = '') {
  const value = String(text || '');
  if (/\b(?:agent(?:\s+mode)?|run\s+(?:the\s+)?agent|use\s+(?:the\s+)?agent)\b/i.test(value)) return true;
  if (/\b(?:briefing|research|analy[sz]e|analysis)\b/i.test(value)) return true;
  return /\bplan\b/i.test(value) && /\b(?:time|weather|news|crypto|bitcoin|btc)\b/i.test(value);
}

function fallbackAgentToolPlan(goal) {
  const g = String(goal || '').toLowerCase();
  const plan = [];
  if (g.includes('time') || g.includes('briefing')) plan.push('time');
  if (g.includes('weather') || g.includes('briefing') || g.includes('trip') || g.includes('plan')) plan.push('weather');
  if (g.includes('news') || g.includes('briefing') || g.includes('research')) plan.push('news');
  if (g.includes('crypto') || g.includes('bitcoin') || g.includes('btc')) plan.push('crypto');
  return plan.length ? plan : ['weather', 'news'];
}

function parseAgentToolPlan(responseText) {
  const text = String(responseText || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start < 0 || end < start) throw new Error('Agent plan format incorrect.');
  const parsed = JSON.parse(text.slice(start, end + 1));
  const allowed = new Set(Object.keys(AGENT_TOOLS));
  return [...new Set(parsed.filter(item => typeof item === 'string').map(item => item.trim().toLowerCase()).filter(item => allowed.has(item)))];
}

async function callGeminiRaw(promptText) {
  if (!API_KEY) throw new Error('Gemini API key is missing.');
  let lastErr;
  for (const m of MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: promptText }] }] })
        }
      );
      const data = await res.json();
      if (data.error) {
        lastErr = new Error(data.error.message);
        if (/high demand|temporar|quota|rate|unavailable|deprecated/i.test(data.error.message)) continue;
        throw lastErr;
      }
      return data.candidates[0].content.parts[0].text;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

async function runAgent(goal) {
  setJarvisVisualState('THINKING');
  add('J.A.R.V.I.S: Agent mode active.', 'ai');
  add('J.A.R.V.I.S: Goal analyze chesthunna...', 'ai');

  const planPrompt = 'Select tools from ["time", "weather", "news", "crypto"]. Goal: ' + JSON.stringify(String(goal));
  let toolsToRun;
  try {
    toolsToRun = parseAgentToolPlan(await callGeminiRaw(planPrompt));
    if (!toolsToRun.length) toolsToRun = fallbackAgentToolPlan(goal);
  } catch (error) {
    toolsToRun = fallbackAgentToolPlan(goal);
  }

  const results = {};
  for (let i = 0; i < toolsToRun.length; i++) {
    const tool = toolsToRun[i];
    add(`J.A.R.V.I.S: [${i + 1}/${toolsToRun.length}] ${AGENT_TOOL_NAMES[tool]} tool run chesthunna...`, 'ai');
    try {
      results[tool] = await AGENT_TOOLS[tool]();
    } catch (e) {
      results[tool] = 'Tool error';
    }
  }

  add('J.A.R.V.I.S: Results combine chesthunna...', 'ai');
  const summaryPrompt =
    'Goal: ' + JSON.stringify(String(goal)) +
    '. Tool results: ' + JSON.stringify(results) +
    '. Give concise Telugu/English summary.';
  const finalReply = await callGemini(summaryPrompt);
  setJarvisVisualState('IDLE');
  return finalReply;
}

// ===== 4. GEMINI BRAIN & COMMAND ROUTER =====
async function callGemini(p) {
  if (!API_KEY) throw new Error('Gemini API key is missing.');
  const contents = MEMORY.slice(-12).map(m => ({ role: m.role, parts: [{ text: m.text }] }));
  contents.push({ role: 'user', parts: [{ text: p }] });

  let lastErr;
  for (const m of MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents })
        }
      );
      const data = await res.json();
      if (data.error) {
        lastErr = new Error(data.error.message);
        if (/high demand|temporar|quota|rate|unavailable|deprecated/i.test(data.error.message)) continue;
        throw lastErr;
      }
      return data.candidates[0].content.parts[0].text;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

async function handleCommand(p) {
  setJarvisVisualState('THINKING');
  add('J.A.R.V.I.S: Thinking...', 'ai');
  try {
    let reply;
    if (isAgentModeRequest(p)) {
      reply = await runAgent(p);
    } else {
      const toolResult = await handleTools(p);
      reply = toolResult || (await callGemini(p));
    }

    MEMORY.push({ role: 'user', text: p });
    MEMORY.push({ role: 'model', text: reply });
    saveMemory();

    chat.lastChild.innerText = 'J.A.R.V.I.S: ' + reply;
    speak(reply);
    setJarvisVisualState('IDLE');
  } catch (e) {
    chat.lastChild.innerText = 'J.A.R.V.I.S: ERROR ' + e.message;
    setJarvisVisualState('IDLE');
  }
}

// ===== 5. VISION ENGINE (EYES) =====
if (camBtn && imgInput) {
  camBtn.onclick = () => imgInput.click();
  imgInput.onchange = () => {
    const file = imgInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result.split(',')[1];
      const q = input.value.trim() || 'What do you see? Describe briefly.';
      add('YOU: [IMAGE] ' + q, 'user');
      input.value = '';
      askVision(base64, file.type, q);
    };
    reader.readAsDataURL(file);
  };
}

async function askVision(base64, mime, q) {
  setJarvisVisualState('THINKING');
  add('J.A.R.V.I.S: Analyzing image...', 'ai');
  let lastErr;
  for (const m of MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: q }, { inline_data: { mime_type: mime, data: base64 } }] }]
          })
        }
      );
      const data = await res.json();
      if (data.error) {
        lastErr = new Error(data.error.message);
        if (/high demand|temporar|quota|rate|unavailable|deprecated/i.test(data.error.message)) continue;
        throw lastErr;
      }
      const reply = data.candidates[0].content.parts[0].text;
      MEMORY.push({ role: 'user', text: '[IMAGE] ' + q });
      MEMORY.push({ role: 'model', text: reply });
      saveMemory();
      chat.lastChild.innerText = 'J.A.R.V.I.S: ' + reply;
      speak(reply);
      setJarvisVisualState('IDLE');
      return;
    } catch (e) {
      lastErr = e;
    }
  }
  chat.lastChild.innerText = 'J.A.R.V.I.S: ERROR ' + (lastErr ? lastErr.message : 'Vision failed');
  setJarvisVisualState('IDLE');
}

// ===== 6. VOICE & UTILS =====
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const rec = SR ? new SR() : null;
if (rec) {
  rec.lang = 'en-US';
}

if (rec && micBtn) {
  micBtn.onclick = () => {
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = e => {
      const t = e.results[0][0].transcript;
      add('YOU: ' + t, 'user');
      handleCommand(t);
    };
    rec.onend = () => {
      micBtn.innerText = 'MIC';
      setJarvisVisualState('IDLE');
    };
    rec.start();
    micBtn.innerText = 'LISTENING...';
    setJarvisVisualState('LISTENING');
  };
}

let voices = [];
function loadVoices() {
  voices = speechSynthesis.getVoices();
}
loadVoices();
speechSynthesis.onvoiceschanged = loadVoices;

function speak(t) {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(t);
  u.rate = 1.05;
  u.pitch = 0.85;
  const v = voices.find(v => v.lang.startsWith('en'));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

document.getElementById('send').onclick = () => {
  const t = input.value.trim();
  if (!t) return;
  add('YOU: ' + t, 'user');
  input.value = '';
  handleCommand(t);
};

if (clearBtn) {
  clearBtn.onclick = () => {
    MEMORY = [];
    saveMemory();
    chat.innerHTML = '';
    add('SYSTEM: Memory cleared.', 'ai');
  };
}

function add(t, w) {
  const d = document.createElement('div');
  d.className = 'msg ' + w;
  d.innerText = t;
  chat.appendChild(d);
  chat.scrollTop = chat.scrollHeight;
}

// ===== 7. WAKE WORD ENGINE ("HEY JARVIS") =====
let wakewordEnabled = false;
const WAKE_WORD = 'hey jarvis';

function toggleWakeword() {
  wakewordEnabled = !wakewordEnabled;
  const btn = document.getElementById('wake-btn');
  const status = document.getElementById('wake-status');

  if (wakewordEnabled) {
    if (btn) btn.classList.add('active', 'listening');
    if (status) {
      status.innerText = "LISTENING FOR 'HEY JARVIS'...";
      status.style.color = '#00ff00';
    }
    startContinuousListening();
  } else {
    resetWakeUI();
    stopContinuousListening();
  }
}

function resetWakeUI() {
  wakewordEnabled = false;
  const btn = document.getElementById('wake-btn');
  const status = document.getElementById('wake-status');
  if (btn) btn.classList.remove('active', 'listening');
  if (status) {
    status.innerText = 'WAKE: OFF';
    status.style.color = '#888';
  }
}

function startContinuousListening() {
  if (!rec) return;
  rec.continuous = true;
  rec.interimResults = true;

  rec.onresult = event => {
    const last = event.results.length - 1;
    const transcript = event.results[last][0].transcript.toLowerCase();

    if (transcript.includes(WAKE_WORD)) {
      speak('Yes Boss?');
      setJarvisVisualState('LISTENING');

      wakewordEnabled = false;
      stopContinuousListening();

      const commandText = transcript.split(WAKE_WORD).slice(1).join(WAKE_WORD).trim();
      if (commandText) {
        add('YOU: ' + commandText, 'user');
        handleCommand(commandText);
      }

      setTimeout(() => {
        resetWakeUI();
        setJarvisVisualState('IDLE');
      }, 2000);
    }
  };

  try {
    rec.start();
  } catch (e) {
    console.log('Recognition already started or error:', e.message);
  }
}

function stopContinuousListening() {
  if (!rec) return;
  try {
    rec.stop();
  } catch (e) {
    // Ignore if already stopped
  }
}
