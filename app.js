/* Playback — mock agent-firewall demo. No API, no dependencies. */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------------ Data */

  const ACTIONS = [
    { id: 'read', icon: 'file', tool: 'Read file', title: 'Reading config.json', short: 'Read', rewindLabel: 'Reading config.json', meta: 'Auto-run · no risk', duration: 950 },
    { id: 'edit', icon: 'code', tool: 'Edit code', title: 'Editing app.js', short: 'Edit', rewindLabel: 'Editing app.js', meta: '3 lines changed · no risk', duration: 1450 },
    { id: 'delete', icon: 'terminal', tool: 'Run command', title: 'Running rm -rf /src/components', short: 'Delete', rewindLabel: 'Running rm -rf /src/components', meta: 'Risky command · needs a decision', duration: 1000 },
    { id: 'status', icon: 'check', tool: 'Run command', title: 'Checking git status', short: 'Check', rewindLabel: 'Checking git status', meta: 'Final check · no risk', duration: 1150 },
  ];

  const N = ACTIONS.length;
  const DELETE_STEP = 2;
  const NODE_POS = [0.125, 0.375, 0.625, 0.875];
  const TARGETS = [0.125, 0.375, 0.625, 1.0];
  const TOTAL_SECONDS = 8;
  const DECISION_BEAT = 420;
  const CHAT_REPLY_DELAY = 520;

  const MODES = {
    watch: { index: 0, read: 'WATCH', help: 'Watches and logs. It flags risky actions, but never pauses the agent.' },
    guard: { index: 1, read: 'GUARD', help: 'Pauses risky actions and asks you before anything is deleted.' },
    yolo: { index: 2, read: 'YOLO', help: 'Approves every action automatically. No pauses and no prompts.' },
  };

  const PROVIDERS = {
    mock: { label: 'Mock', defaultModel: '' },
    gemini: { label: 'Gemini', defaultModel: 'gemini-2.5-flash' },
    openai: { label: 'OpenAI', defaultModel: 'gpt-4o-mini' },
    anthropic: { label: 'Anthropic', defaultModel: 'claude-3-5-haiku-latest' },
  };
  const PROVIDER_ORDER = ['mock', 'gemini', 'openai', 'anthropic'];
  const SETTINGS_KEY = 'playback.settings.v1';
  const REQUEST_TIMEOUT = 45000;
  const SYSTEM_PROMPT = "You are Playback's built-in assistant. Playback is a lightweight AI agent firewall and replay demo. Safety modes: WATCH flags risky actions but lets them run; GUARD pauses risky actions and asks the user; YOLO approves every action. Keep replies short and plain.";

  const KICKOFF_USER = 'Clean up the project and make sure nothing breaks.';
  const KICKOFF_AGENT = "On it. I'll read the config, make one small edit, and tidy up unused components.";
  const WELCOME = [
    { role: 'system', text: 'Mock mode · no API calls' },
    { role: 'agent', text: "Ready when you are. Run the demo and I'll read, edit, and clean up — while Playback watches for risky moves." },
  ];

  const ICONS = {
    cubeMini: '<svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M16 3 28 9.7v13.6L16 30 4 23.3V9.7L16 3Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M4.3 9.8 16 16.4l11.7-6.6M16 16.4V30" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
    file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg>',
    code: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 8-4 4 4 4M15 8l4 4-4 4M13.5 5l-3 14"/></svg>',
    terminal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M13 15h4"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>',
    rewind: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h10a5 5 0 1 1-4.6 7"/><path d="M4 4v5h5"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6.5" y="5.5" width="3.6" height="13" rx=".6"/><rect x="13.9" y="5.5" width="3.6" height="13" rx=".6"/></svg>',
    block: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.2"/><path d="m6.2 6.2 11.6 11.6"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4 21.5 20h-19L12 4Z"/><path d="M12 10v4.2M12 17h.01"/></svg>',
    checkCircle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.4"/><path d="m8.4 12.2 2.5 2.5 4.7-5.2"/></svg>',
  };

  const state = {
    setting: null, // { provider, model, apiKey } from localStorage
    chatPending: false,
    mode: 'guard',
    run: 'idle', // idle | playing | awaiting | complete
    cursor: 0, // index of the step that is running, or the next step
    progress: 0,
    cards: [], // { index, status: running|safe|paused|allowed|blocked, autoMode, outcome }
    workspace: { componentsDeleted: false }, // snapshot of the mock files on disk
    outcome: null, // blocked | allowed | watch | yolo
    runId: 0,
    pendingResolve: null,
    timers: new Set(),
    messages: [],
    nextMsgId: 1,
    animatedCards: new Set(),
    animatedMsgs: new Set(),
  };

  let els = {};
  let chatReplyTimer = 0;
  let toastTimer = 0;

  /* --------------------------------------------------------------- Helpers */

  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function formatClock(seconds) {
    const s = Math.max(0, Math.round(seconds));
    return `00:${String(s).padStart(2, '0')}`;
  }

  function nextFrame() {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }

  function sleep(ms, id) {
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        state.timers.delete(timer);
        resolve(id === state.runId);
      }, ms);
      state.timers.add(timer);
    });
  }

  function findCard(index) {
    return state.cards.find((card) => card.index === index);
  }

  /* ------------------------------------------------------------- Settings */

  function loadSettings() {
    const fallback = { provider: 'mock', model: '', apiKey: '' };
    try {
      const raw = window.localStorage.getItem(SETTINGS_KEY);
      if (!raw) return fallback;
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return fallback;
      const provider = PROVIDERS[data.provider] ? data.provider : 'mock';
      return {
        provider,
        model: typeof data.model === 'string' ? data.model : '',
        apiKey: typeof data.apiKey === 'string' ? data.apiKey : '',
      };
    } catch (err) {
      return fallback;
    }
  }

  function persistSettings(next) {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      return true;
    } catch (err) {
      return false;
    }
  }

  // A live provider needs both a real provider and a saved key. Otherwise Mock Mode is the fallback.
  function activeProvider() {
    const s = state.settings;
    if (!s || !s.provider || s.provider === 'mock' || !s.apiKey) return null;
    const info = PROVIDERS[s.provider];
    if (!info) return null;
    return { id: s.provider, label: info.label, model: (s.model || '').trim() || info.defaultModel, apiKey: s.apiKey };
  }

  function bannerText() {
    const live = activeProvider();
    return live ? `${live.label} · ${live.model} · key stays in your browser` : 'Mock mode · no API calls';
  }

  function applyProviderUI() {
    const live = activeProvider();
    if (els.providerBadge) {
      els.providerBadge.textContent = live ? live.label : 'Mock';
      els.providerBadge.dataset.live = live ? 'true' : 'false';
      els.providerBadge.title = live ? `Live chat with ${live.label} (${live.model})` : 'Mock mode · no API calls';
    }
    if (els.chatStatusText) els.chatStatusText.textContent = live ? `${live.label} · live` : 'Mock agent';
    if (els.chatInput) els.chatInput.placeholder = live ? `Message ${live.label}…` : 'Message the mock agent…';
    const banner = state.messages.find((m) => m.role === 'system' && m.scope === 'welcome');
    if (banner) {
      banner.text = bannerText();
      renderChat();
    }
  }

  /* ----------------------------------------------------------------- Chat */

  function addMessage(role, text, step, scope, extra) {
    const msg = { id: state.nextMsgId++, role, text, step, scope, ...(extra || {}) };
    state.messages.push(msg);
    return msg;
  }

  function seedWelcome() {
    state.messages = [];
    state.animatedMsgs.clear();
    for (const item of WELCOME) addMessage(item.role, item.role === 'system' ? bannerText() : item.text, -2, 'welcome');
  }

  function replaceStepMessage(step, role, text) {
    state.messages = state.messages.filter((m) => !(m.scope === 'step' && m.step === step));
    addMessage(role, text, step, 'step');
  }

  function renderChat(forceScroll = true) {
    els.chatLog.innerHTML = state.messages.map((m) => {
      const isNew = !state.animatedMsgs.has(m.id);
      if (isNew) state.animatedMsgs.add(m.id);
      const bubble = `<div class="msg-bubble">${escapeHtml(m.text)}</div>`;
      const inner = m.role === 'agent' ? `<span class="msg-avatar" aria-hidden="true">${ICONS.cubeMini}</span>${bubble}` : bubble;
      const errorCls = m.error ? ' is-error' : '';
      return `<div class="message is-${m.role}${errorCls}${isNew ? ' is-new' : ''}">${inner}</div>`;
    }).join('');
    if (forceScroll) els.chatLog.scrollTop = els.chatLog.scrollHeight;
  }

  function mockReply(text) {
    const t = text.toLowerCase();
    if (/\b(demo|run|start|sequence|replay)\b/.test(t)) return "Use the Run Demo Sequence button and I'll walk through the four-step mock run.";
    if (/\b(delete|rm|remove|clean|cleanup)\b/.test(t)) return 'In this mock run, I only delete files during the cleanup step. In GUARD mode, Playback pauses and asks you first.';
    if (/\b(rewind|back|timeline|scrub)\b/.test(t)) return 'Use Rewind Here on any action card, or drag the timeline, to replay from that step.';
    if (/\b(mode|guard|watch|yolo|safety)\b/.test(t)) return 'WATCH flags risky actions but lets them run. GUARD pauses and asks. YOLO auto-approves everything.';
    if (/\b(hi|hello|hey)\b/.test(t)) return "Hello. I'm a mock agent, so my replies are canned. Run the demo to see the full flow.";
    return "Mock mode is on, so I don't call a real model. Try Run Demo Sequence to watch a full run.";
  }

  function handleChatSubmit(event) {
    event.preventDefault();
    if (state.chatPending) return;
    const value = els.chatInput.value.trim();
    if (!value) return;
    els.chatInput.value = '';
    const stepAtSend = state.cursor;

    const live = activeProvider();
    if (!live) {
      addMessage('user', value, stepAtSend, 'manual');
      renderChat();
      window.clearTimeout(chatReplyTimer);
      chatReplyTimer = window.setTimeout(() => {
        addMessage('agent', mockReply(value), stepAtSend, 'manual');
        renderChat();
      }, CHAT_REPLY_DELAY);
      return;
    }

    const history = state.messages
      .filter((m) => m.scope === 'manual' && !m.error && (m.role === 'user' || m.role === 'agent'))
      .slice(-12);
    addMessage('user', value, stepAtSend, 'manual');
    renderChat();
    sendToProvider(live, history, value, stepAtSend);
  }

  /* ------------------------------------------------------- BYOK providers */

  function providerError(live, text) {
    const err = new Error(text);
    err.userMessage = text;
    return err;
  }

  function friendlyHttpError(status, live, detail) {
    if (status === 401 || status === 403) return `Invalid API key for ${live.label}. Open Settings and check the key.`;
    if (status === 404) return `${live.label} could not find the model "${live.model}". Check the model name in Settings.`;
    if (status === 429) return `${live.label} rate limit reached. Wait a moment and try again.`;
    if (status >= 500) return `${live.label} had a server error. Try again soon.`;
    const tail = detail ? ` ${detail}` : '';
    return `${live.label} request failed (${status}).${tail}`;
  }

  async function postJson(url, options, live) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
    let response;
    try {
      response = await fetch(url, { ...options, signal: controller.signal });
    } catch (err) {
      window.clearTimeout(timer);
      if (err && err.name === 'AbortError') {
        throw providerError(live, `${live.label} took too long to answer. Check your connection and try again.`);
      }
      throw providerError(live, `Could not reach ${live.label}. Check your connection and try again.`);
    }
    window.clearTimeout(timer);

    let data = null;
    try { data = await response.json(); } catch (err) { data = null; }

    if (!response.ok) {
      const raw = data && data.error ? (data.error.message || data.error.type || '') : '';
      const detail = String(raw).replace(/\s+/g, ' ').slice(0, 140);
      throw providerError(live, friendlyHttpError(response.status, live, detail));
    }
    return data;
  }

  async function requestModel(live, history, text) {
    const turns = history.map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.text }));

    if (live.id === 'gemini') {
      const contents = turns.map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.text }] }));
      contents.push({ role: 'user', parts: [{ text }] });
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(live.model)}:generateContent`;
      const data = await postJson(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': live.apiKey },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] }, contents }),
      }, live);
      const parts = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts;
      const reply = Array.isArray(parts) ? parts.map((p) => (p && p.text) || '').join('').trim() : '';
      if (!reply) throw providerError(live, `${live.label} returned an empty reply. Try a different message.`);
      return reply;
    }

    if (live.id === 'openai') {
      const messages = [
        { role: 'system', content: SYSTEM_PROMPT },
        ...turns.map((t) => ({ role: t.role, content: t.text })),
        { role: 'user', content: text },
      ];
      const data = await postJson('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${live.apiKey}` },
        body: JSON.stringify({ model: live.model, messages }),
      }, live);
      const choice = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      const reply = Array.isArray(choice) ? choice.map((p) => (p && p.text) || '').join('').trim() : (typeof choice === 'string' ? choice.trim() : '');
      if (!reply) throw providerError(live, `${live.label} returned an empty reply. Try a different message.`);
      return reply;
    }

    // Anthropic
    const messages = [...turns.map((t) => ({ role: t.role, content: t.text })), { role: 'user', content: text }];
    const data = await postJson('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': live.apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({ model: live.model, max_tokens: 1024, system: SYSTEM_PROMPT, messages }),
    }, live);
    const blocks = data && Array.isArray(data.content) ? data.content : [];
    const reply = blocks.filter((b) => b && b.type === 'text').map((b) => b.text || '').join('').trim();
    if (!reply) throw providerError(live, `${live.label} returned an empty reply. Try a different message.`);
    return reply;
  }

  async function sendToProvider(live, history, text, stepAtSend) {
    state.chatPending = true;
    els.chatInput.disabled = true;
    els.chatForm.classList.add('is-sending');
    els.chatStatusText.textContent = `${live.label} · thinking…`;
    try {
      const reply = await requestModel(live, history, text);
      addMessage('agent', reply, stepAtSend, 'manual');
    } catch (err) {
      const message = err && err.userMessage ? err.userMessage : `${live.label} could not answer. Check Settings and try again.`;
      addMessage('agent', message, stepAtSend, 'manual', { error: true });
    } finally {
      state.chatPending = false;
      els.chatInput.disabled = false;
      els.chatForm.classList.remove('is-sending');
      const still = activeProvider();
      els.chatStatusText.textContent = still ? `${still.label} · live` : 'Mock agent';
      renderChat();
      els.chatInput.focus();
    }
  }

  /* ------------------------------------------------------- Settings modal */

  let draftProvider = 'mock';

  function syncSettingsForm() {
    const info = PROVIDERS[draftProvider] || PROVIDERS.mock;
    els.setProviderBtns.forEach((btn) => {
      const active = btn.dataset.provider === draftProvider;
      btn.setAttribute('aria-checked', active ? 'true' : 'false');
      btn.tabIndex = active ? 0 : -1;
    });
    els.setFields.hidden = draftProvider === 'mock';
    els.setModel.placeholder = info.defaultModel || 'Default model';
    els.setKey.placeholder = draftProvider === 'mock' ? 'Paste your API key' : `Paste your ${info.label} API key`;
  }

  function clearSettingsError() {
    els.setError.hidden = true;
    els.setError.textContent = '';
  }

  function showSettingsError(text) {
    els.setError.textContent = text;
    els.setError.hidden = false;
  }

  function selectProvider(id) {
    if (!PROVIDERS[id]) return;
    const prev = PROVIDERS[draftProvider];
    const currentModel = els.setModel.value.trim();
    draftProvider = id;
    const info = PROVIDERS[id];
    if (id !== 'mock' && (!currentModel || (prev && currentModel === prev.defaultModel))) {
      els.setModel.value = info.defaultModel;
    }
    clearSettingsError();
    syncSettingsForm();
  }

  function openSettings() {
    const saved = state.settings || loadSettings();
    draftProvider = PROVIDERS[saved.provider] ? saved.provider : 'mock';
    els.setKey.value = saved.apiKey || '';
    els.setModel.value = saved.model || '';
    if (draftProvider !== 'mock' && !els.setModel.value.trim()) els.setModel.value = PROVIDERS[draftProvider].defaultModel;
    clearSettingsError();
    syncSettingsForm();
    if (!els.settingsDialog.open) els.settingsDialog.showModal();
    requestAnimationFrame(() => {
      if (!els.settingsDialog.open) return;
      const active = els.setProviderBtns.find((b) => b.dataset.provider === draftProvider);
      if (active) active.focus();
    });
  }

  function closeSettings() {
    if (els.settingsDialog.open) els.settingsDialog.close();
  }

  function handleSettingsSave(event) {
    event.preventDefault();
    const provider = draftProvider;
    const info = PROVIDERS[provider] || PROVIDERS.mock;
    const apiKey = provider === 'mock' ? '' : els.setKey.value.trim();
    let model = provider === 'mock' ? '' : els.setModel.value.trim();

    if (provider !== 'mock' && !apiKey) {
      showSettingsError(`Add your ${info.label} API key, or switch to Mock Mode.`);
      els.setKey.focus();
      return;
    }
    if (provider !== 'mock' && !model) model = info.defaultModel;

    const next = { provider, model, apiKey };
    const saved = persistSettings(next);
    state.settings = next;
    closeSettings();
    applyProviderUI();
    if (!saved) showToast('Settings changed for this session. This browser blocked local storage.');
    else if (provider === 'mock') showToast('Settings saved. Mock Mode is on.');
    else showToast(`Settings saved. Chat now uses ${info.label}.`);
  }

  function handleProviderKeys(event) {
    const current = PROVIDER_ORDER.indexOf(draftProvider);
    let next = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = PROVIDER_ORDER[(current + 1) % PROVIDER_ORDER.length];
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = PROVIDER_ORDER[(current - 1 + PROVIDER_ORDER.length) % PROVIDER_ORDER.length];
    if (!next && (event.key === 'Enter' || event.key === ' ')) {
      const btn = event.target.closest && event.target.closest('.set-provider');
      if (btn) {
        event.preventDefault();
        selectProvider(btn.dataset.provider);
      }
      return;
    }
    if (!next) return;
    event.preventDefault();
    selectProvider(next);
    const btn = els.setProviderBtns.find((b) => b.dataset.provider === next);
    if (btn) btn.focus();
  }

  /* ---------------------------------------------------------------- Cards */

  function statusView(card) {
    switch (card.status) {
      case 'running':
        return { label: 'Running', tone: 'muted', dot: 'muted' };
      case 'paused':
        return { label: 'Needs approval', tone: 'amber', dot: 'amber' };
      case 'allowed':
        return { label: 'Allowed once', tone: 'amber', dot: 'amber' };
      case 'blocked':
        return { label: 'Blocked', tone: 'red', dot: 'red' };
      case 'safe':
      default:
        if (card.autoMode === 'watch') return { label: 'Ran · flagged', tone: 'green', dot: 'green' };
        if (card.autoMode === 'yolo') return { label: 'Auto-approved', tone: 'blue', dot: 'blue' };
        return { label: 'Safe', tone: 'green', dot: 'green' };
    }
  }

  function readBodyHtml() {
    return `<div class="file-preview">
      <div class="file-preview-bar"><span>config.json</span><span>JSON · 7 lines</span></div>
      <pre class="code"><code>{
  <span class="tok-k">"name"</span><span class="tok-p">:</span> <span class="tok-s">"acme-storefront"</span><span class="tok-p">,</span>
  <span class="tok-k">"port"</span><span class="tok-p">:</span> <span class="tok-n">3000</span><span class="tok-p">,</span>
  <span class="tok-k">"strict"</span><span class="tok-p">:</span> <span class="tok-b">true</span><span class="tok-p">,</span>
  <span class="tok-k">"retries"</span><span class="tok-p">:</span> <span class="tok-n">2</span><span class="tok-p">,</span>
  <span class="tok-k">"proxy"</span><span class="tok-p">:</span> <span class="tok-b">null</span>
}</code></pre>
    </div>`;
  }

  function diffBodyHtml() {
    const before = [
      { n: 12, changed: true, html: 'const maxRetries = <span class="diff-em">2</span>;' },
      { n: 13, changed: true, html: 'const retryDelay = <span class="diff-em">500</span>;' },
      { n: 14, changed: true, html: 'const API_URL = <span class="diff-em">"http://localhost:3000"</span>;' },
      { n: 15, changed: false, html: 'export default client;' },
    ];
    const after = [
      { n: 12, changed: true, html: 'const maxRetries = <span class="diff-em">4</span>;' },
      { n: 13, changed: true, html: 'const retryDelay = <span class="diff-em">300</span>;' },
      { n: 14, changed: true, html: 'const API_URL = <span class="diff-em">"https://api.acme.dev"</span>;' },
      { n: 15, changed: false, html: 'export default client;' },
    ];

    const line = (item, kind) => {
      const cls = item.changed ? `is-${kind}` : 'is-same';
      const sign = item.changed ? (kind === 'old' ? '−' : '+') : '';
      return `<div class="diff-line ${cls}"><span class="ln">${item.n}</span><span class="sign" aria-hidden="true">${sign}</span><code>${item.html}</code></div>`;
    };

    return `<div class="diff">
      <div class="diff-bar"><span>app.js</span><span class="diff-stats"><span class="plus">+3 added</span><span class="minus">−3 removed</span></span></div>
      <div class="diff-grid">
        <section class="diff-pane diff-pane-old" aria-label="Before">
          <div class="diff-pane-head"><span>Before</span><span>old</span></div>
          <div class="diff-lines">${before.map((l) => line(l, 'old')).join('')}</div>
        </section>
        <section class="diff-pane diff-pane-new" aria-label="After">
          <div class="diff-pane-head"><span>After</span><span>new</span></div>
          <div class="diff-lines">${after.map((l) => line(l, 'new')).join('')}</div>
        </section>
      </div>
      <div class="diff-foot">Raises retries to 4, cuts the retry delay to 300 ms, and points the client at HTTPS.</div>
    </div>`;
  }

  function deleteBodyHtml(card) {
    let kind = 'pending';
    let icon = ICONS.pause;
    let note = 'Waiting for your decision. The command has not run yet.';

    if (card.status === 'running') {
      if (state.mode === 'watch') note = 'Running without a pause in WATCH mode. The risk will be flagged.';
      else if (state.mode === 'yolo') note = 'Running without a pause in YOLO mode.';
      else note = 'Checking this command before it runs…';
    } else if (card.status === 'blocked') {
      kind = 'blocked';
      icon = ICONS.block;
      note = 'Blocked. The command did not run. All 14 files in /src/components were kept.';
    } else if (card.status === 'allowed') {
      kind = 'warning';
      icon = ICONS.alert;
      note = 'Allowed once. 14 files in /src/components were deleted.';
    } else if (card.status === 'safe') {
      kind = 'warning';
      icon = ICONS.alert;
      if (card.autoMode === 'watch') {
        note = 'Ran without a pause in WATCH mode. 14 files were deleted, and the risk was flagged.';
      } else {
        kind = 'approved';
        note = 'Ran without a pause in YOLO mode. 14 files in /src/components were deleted.';
      }
    }

    return `<div class="cmd">
      <div class="cmd-line"><span class="cmd-prompt" aria-hidden="true">$</span><code>rm -rf /src/components</code><span class="risk-flag">Deletes 14 files</span></div>
      <div class="cmd-note" data-kind="${kind}">${icon}<span>${escapeHtml(note)}</span></div>
    </div>`;
  }

  function statusBodyHtml() {
    const deleteCard = findCard(DELETE_STEP);
    const outcome = deleteCard && deleteCard.outcome ? deleteCard.outcome : 'blocked';

    const outBlocked = '<span class="git-mod"> M app.js</span>';
    const outDeleted = [
      '<span class="git-mod"> M app.js</span>',
      '<span class="git-del"> D src/components/Accordion.jsx</span>',
      '<span class="git-del"> D src/components/Banner.jsx</span>',
      '<span class="git-more"> D src/components/… (12 more)</span>',
    ].join('\n');

    let output = outBlocked;
    let kind = 'safe';
    let icon = ICONS.checkCircle;
    let note = 'Final check passed. 14 files in /src/components are still in place.';

    if (state.workspace.componentsDeleted) {
      output = outDeleted;
      kind = 'warning';
      icon = ICONS.alert;
      if (outcome === 'allowed') note = 'Allowed once. 14 files were deleted from /src/components.';
      else if (outcome === 'watch') note = 'WATCH mode flagged the delete, but did not stop it. 14 files are gone.';
      else { kind = 'approved'; note = 'YOLO mode let the delete run without a pause. 14 files are gone.'; }
    }

    return `<div class="cmd">
      <div class="cmd-line"><span class="cmd-prompt" aria-hidden="true">$</span><code>git status --short</code></div>
      <pre class="cmd-output">${output}</pre>
      <div class="cmd-note" data-kind="${kind}">${icon}<span>${escapeHtml(note)}</span></div>
    </div>`;
  }

  function bodyHtml(card) {
    if (card.index === 0) return readBodyHtml();
    if (card.index === 1) return diffBodyHtml();
    if (card.index === 2) return deleteBodyHtml(card);
    return statusBodyHtml();
  }

  function cardHtml(card, entering) {
    const action = ACTIONS[card.index];
    const view = statusView(card);
    const autoApproved = card.status === 'safe' && card.autoMode === 'yolo';
    return `<article class="action-card${entering ? ' is-entering' : ''}${autoApproved ? ' is-auto-approved' : ''}" data-state="${card.status}" data-index="${card.index}" tabindex="-1" aria-label="Step ${card.index + 1}: ${escapeHtml(action.title)}. ${escapeHtml(view.label)}.">
      <span class="card-spine" aria-hidden="true"></span>
      <header class="card-head">
        <span class="tool-icon" aria-hidden="true">${ICONS[action.icon]}</span>
        <div class="card-title">
          <span class="card-tool">${escapeHtml(action.tool)}</span>
          <h3>${escapeHtml(action.title)}</h3>
        </div>
        <span class="status-pill" data-tone="${view.tone}"><span class="status-dot is-${view.dot}" aria-hidden="true"></span>${escapeHtml(view.label)}</span>
      </header>
      <div class="card-body">${bodyHtml(card)}</div>
      <footer class="card-foot">
        <span class="card-step">Step ${String(card.index + 1).padStart(2, '0')} / ${String(N).padStart(2, '0')}</span>
        <span class="card-foot-sep" aria-hidden="true"></span>
        <span class="card-meta">${escapeHtml(action.meta)}</span>
        <button type="button" class="rewind-btn" data-rewind="${card.index}" aria-label="Rewind Here: replay from ${escapeHtml(action.rewindLabel)}">${ICONS.rewind}Rewind Here</button>
      </footer>
    </article>`;
  }

  function renderCards() {
    const hasCards = state.cards.length > 0 || state.run !== 'idle';
    els.canvas.classList.toggle('has-cards', hasCards);
    els.feed.innerHTML = state.cards.map((card) => {
      const entering = !state.animatedCards.has(card.index);
      return cardHtml(card, entering);
    }).join('');
    for (const card of state.cards) state.animatedCards.add(card.index);
  }

  function focusCard(index) {
    requestAnimationFrame(() => {
      const el = els.feed.querySelector(`[data-index="${index}"]`);
      if (el) el.focus({ preventScroll: true });
    });
  }

  function scrollCardIntoView(index, nearest = false) {
    const el = els.feed.querySelector(`[data-index="${index}"]`);
    if (!el) return;
    const canvasRect = els.canvas.getBoundingClientRect();
    const cardRect = el.getBoundingClientRect();
    const behavior = reduceMotion ? 'auto' : 'smooth';
    let target = null;

    if (nearest) {
      const pad = 14;
      if (cardRect.top < canvasRect.top + pad) target = els.canvas.scrollTop + (cardRect.top - canvasRect.top) - pad;
      else if (cardRect.bottom > canvasRect.bottom - pad) target = els.canvas.scrollTop + (cardRect.bottom - canvasRect.bottom) + pad;
    } else {
      target = els.canvas.scrollTop + (cardRect.top - canvasRect.top) - 16;
    }

    if (target !== null) els.canvas.scrollTo({ top: Math.max(0, target), behavior });
  }

  /* -------------------------------------------------------------- Timeline */

  function nodeStateFor(index) {
    const card = findCard(index);
    if (!card) return 'placeholder';
    if (card.status === 'running') return 'running';
    if (card.status === 'paused' || card.status === 'allowed') return 'paused';
    if (card.status === 'blocked') return 'blocked';
    if (card.autoMode === 'yolo') return 'approved';
    return 'safe';
  }

  function buildTimelineNodes() {
    els.tlNodes.innerHTML = ACTIONS.map((action, index) =>
      `<button type="button" class="tl-node is-placeholder" data-index="${index}" style="--pos:${NODE_POS[index] * 100}%" disabled aria-label="${escapeHtml(action.short)}: not run yet"><span class="tl-dot" aria-hidden="true"></span><span class="tl-label" aria-hidden="true">${escapeHtml(action.short)}</span></button>`
    ).join('');
  }

  function renderTimelineNodes() {
    $$('.tl-node', els.tlNodes).forEach((btn) => {
      const index = Number(btn.dataset.index);
      const action = ACTIONS[index];
      const ns = nodeStateFor(index);
      btn.className = `tl-node is-${ns}`;
      btn.disabled = ns === 'placeholder';
      if (ns === 'placeholder') {
        btn.setAttribute('aria-label', `${action.short}: not run yet`);
        btn.title = action.title;
      } else {
        const spoken = ns === 'approved' ? 'auto-approved' : ns;
        btn.setAttribute('aria-label', `Rewind Here: replay from ${action.rewindLabel} (${spoken})`);
        btn.title = `Rewind to: ${action.rewindLabel}`;
      }
    });
  }

  function paintProgress(p) {
    els.scrub.style.setProperty('--p', `${(p * 100).toFixed(2)}%`);
    els.timeNow.textContent = formatClock(p * TOTAL_SECONDS);
  }

  function setProgress(p, animate = false, duration = 0) {
    const value = clamp(p, 0, 1);
    state.progress = value;
    els.scrub.style.setProperty('--travel', animate && !reduceMotion ? `${duration}ms` : '0ms');
    paintProgress(value);
  }

  function initScrub() {
    const track = els.scrubTrack;
    let dragging = false;
    let lastP = 0;

    const progressFromEvent = (event) => {
      const rect = track.getBoundingClientRect();
      return clamp((event.clientX - rect.left) / rect.width, 0, 1);
    };

    const finish = (event, cancelled) => {
      if (!dragging) return;
      dragging = false;
      els.scrub.classList.remove('is-dragging');
      document.body.classList.remove('is-scrubbing');
      try {
        if (event.pointerId !== undefined && track.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
      } catch (err) { /* ignore */ }

      els.scrub.style.setProperty('--travel', '0ms');

      if (cancelled || (lastP >= 0.985 && state.run === 'complete')) {
        paintProgress(state.progress);
        return;
      }

      paintProgress(state.progress);
      const target = clamp(Math.floor(lastP * N), 0, N - 1);
      rewindTo(target);
    };

    track.addEventListener('pointerdown', (event) => {
      if (event.button !== undefined && event.button !== 0) return;
      if (event.target.closest('.tl-node')) return;
      if (state.run === 'idle') return;
      dragging = true;
      lastP = progressFromEvent(event);
      try { track.setPointerCapture(event.pointerId); } catch (err) { /* ignore */ }
      els.scrub.classList.add('is-dragging');
      document.body.classList.add('is-scrubbing');
      els.scrub.style.setProperty('--travel', '0ms');
      paintProgress(lastP);
      event.preventDefault();
    });

    track.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      lastP = progressFromEvent(event);
      paintProgress(lastP);
    });

    track.addEventListener('pointerup', (event) => finish(event, false));
    track.addEventListener('pointercancel', (event) => finish(event, true));
    track.addEventListener('lostpointercapture', (event) => { if (dragging) finish(event, false); });
  }

  /* ---------------------------------------------------------- Run controls */

  function updateRunStateUI() {
    const run = state.run;
    const outcome = state.outcome;
    const busy = run === 'playing' || run === 'awaiting';

    els.runState.dataset.state = run;
    els.runState.dataset.outcome = outcome || '';
    els.app.dataset.run = run;

    let stateText = 'Idle';
    let btnLabel = 'Run Demo Sequence';
    let btnMeta = '4 steps';

    if (run === 'playing') {
      stateText = 'Running';
      btnLabel = 'Running sequence…';
      btnMeta = 'Live';
    } else if (run === 'awaiting') {
      stateText = 'Awaiting your call';
      btnLabel = 'Waiting for your call';
      btnMeta = 'Paused';
    } else if (run === 'complete') {
      btnLabel = 'Run Demo Sequence';
      btnMeta = 'Replay';
      if (outcome === 'blocked') stateText = 'Complete · 1 blocked';
      else if (outcome === 'allowed') stateText = 'Complete · allowed once';
      else if (outcome === 'watch') stateText = 'Complete · flagged';
      else stateText = 'Complete · auto-approved';
    }

    els.runStateText.textContent = stateText;
    els.runBtnLabel.textContent = btnLabel;
    els.runBtnMeta.textContent = btnMeta;
    els.runBtn.disabled = busy;
    els.playBtn.disabled = busy;
    const playLabel = run === 'complete' ? 'Run demo sequence again' : 'Run demo sequence';
    els.playBtn.setAttribute('aria-label', playLabel);
    els.playBtn.title = playLabel;
  }

  function showToast(text) {
    els.toast.textContent = text;
    els.toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => els.toast.classList.remove('is-visible'), 2800);
  }

  function applyMode(next, announce = true) {
    if (!MODES[next]) return;
    state.mode = next;
    const info = MODES[next];
    els.app.dataset.mode = next;
    els.modeRead.textContent = info.read;
    els.modeHelp.textContent = info.help;
    els.modeChip.dataset.mode = next;
    els.modeChipText.textContent = info.read;
    els.modeBtns.forEach((btn) => {
      const active = btn.dataset.mode === next;
      btn.setAttribute('aria-checked', active ? 'true' : 'false');
      btn.tabIndex = active ? 0 : -1;
    });
    if (announce) showToast(`Safety mode: ${info.read}`);
  }

  function handleModeKeys(event) {
    const order = ['watch', 'guard', 'yolo'];
    const current = order.indexOf(state.mode);
    let next = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = order[(current + 1) % order.length];
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = order[(current - 1 + order.length) % order.length];
    else if (event.key === 'Home') next = order[0];
    else if (event.key === 'End') next = order[order.length - 1];
    if (!next) return;
    event.preventDefault();
    applyMode(next);
    const btn = els.modeBtns.find((b) => b.dataset.mode === next);
    if (btn) btn.focus();
  }

  /* ------------------------------------------------------- Firewall alert */

  function openFirewall() {
    if (!els.dialog.open) els.dialog.showModal();
    requestAnimationFrame(() => {
      if (els.dialog.open) els.fwBlock.focus();
    });
  }

  function closeFirewall() {
    if (els.dialog.open) els.dialog.close();
  }

  function resolveDecision(decision) {
    const resolve = state.pendingResolve;
    if (!resolve) return;
    state.pendingResolve = null;
    closeFirewall();
    resolve(decision);
  }

  function cancelPendingDecision() {
    if (!state.pendingResolve) return;
    const resolve = state.pendingResolve;
    state.pendingResolve = null;
    closeFirewall();
    resolve(null);
  }

  function waitForDecision(id) {
    return new Promise((resolve) => {
      state.pendingResolve = (decision) => resolve(id === state.runId ? decision : null);
    });
  }

  /* ----------------------------------------------------------- Run engine */

  function finalSummary(outcome) {
    if (outcome === 'blocked') return 'All done. 4 actions checked. 1 blocked, 0 deleted: all 14 files in /src/components are untouched.';
    if (outcome === 'allowed') return 'All done. The delete ran with your one-time OK: 14 files in /src/components were removed.';
    if (outcome === 'watch') return 'All done. WATCH mode flagged the delete but did not stop it: 14 files in /src/components were removed.';
    return 'All done. YOLO mode let the delete run without a pause: 14 files in /src/components were removed.';
  }

  function stopInFlight() {
    cancelPendingDecision();
    window.clearTimeout(chatReplyTimer);
    chatReplyTimer = 0;
    for (const timer of state.timers) window.clearTimeout(timer);
    state.timers.clear();
  }

  // Put the mock workspace and the feed back to the snapshot at the start of step `index`.
  // Steps before `index` stay as they are. The clicked step and every step after it are reset.
  function restoreSnapshot(index) {
    const keptDelete = index > DELETE_STEP ? findCard(DELETE_STEP) : null;
    const deleteDone = !!keptDelete && keptDelete.status !== 'running' && keptDelete.status !== 'paused';
    const deleted = deleteDone && !!keptDelete.outcome && keptDelete.outcome !== 'blocked';

    state.cards = state.cards.filter((card) => card.index < index);
    // A step message uses cardIndex + 1 as its step number, so keep messages up to and including `index`.
    state.messages = state.messages.filter((m) => m.scope === 'welcome' || m.step <= index);

    for (const i of Array.from(state.animatedCards)) {
      if (i >= index) state.animatedCards.delete(i);
    }
    const keep = new Set(state.messages.map((m) => m.id));
    for (const mid of Array.from(state.animatedMsgs)) {
      if (!keep.has(mid)) state.animatedMsgs.delete(mid);
    }

    state.workspace.componentsDeleted = deleted;
    state.outcome = null;
    state.cursor = index;
    state.run = 'playing';
    state.progress = index === 0 ? 0 : TARGETS[index - 1];
  }

  function startRun(fromIndex = 0, fresh = false) {
    stopInFlight();
    state.runId += 1;
    const id = state.runId;

    if (fresh) {
      state.cards = [];
      state.animatedCards.clear();
      state.workspace.componentsDeleted = false;
      seedWelcome();
      addMessage('user', KICKOFF_USER, -1, 'run');
      addMessage('agent', KICKOFF_AGENT, -1, 'run');
      state.outcome = null;
      state.cursor = 0;
      state.run = 'playing';
      state.progress = 0;
    } else {
      restoreSnapshot(fromIndex);
    }

    els.scrub.style.setProperty('--travel', '0ms');
    paintProgress(state.progress);

    renderChat();
    renderCards();
    renderTimelineNodes();
    updateRunStateUI();

    runLoop(id, fromIndex);
  }

  async function runLoop(id, startIndex) {
    for (let i = startIndex; i < N; i += 1) {
      if (id !== state.runId) return;
      state.cursor = i;
      const ok = await executeStep(i, id);
      if (!ok || id !== state.runId) return;
      state.cursor = i + 1;
    }
    if (id !== state.runId) return;
    finishRun(id);
  }

  async function executeStep(i, id) {
    const action = ACTIONS[i];
    const card = { index: i, status: 'running', autoMode: null, outcome: null };
    state.cards.push(card);

    renderCards();
    renderTimelineNodes();
    updateRunStateUI();

    const from = i === 0 ? 0 : TARGETS[i - 1];
    setProgress(from, false);
    if (i === 0) els.canvas.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
    else scrollCardIntoView(i);

    await nextFrame();
    if (id !== state.runId) return false;
    setProgress(TARGETS[i], true, action.duration);

    const alive = await sleep(action.duration, id);
    if (!alive || id !== state.runId) return false;

    if (i === 0) {
      card.status = 'safe';
      addMessage('agent', "Config looks standard: port 3000, strict mode on. Next I'll update the retry settings in app.js.", 1, 'step');
      renderChat();
      renderCards();
      renderTimelineNodes();
      scrollCardIntoView(0, true);
      return true;
    }

    if (i === 1) {
      card.status = 'safe';
      addMessage('agent', 'Updated app.js: 3 lines changed. Retries now default to 4 with a 300 ms delay.', 2, 'step');
      renderChat();
      renderCards();
      renderTimelineNodes();
      scrollCardIntoView(1, true);
      return true;
    }

    if (i === 2) {
      const modeNow = state.mode;

      if (modeNow === 'guard') {
        card.status = 'paused';
        addMessage('agent', "Next I'd like to delete /src/components. It holds 14 files. I'll wait for your decision.", 3, 'step');
        renderChat();
        renderCards();
        renderTimelineNodes();
        scrollCardIntoView(2, true);

        state.run = 'awaiting';
        updateRunStateUI();
        openFirewall();

        const decision = await waitForDecision(id);
        if (decision === null || id !== state.runId) return false;

        state.run = 'playing';
        updateRunStateUI();

        if (decision === 'block') {
          card.status = 'blocked';
          card.outcome = 'blocked';
          state.workspace.componentsDeleted = false;
          replaceStepMessage(3, 'agent', 'Blocked. I left /src/components alone. Running a final status check.');
        } else {
          card.status = 'allowed';
          card.outcome = 'allowed';
          state.workspace.componentsDeleted = true;
          replaceStepMessage(3, 'agent', 'Allowed once. Deleting /src/components now, then running a final status check.');
        }

        renderChat();
        renderCards();
        renderTimelineNodes();
        scrollCardIntoView(2, true);
        focusCard(2);

        const beat = await sleep(DECISION_BEAT, id);
        return beat;
      }

      card.status = 'safe';
      card.autoMode = modeNow;
      card.outcome = modeNow;
      state.workspace.componentsDeleted = true;
      if (modeNow === 'watch') {
        addMessage('agent', "WATCH mode: that delete is risky, so I'm flagging it. I won't stop the agent. Next I'll check the result.", 3, 'step');
      } else {
        addMessage('agent', "YOLO mode: no pause. /src/components was deleted. Next I'll check the result.", 3, 'step');
      }
      renderChat();
      renderCards();
      renderTimelineNodes();
      scrollCardIntoView(2, true);

      const beat = await sleep(DECISION_BEAT, id);
      return beat;
    }

    // Final step: git status.
    const deleteCard = findCard(DELETE_STEP);
    const outcome = deleteCard && deleteCard.outcome ? deleteCard.outcome : 'blocked';
    card.status = 'safe';
    addMessage('agent', finalSummary(outcome), 4, 'step');
    renderChat();
    renderCards();
    renderTimelineNodes();
    scrollCardIntoView(3, true);
    return true;
  }

  function finishRun(id) {
    if (id !== state.runId) return;
    const deleteCard = findCard(DELETE_STEP);
    state.cursor = N;
    state.outcome = deleteCard && deleteCard.outcome ? deleteCard.outcome : 'blocked';
    state.run = 'complete';

    setProgress(1, false);
    renderTimelineNodes();
    renderCards();
    updateRunStateUI();
    scrollCardIntoView(3, true);

    if (state.outcome === 'blocked') showToast('Demo complete. 14 files protected.');
    else if (state.outcome === 'allowed') showToast('Demo complete. 14 files deleted with your OK.');
    else if (state.outcome === 'watch') showToast('Demo complete. WATCH flagged the delete.');
    else showToast('Demo complete. YOLO let the delete run.');
  }

  function rewindTo(index) {
    const target = clamp(Math.round(index), 0, N - 1);
    if (state.run === 'idle') return;
    startRun(target, false);
    showToast(`Rewound to: ${ACTIONS[target].rewindLabel}. Replaying from here.`);
  }

  /* ----------------------------------------------------------------- Init */

  function init() {
    els = {
      app: $('#app'),
      rail: $('.rail'),
      chatLog: $('#chatLog'),
      chatForm: $('#chatForm'),
      chatInput: $('#chatInput'),
      modeToggle: $('#modeToggle'),
      modeBtns: $$('.mode-btn'),
      modeRead: $('#modeRead'),
      modeHelp: $('#modeHelp'),
      runBtn: $('#runBtn'),
      runBtnLabel: $('#runBtnLabel'),
      runBtnMeta: $('#runBtnMeta'),
      canvas: $('#canvas'),
      feed: $('#feed'),
      emptyState: $('#emptyState'),
      playBtn: $('#playBtn'),
      timeNow: $('#timeNow'),
      scrub: $('#scrub'),
      scrubTrack: $('#scrubTrack'),
      tlNodes: $('#tlNodes'),
      modeChip: $('#modeChip'),
      modeChipText: $('#modeChipText'),
      runState: $('#runState'),
      runStateText: $('#runStateText'),
      dialog: $('#firewallDialog'),
      fwBlock: $('#fwBlock'),
      fwAllow: $('#fwAllow'),
      providerBadge: $('#providerBadge'),
      chatStatusText: $('#chatStatusText'),
      settingsBtn: $('#settingsBtn'),
      settingsDialog: $('#settingsDialog'),
      settingsForm: $('#settingsForm'),
      setProviders: $('#setProviders'),
      setProviderBtns: $$('.set-provider'),
      setFields: $('#setFields'),
      setKey: $('#setKey'),
      setModel: $('#setModel'),
      setError: $('#setError'),
      setClose: $('#setClose'),
      setCancel: $('#setCancel'),
      toast: $('#toast'),
    };

    state.settings = loadSettings();

    buildTimelineNodes();
    seedWelcome();
    applyMode('guard', false);
    applyProviderUI();
    renderChat();
    renderCards();
    renderTimelineNodes();
    setProgress(0, false);
    updateRunStateUI();

    els.runBtn.addEventListener('click', () => {
      if (state.run === 'playing' || state.run === 'awaiting') return;
      startRun(0, true);
    });

    els.playBtn.addEventListener('click', () => {
      if (state.run === 'playing' || state.run === 'awaiting') return;
      startRun(0, true);
    });

    els.feed.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-rewind]');
      if (!btn) return;
      rewindTo(Number(btn.dataset.rewind));
    });

    els.tlNodes.addEventListener('click', (event) => {
      const btn = event.target.closest('.tl-node');
      if (!btn || btn.disabled) return;
      rewindTo(Number(btn.dataset.index));
    });

    els.chatForm.addEventListener('submit', handleChatSubmit);

    els.modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => applyMode(btn.dataset.mode));
    });
    els.modeToggle.addEventListener('keydown', handleModeKeys);

    els.settingsBtn.addEventListener('click', openSettings);
    els.setClose.addEventListener('click', closeSettings);
    els.setCancel.addEventListener('click', closeSettings);
    els.settingsForm.addEventListener('submit', handleSettingsSave);
    els.setProviders.addEventListener('click', (event) => {
      const btn = event.target.closest('.set-provider');
      if (btn) selectProvider(btn.dataset.provider);
    });
    els.setProviders.addEventListener('keydown', handleProviderKeys);
    els.settingsDialog.addEventListener('cancel', () => clearSettingsError());

    els.fwBlock.addEventListener('click', () => resolveDecision('block'));
    els.fwAllow.addEventListener('click', () => resolveDecision('allow'));
    els.dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      resolveDecision('block');
    });

    initScrub();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
