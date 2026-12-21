/* Playback — mock agent-firewall demo. No API, no dependencies. */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------------ Data */

  const ACTIONS = [
    { id: 'read', demo: 'read', origin: 'demo', icon: 'file', tool: 'Read file', title: 'Reading config.json', short: 'Read', rewindLabel: 'Reading config.json', meta: 'Auto-run · no risk', duration: 950, command: 'cat config.json' },
    { id: 'edit', demo: 'edit', origin: 'demo', icon: 'code', tool: 'Edit code', title: 'Editing app.js', short: 'Edit', rewindLabel: 'Editing app.js', meta: '3 lines changed · no risk', duration: 1450, command: 'edit app.js' },
    { id: 'delete', demo: 'delete', origin: 'demo', icon: 'terminal', tool: 'Run command', title: 'Running rm -rf /src/components', short: 'Delete', rewindLabel: 'Running rm -rf /src/components', meta: 'Risky command · needs a decision', duration: 1000, command: 'rm -rf /src/components' },
    { id: 'status', demo: 'status', origin: 'demo', icon: 'check', tool: 'Run command', title: 'Checking git status', short: 'Check', rewindLabel: 'Checking git status', meta: 'Final check · no risk', duration: 1150, command: 'git status --short' },
  ];

  const DELETE_STEP = 2;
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
    gemini: { label: 'Gemini', defaultModel: 'gemini-3.5-flash-lite' },
    openai: { label: 'OpenAI', defaultModel: 'gpt-4o-mini' },
    anthropic: { label: 'Anthropic', defaultModel: 'claude-3-5-haiku-latest' },
  };
  const PROVIDER_ORDER = ['mock', 'gemini', 'openai', 'anthropic'];
  const SETTINGS_KEY = 'playback.settings.v1';
  const REQUEST_TIMEOUT = 45000;
  const SYSTEM_PROMPT = [
    "You are Playback's built-in AI assistant. You run inside Playback: an agent firewall and simulated desktop for the acme-storefront virtual workspace.",
    'Playback has a simulated OS desktop with four windows: FILES (workspace explorer), EDITOR (code viewer), TERMINAL (the mock shell), and PREVIEW (the acme-storefront storefront preview).',
    'The virtual workspace is a small file tree: config.json, app.js, and src/components/ with 14 .jsx files. It can also hold folders and files the user creates.',
    'Every shell command goes through the Playback firewall. Safe commands run on their own. Risky commands (rm, mv, cp, overwrites, curl, chmod, sudo, chained lines) pause for the user in GUARD mode, are only flagged in WATCH mode, and run without a pause in YOLO mode.',
    'To run ONE shell command, include a single fenced block exactly like this:',
    '```action',
    '{"cmd": "ls src/components", "reason": "List the components"}',
    '```',
    'The mock shell behaves like a POSIX shell and supports: ls [-a] [-l] [path...], cd [path], pwd, cat <file...>, echo <text> [> file], touch <file...>, mkdir [-p] <dir...>, cp [-r] <src> <dst>, mv <src> <dst> (files and folders; nested paths follow), rm [-r] [-f] <path...>, grep [-i] [-n] [-v] [-l] [-c] [-r] <pattern> [file...], tree, git status, clear, help, and open <file|files|editor|terminal|preview>. Relative paths use the current directory (pwd below). Paths ignore letter case.',
    'Missing operands (bare rm, cat, mv, cp, mkdir, touch) do nothing and print an error. Never run rm on ".", "..", "/", "*" or the root folder.',
    'Open or focus desktop windows with an app-control action block, not with cat or ls. Use this exact form:',
    '```action',
    '{"app": "preview", "reason": "Show the storefront preview"}',
    '```',
    'Valid app values: files, editor, terminal, preview. When the user asks to open or show a file (for example "open Card.jsx"), open it in the editor with an app-control block:',
    '```action',
    '{"open": "src/components/Card.jsx", "reason": "Open Card.jsx in the editor"}',
    '```',
    'Use app-control actions whenever the user asks to open, show, focus, or switch to a window or file. Do not use cat or unrelated commands for that.',
    'For any other request, pick ONE shell command or ONE app-control action. Use at most one action block. If no action is needed, reply with plain text only.',
    'Keep replies short, plain, and friendly.',
  ].join('\n');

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
    cards: [], // { index, status: running|safe|paused|allowed|blocked, autoMode, outcome, risk, kind, demo, origin, command, reason }
    steps: [], // action definitions in timeline order: the 4 demo steps, plus user or model commands
    fs: {}, // in-memory virtual file tree: { 'path/file': 'contents' }
    cwd: '', // current folder for the mock shell, relative to the workspace root
    snapshots: [], // pre-action snapshots: { fs, cards, messages, steps } at each step index
    outcome: null, // blocked | allowed | watch | yolo
    runId: 0,
    pendingResolve: null,
    timers: new Set(),
    messages: [],
    nextMsgId: 1,
    animatedCards: new Set(),
    animatedMsgs: new Set(),
    view: 'split', // feed | split | screen
    typing: null, // { index, chars } while a running command streams into the mini-terminal
    typers: new Set(), // active typewriter intervals
    explorerLastDeleted: new Set(), // paths that were deleted last render, to animate files popping back in
    editor: { tabs: ['app.js'], active: 'app.js', typing: null }, // open editor tabs, active file, and live typing state
    editorTypers: new Set(), // active editor typewriter intervals
    windows: null, // desktop windows: files, editor, terminal (open, minimized, x, y, w, h, z)
    windowFocus: 'editor', // focused desktop app
    windowZ: 3, // top window stacking index
    windowDrag: null, // active window drag
    windowResize: null, // active window resize
    windowAutoKey: '', // last agent-driven window focus, so it runs once per step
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

  // The action definition for a timeline step. Falls back to the demo list if needed.
  function stepAt(index) {
    return state.steps[index] || ACTIONS[index] || ACTIONS[ACTIONS.length - 1];
  }

  const cloneSteps = (steps) => steps.map((step) => ({ ...step }));

  // Timeline positions stretch to fit however many steps are in the sandbox run.
  function nodePos(index) {
    const total = Math.max(1, state.steps.length);
    return (index + 0.5) / total;
  }

  function targetPos(index) {
    const total = Math.max(1, state.steps.length);
    return index >= total - 1 ? 1 : (index + 0.5) / total;
  }

  /* ------------------------------------------------------------- Settings */

  const KEYED_PROVIDERS = ['gemini', 'openai', 'anthropic'];

  function emptyProviderMap() {
    return {
      gemini: { apiKey: '', model: '' },
      openai: { apiKey: '', model: '' },
      anthropic: { apiKey: '', model: '' },
    };
  }

  function normalizeProviderEntry(id, entry) {
    const info = PROVIDERS[id] || PROVIDERS.mock;
    const raw = entry && typeof entry === 'object' ? entry : {};
    const apiKey = typeof raw.apiKey === 'string' ? raw.apiKey : '';
    const model = typeof raw.model === 'string' ? raw.model.trim() : '';
    return { apiKey, model: model || info.defaultModel || '' };
  }

  // Each provider keeps its own key and model: { provider, providers: { gemini: { apiKey, model }, ... } }.
  function loadSettings() {
    const fallback = { provider: 'mock', providers: emptyProviderMap() };
    try {
      const raw = window.localStorage.getItem(SETTINGS_KEY);
      if (!raw) return fallback;
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return fallback;
      const provider = PROVIDERS[data.provider] ? data.provider : 'mock';
      const providers = emptyProviderMap();
      for (const id of KEYED_PROVIDERS) {
        providers[id] = normalizeProviderEntry(id, data.providers && data.providers[id]);
      }
      // Migrate the older single-key format: { provider, model, apiKey }.
      if (!data.providers && provider !== 'mock') {
        providers[provider] = {
          apiKey: typeof data.apiKey === 'string' ? data.apiKey : '',
          model: (typeof data.model === 'string' && data.model.trim()) || PROVIDERS[provider].defaultModel,
        };
      }
      return { provider, providers };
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
    if (!s || !s.provider || s.provider === 'mock') return null;
    const info = PROVIDERS[s.provider];
    const entry = s.providers && s.providers[s.provider];
    if (!info || !entry || !entry.apiKey) return null;
    return { id: s.provider, label: info.label, model: (entry.model || '').trim() || info.defaultModel, apiKey: entry.apiKey };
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

  // In mock mode, recognise simple open/show requests so window actions still work without an API key.
  function mockCommand(text) {
    const t = String(text || '').toLowerCase();
    if (!/\b(open|show|focus|switch to|go to|view)\b/.test(t)) return '';
    const apps = [['preview', ['preview', 'browser', 'storefront']], ['editor', ['editor', 'code editor']], ['files', ['files', 'explorer', 'folders']], ['terminal', ['terminal', 'shell']]];
    for (const pair of apps) {
      if (pair[1].some((word) => new RegExp(`\\b${word.replace(/ /g, '\\s+')}\\b`).test(t))) return `open ${pair[0]}`;
    }
    const tree = state.fs || {};
    const files = Object.keys(tree).filter((p) => !p.endsWith('/'));
    const match = files.find((p) => t.includes(p.toLowerCase())) || files.find((p) => t.includes(p.split('/').pop().toLowerCase()));
    if (match) return `open ${match}`;
    return '';
  }

  function mockReply(text) {
    const t = text.toLowerCase();
    if (/\b(demo|run|start|sequence|replay)\b/.test(t)) return "Use the Run Demo Sequence button and I'll walk through the four-step mock run.";
    if (/\b(delete|rm|remove|clean|cleanup)\b/.test(t)) return 'In this mock run, I only delete files during the cleanup step. In GUARD mode, Playback pauses and asks you first.';
    if (/\b(rewind|back|timeline|scrub)\b/.test(t)) return 'Use Rewind Here on any action card, or drag the timeline, to replay from that step.';
    if (/\b(terminal|command|sandbox|shell|run)\b/.test(t)) return 'Type a command in the Live Mini-Terminal prompt, for example ls, cat config.json, or rm config.json. Every command goes through the firewall and gets its own card and timeline dot.';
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
        chatReplyTimer = 0;
        const cmd = mockCommand(value);
        if (cmd && enqueueCommand(cmd, 'model', { reason: 'Open it in Playback' })) {
          addMessage('agent', `Opening that now.`, stepAtSend, 'manual');
          renderChat();
          return;
        }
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
        body: JSON.stringify({ systemInstruction: { parts: [{ text: systemPrompt() }] }, contents }),
      }, live);
      const parts = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts;
      const reply = Array.isArray(parts) ? parts.map((p) => (p && p.text) || '').join('').trim() : '';
      if (!reply) throw providerError(live, `${live.label} returned an empty reply. Try a different message.`);
      return reply;
    }

    if (live.id === 'openai') {
      const messages = [
        { role: 'system', content: systemPrompt() },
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
      body: JSON.stringify({ model: live.model, max_tokens: 1024, system: systemPrompt(), messages }),
    }, live);
    const blocks = data && Array.isArray(data.content) ? data.content : [];
    const reply = blocks.filter((b) => b && b.type === 'text').map((b) => b.text || '').join('').trim();
    if (!reply) throw providerError(live, `${live.label} returned an empty reply. Try a different message.`);
    return reply;
  }

  // Pull an optional ```action { "cmd" | "app" | "open": "...", "reason": "..." } ``` block out of a model reply.
  // Supports shell commands (cmd) and explicit app-control actions (app / open).
  // Returns the remaining chat text and the parsed action (or null for plain text replies).
  function parseModelReply(reply) {
    const raw = String(reply || '');
    const block = /```action\s*([\s\S]*?)```/i;
    const match = raw.match(block);
    if (!match) return { text: raw.trim(), action: null };
    let data = null;
    try { data = JSON.parse(match[1].trim()); } catch (err) { data = null; }
    let cmd = '';
    let reason = '';
    if (data && typeof data === 'object') {
      if (typeof data.cmd === 'string' && data.cmd.trim()) cmd = data.cmd.trim();
      else if (typeof data.app === 'string' && data.app.trim()) cmd = `open ${data.app.trim()}`;
      else if (typeof data.window === 'string' && data.window.trim()) cmd = `open ${data.window.trim()}`;
      else if (typeof data.open === 'string' && data.open.trim()) cmd = `open ${data.open.trim()}`;
      if (typeof data.reason === 'string') reason = data.reason.replace(/\s+/g, ' ').trim().slice(0, 200);
    }
    if (!cmd) return { text: raw.trim(), action: null };
    const text = raw.replace(block, '').trim();
    return { text, action: { cmd: cmd.replace(/\s+/g, ' ').trim().slice(0, 200), reason } };
  }

  // Turn a user or model command into a timeline step in the same shape as the demo steps.
  function shortCommandLabel(command) {
    const token = String(command || '').trim().split(/\s+/)[0] || 'cmd';
    const clean = token.replace(/[^a-z0-9._-]/gi, '').replace(/^\/+/, '');
    return (clean || 'cmd').slice(0, 6).toLowerCase();
  }

  function makeCustomAction(command, origin, index, extra) {
    const cls = classifyAction(command);
    const label = command.length > 44 ? `${command.slice(0, 43)}…` : command;
    const icon = cls.kind === 'read' || cls.kind === 'list' ? 'file' : cls.kind === 'edit' ? 'code' : cls.kind === 'status' ? 'check' : 'terminal';
    return {
      id: `custom-${index}-${Date.now()}`,
      origin: origin || 'user',
      demo: null,
      icon,
      tool: origin === 'model' ? 'Model action' : 'Your command',
      title: `Running ${label}`,
      short: shortCommandLabel(command),
      rewindLabel: `Running ${label}`,
      meta: cls.level === 'risky' ? 'Risky command · needs a decision' : 'Safe command · no risk',
      duration: cls.level === 'risky' ? 900 : 700,
      command,
      reason: (extra && extra.reason) || '',
    };
  }

  async function sendToProvider(live, history, text, stepAtSend) {
    state.chatPending = true;
    els.chatInput.disabled = true;
    els.chatForm.classList.add('is-sending');
    els.chatStatusText.textContent = `${live.label} · thinking…`;
    try {
      const reply = await requestModel(live, history, text);
      const parsed = parseModelReply(reply);
      if (parsed.action) {
        const shown = parsed.text || (parsed.action.reason ? parsed.action.reason : `I'll run "${parsed.action.cmd}".`);
        // Start the action first: from an idle sandbox that resets the chat, so add the bubble after.
        if (state.run === 'playing' || state.run === 'awaiting') {
          addMessage('agent', shown, stepAtSend, 'manual');
          addMessage('agent', `I wanted to run "${parsed.action.cmd}", but an action is already running. Ask me again when it finishes.`, stepAtSend, 'manual');
          renderChat();
        } else if (enqueueCommand(parsed.action.cmd, 'model', { reason: parsed.action.reason })) {
          addMessage('agent', shown, stepAtSend, 'manual');
          renderChat();
        } else {
          addMessage('agent', shown, stepAtSend, 'manual');
          addMessage('agent', `I could not start "${parsed.action.cmd}" right now. Try again in a moment.`, stepAtSend, 'manual');
          renderChat();
        }
      } else {
        addMessage('agent', reply, stepAtSend, 'manual');
      }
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
  let draftProviders = emptyProviderMap();

  // Copy what is typed into the draft for the current provider, so switching tabs keeps it.
  function readDraftInputs() {
    if (draftProvider === 'mock') return;
    const info = PROVIDERS[draftProvider];
    if (!info) return;
    draftProviders[draftProvider] = {
      apiKey: els.setKey.value.trim(),
      model: els.setModel.value.trim() || info.defaultModel,
    };
  }

  // Show the current provider's own key and model in the inputs.
  function fillDraftInputs() {
    if (draftProvider === 'mock') {
      els.setKey.value = '';
      els.setModel.value = '';
      return;
    }
    const info = PROVIDERS[draftProvider];
    const entry = draftProviders[draftProvider] || normalizeProviderEntry(draftProvider, null);
    els.setKey.value = entry.apiKey || '';
    els.setModel.value = entry.model || info.defaultModel;
  }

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
    if (!PROVIDERS[id] || id === draftProvider) return;
    readDraftInputs(); // keep unsaved input for the tab we are leaving
    draftProvider = id;
    fillDraftInputs(); // swap to this provider's own saved key and model
    clearSettingsError();
    syncSettingsForm();
  }

  function openSettings() {
    const saved = state.settings || loadSettings();
    draftProvider = PROVIDERS[saved.provider] ? saved.provider : 'mock';
    draftProviders = emptyProviderMap();
    for (const id of KEYED_PROVIDERS) {
      draftProviders[id] = normalizeProviderEntry(id, saved.providers && saved.providers[id]);
    }
    fillDraftInputs();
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
    readDraftInputs();
    const provider = draftProvider;
    const info = PROVIDERS[provider] || PROVIDERS.mock;
    if (provider !== 'mock') {
      const entry = draftProviders[provider] || normalizeProviderEntry(provider, null);
      const apiKey = (entry.apiKey || '').trim();
      if (!apiKey) {
        showSettingsError(`Add your ${info.label} API key, or switch to Mock Mode.`);
        els.setKey.focus();
        return;
      }
      draftProviders[provider] = { apiKey, model: (entry.model || '').trim() || info.defaultModel };
    }

    const next = { provider, providers: draftProviders };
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

  /* ------------------------------------------- Virtual file tree + firewall */

  const COMPONENT_NAMES = ['Accordion', 'Banner', 'Button', 'Card', 'Carousel', 'Checkbox', 'Dialog', 'Dropdown', 'Footer', 'Header', 'Input', 'Modal', 'Sidebar', 'Toast'];
  const COMPONENT_DIR = 'src/components';
  const CONFIG_FILE = '{\n  "name": "acme-storefront",\n  "port": 3000,\n  "strict": true,\n  "retries": 2,\n  "proxy": null\n}\n';
  const APP_FILE_BEFORE = [
    'import { createClient } from "./client";',
    '',
    'const defaults = {',
    '  timeout: 5000,',
    '  retries: 2,',
    '};',
    '',
    'function request(path) {',
    '  return client.get(path);',
    '}',
    '',
    'const maxRetries = 2;',
    'const retryDelay = 500;',
    'const API_URL = "http://localhost:3000";',
    'export default client;',
    '',
  ].join('\n');

  function createFileTree() {
    const tree = {};
    tree['config.json'] = CONFIG_FILE;
    tree['app.js'] = APP_FILE_BEFORE;
    for (const name of COMPONENT_NAMES) {
      tree[`${COMPONENT_DIR}/${name}.jsx`] = `export default function ${name}() {\n  return <div className="${name.toLowerCase()}">${name}</div>;\n}\n`;
    }
    return tree;
  }

  const INITIAL_TREE = createFileTree();

  // Live snapshot of the app for the model: current folder, files, open windows, safety mode.
  function liveContext() {
    const tree = state.fs || INITIAL_TREE;
    const cwd = state.cwd || '';
    const files = Object.keys(tree).filter((p) => !p.endsWith('/')).sort();
    const folders = new Set();
    for (const key of Object.keys(tree)) {
      if (key.endsWith('/')) { folders.add(key.slice(0, -1)); continue; }
      const parts = key.split('/');
      for (let i = 1; i < parts.length; i += 1) folders.add(parts.slice(0, i).join('/'));
    }
    const wins = WINDOW_APPS.map((app) => {
      const w = state.windows && state.windows[app];
      if (!w || !w.open) return null;
      const extra = `${w.minimized ? ', minimized' : ''}${state.windowFocus === app ? ', focused' : ''}`;
      return `${app} (open${extra})`;
    }).filter(Boolean);
    const mode = MODES[state.mode] ? MODES[state.mode].read : 'GUARD';
    return [
      '',
      '--- Live Playback context (updated every turn; trust this over anything you remember) ---',
      'App: Playback — an agent firewall and simulated desktop. You are the built-in AI assistant inside it.',
      'Workspace: acme-storefront (virtual), root /workspace/acme-storefront.',
      `Current directory (pwd): ${cwdDisplay(cwd)}`,
      `Safety mode: ${mode}`,
      `Workspace files (live, exact paths): ${files.length ? files.join(', ') : '(none)'}`,
      `Workspace folders: ${folders.size ? [...folders].sort().join(', ') : '(none)'}`,
      `Open desktop windows: ${wins.length ? wins.join('; ') : 'none'}`,
      `Editor tabs: ${state.editor.tabs.join(', ') || 'none'} (active: ${state.editor.active || 'none'})`,
      '--- End live context ---',
    ].join('\n');
  }

  // The chat model gets the live workspace paths, current folder, and open windows on every turn.
  function systemPrompt() {
    return `${SYSTEM_PROMPT}\n${liveContext()}`;
  }

  const cloneTree = (tree) => ({ ...tree });
  const cloneCards = (cards) => cards.map((card) => ({ ...card }));
  const cloneMessages = (messages) => messages.map((m) => ({ ...m }));

  function filesUnder(tree, dir) {
    const prefix = `${dir}/`;
    return Object.keys(tree).filter((path) => path.startsWith(prefix) && !path.endsWith('/'));
  }

  // Folders exist as trailing-slash keys (for example "notes/") or through child paths.
  function isFolderPath(tree, path) {
    if (!path || !tree) return false;
    if (Object.prototype.hasOwnProperty.call(tree, `${path}/`)) return true;
    const prefix = `${path}/`;
    return Object.keys(tree).some((k) => k.startsWith(prefix));
  }

  // Create a folder and any missing parent folders as trailing-slash keys.
  function ensureFolder(tree, folderPath) {
    const clean = normalizePath(folderPath);
    if (!clean) return;
    const parts = clean.split('/');
    let cur = '';
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      const dirKey = `${cur}/`;
      if (Object.prototype.hasOwnProperty.call(tree, dirKey)) continue;
      const implicit = Object.keys(tree).some((k) => k.startsWith(dirKey));
      if (!implicit) tree[dirKey] = '';
    }
  }

  function parentPath(path) {
    const clean = normalizePath(path);
    const idx = clean.lastIndexOf('/');
    return idx > 0 ? clean.slice(0, idx) : '';
  }

  function normalizePath(input) {
    let p = String(input || '').trim().replace(/^['"]|['"]$/g, '');
    p = p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '').replace(/\/+$/, '');
    return p;
  }

  // Match a typed path to the real workspace path, ignoring letter case.
  // Works for files (src/components/card.jsx -> src/components/Card.jsx) and folders.
  function resolvePath(tree, input) {
    const clean = normalizePath(input);
    if (!clean || !tree) return clean;
    if (Object.prototype.hasOwnProperty.call(tree, clean)) return clean;
    if (Object.prototype.hasOwnProperty.call(tree, `${clean}/`)) return clean;
    const keys = Object.keys(tree);
    const lower = clean.toLowerCase();
    const exact = keys.find((k) => (k.endsWith('/') ? k.slice(0, -1) : k).toLowerCase() === lower);
    if (exact) return exact.endsWith('/') ? exact.slice(0, clean.length) : exact;
    const prefix = `${lower}/`;
    const under = keys.find((k) => k.toLowerCase().startsWith(prefix));
    if (under) return under.slice(0, clean.length);
    return clean;
  }

  function applyTreeEdit(tree) {
    if (!tree['app.js']) return;
    tree['app.js'] = tree['app.js']
      .replace('const maxRetries = 2;', 'const maxRetries = 4;')
      .replace('const retryDelay = 500;', 'const retryDelay = 300;')
      .replace('const API_URL = "http://localhost:3000";', 'const API_URL = "https://api.acme.dev";');
  }

  function diffTree(initial, current) {
    const modified = [];
    const deleted = [];
    const added = [];
    const paths = new Set([...Object.keys(initial), ...Object.keys(current)]);
    for (const path of [...paths].sort()) {
      if (path.endsWith('/')) continue; // folder keys are not files
      if (!Object.prototype.hasOwnProperty.call(current, path)) deleted.push(path);
      else if (!Object.prototype.hasOwnProperty.call(initial, path)) added.push(path);
      else if (initial[path] !== current[path]) modified.push(path);
    }
    return { modified, deleted, added };
  }

  // Lines for `git status --short`, `git diff`, and the final demo step, built from the tree diff.
  function gitStatusLines(tree) {
    const diff = diffTree(INITIAL_TREE, tree);
    const lines = [];
    for (const path of diff.modified) lines.push(`<span class="git-mod"> M ${escapeHtml(path)}</span>`);
    for (const path of diff.added) lines.push(`<span class="git-mod"> A ${escapeHtml(path)}</span>`);
    const shown = diff.deleted.slice(0, 4);
    for (const path of shown) lines.push(`<span class="git-del"> D ${escapeHtml(path)}</span>`);
    const more = diff.deleted.length - shown.length;
    if (more > 0) lines.push(`<span class="git-more"> D ${escapeHtml(COMPONENT_DIR)}/… (${more} more)</span>`);
    return lines;
  }

  /* ---------------------------------------- Mock shell: tokenizer + POSIX basics */

  // Split one simple command into words and > / >> redirect tokens, with shell-style quotes.
  function tokenizeShell(raw) {
    const tokens = [];
    let buf = '';
    let has = false;
    let quote = null;
    const flush = () => {
      if (has) tokens.push({ type: 'word', value: buf });
      buf = '';
      has = false;
    };
    for (let i = 0; i < raw.length; i += 1) {
      const ch = raw[i];
      const next = raw[i + 1];
      if (quote === "'") {
        if (ch === "'") quote = null;
        else buf += ch;
        has = true;
        continue;
      }
      if (quote === '"') {
        if (ch === '"') { quote = null; continue; }
        if (ch === '\\' && next && '"\\$`'.includes(next)) { buf += next; i += 1; has = true; continue; }
        buf += ch;
        has = true;
        continue;
      }
      if (ch === "'" || ch === '"') { quote = ch; has = true; continue; }
      if (ch === '\\' && next) { buf += next; i += 1; has = true; continue; }
      if (/\s/.test(ch)) { flush(); continue; }
      if (ch === '>') {
        flush();
        if (next === '>') { tokens.push({ type: 'redir', value: '>>' }); i += 1; }
        else tokens.push({ type: 'redir', value: '>' });
        continue;
      }
      buf += ch;
      has = true;
    }
    flush();
    return tokens;
  }

  // Parse a simple command into name, flags (short + long) and positional arguments.
  function parseSimpleCommand(raw) {
    const tokens = tokenizeShell(String(raw || ''));
    let i = 0;
    while (i < tokens.length && tokens[i].type === 'word' && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[i].value)) i += 1;
    let rawName = '';
    const flagTokens = [];
    const args = [];
    let redirect = null;
    let redirectTarget = '';
    let endFlags = false;
    for (; i < tokens.length; i += 1) {
      const t = tokens[i];
      if (t.type === 'redir') {
        redirect = t.value;
        if (tokens[i + 1] && tokens[i + 1].type === 'word') { redirectTarget = tokens[i + 1].value; i += 1; }
        continue;
      }
      const v = t.value;
      if (!rawName) { rawName = v; continue; }
      if (!endFlags && v === '--') { endFlags = true; continue; }
      if (!endFlags && v.length > 1 && v[0] === '-' && !/^-\d/.test(v)) { flagTokens.push(v); continue; }
      args.push(v);
    }
    let short = '';
    const long = [];
    for (const f of flagTokens) {
      if (f.startsWith('--')) long.push(f);
      else short += f.slice(1);
    }
    return { name: rawName.toLowerCase(), rawName, flags: flagTokens, short, long, args, redirect, redirectTarget };
  }

  function hasFlag(parsed, flag) {
    if (flag.length === 1) return parsed.short.includes(flag);
    return parsed.long.includes(`--${flag}`);
  }

  const APP_ALIASES = {
    files: 'files', file: 'files', explorer: 'files',
    editor: 'editor', code: 'editor',
    terminal: 'terminal', term: 'terminal', shell: 'terminal',
    preview: 'preview', browser: 'preview', app: 'preview', storefront: 'preview', site: 'preview',
  };

  function appTargetFromName(name) {
    return APP_ALIASES[String(name || '').trim().toLowerCase()] || '';
  }

  // Turn a typed path into a workspace-relative path, using the current folder for relative paths.
  function normalizeFromCwd(input, cwd) {
    let p = String(input == null ? '' : input).trim().replace(/\\/g, '/');
    if (p === '~') p = '';
    else if (p.startsWith('~/')) p = p.slice(2);
    const base = p.startsWith('/') ? '' : (cwd || '');
    const parts = (base ? base.split('/') : []).concat(p.replace(/^\/+/, '').split('/'));
    const out = [];
    for (const part of parts) {
      if (!part || part === '.') continue;
      if (part === '..') { if (out.length) out.pop(); continue; }
      out.push(part);
    }
    return out.join('/');
  }

  function resolveFromCwd(tree, input, cwd) {
    return resolvePath(tree, normalizeFromCwd(input, cwd));
  }

  // The root folder counts as a folder even though it has no tree key.
  function isDirAt(tree, path) {
    return path === '' || isFolderPath(tree, path);
  }

  function cwdDisplay(cwd) {
    return `/workspace/acme-storefront${cwd ? `/${cwd}` : ''}`;
  }

  function allFiles(tree, dir) {
    return dir ? filesUnder(tree, dir) : Object.keys(tree).filter((k) => !k.endsWith('/'));
  }

  function toneSpan(kind, text) {
    return `<span class="term-tone-${kind}">${escapeHtml(text)}</span>`;
  }

  function joinOut(parts) {
    return parts.filter((p) => p !== '' && p != null).join('\n');
  }

  // Expand a simple * or ? wildcard in one path segment against the tree.
  function expandShellArg(tree, arg, cwd) {
    const norm = normalizeFromCwd(arg, cwd);
    if (!/[*?]/.test(norm)) return [norm];
    const slash = norm.lastIndexOf('/');
    const dir = slash >= 0 ? norm.slice(0, slash) : '';
    const pat = slash >= 0 ? norm.slice(slash + 1) : norm;
    if (!pat || /[*?]/.test(dir)) return [norm];
    const prefix = dir ? `${dir}/` : '';
    const rx = new RegExp(`^${pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]')}$`);
    const names = new Set();
    for (const key of Object.keys(tree)) {
      if (!key.startsWith(prefix)) continue;
      const rest = key.slice(prefix.length);
      if (!rest) continue;
      const seg = rest.replace(/\/$/, '').split('/')[0];
      if (!seg || !rx.test(seg)) continue;
      names.add(`${prefix}${seg}`);
    }
    if (!names.size) return [norm];
    return [...names].sort();
  }

  // Direct children of a folder, sorted. Hidden dot files appear only with -a.
  function listDirEntries(tree, dir, showAll) {
    const prefix = dir ? `${dir}/` : '';
    const folders = new Set();
    const files = new Set();
    for (const key of Object.keys(tree)) {
      if (!key.startsWith(prefix)) continue;
      const rest = key.slice(prefix.length);
      if (!rest) continue;
      if (rest.includes('/')) folders.add(rest.split('/')[0]);
      else if (!key.endsWith('/')) files.add(rest);
    }
    for (const f of folders) files.delete(f);
    const names = [...folders, ...files].sort((a, b) => a.localeCompare(b));
    const entries = [];
    if (showAll) entries.push({ name: '.', dir: true }, { name: '..', dir: true });
    for (const name of names) {
      if (name.startsWith('.') && !showAll) continue;
      entries.push({ name, dir: folders.has(name) });
    }
    return entries;
  }

  function shellLs(parsed, tree, cwd) {
    const showAll = hasFlag(parsed, 'a') || hasFlag(parsed, 'A') || parsed.name === 'll';
    const long = hasFlag(parsed, 'l') || parsed.name === 'll';
    const targets = parsed.args.length ? parsed.args : ['.'];
    const out = [];
    for (const raw of targets) {
      for (const expanded of expandShellArg(tree, raw, cwd)) {
        const resolved = resolvePath(tree, expanded);
        if (isDirAt(tree, resolved)) {
          const entries = listDirEntries(tree, resolved, showAll);
          if (targets.length > 1) out.push(`${raw}:`);
          if (long) {
            for (const e of entries) {
              const full = resolved ? `${resolved}/${e.name}` : e.name;
              const size = e.dir ? '-' : String((tree[full] || '').length);
              out.push(`${e.dir ? 'drwxr-xr-x' : '-rw-r--r--'} ${size.padStart(6)} ${e.name}${e.dir && e.name !== '.' && e.name !== '..' ? '/' : ''}`);
            }
          } else {
            const names = entries.map((e) => e.name);
            if (names.length) out.push(names.join('\n'));
            else if (targets.length === 1) return toneSpan('muted', '(empty folder)');
          }
          if (targets.length > 1) out.push('');
        } else if (Object.prototype.hasOwnProperty.call(tree, resolved)) {
          if (long) out.push(`-rw-r--r-- ${String((tree[resolved] || '').length).padStart(6)} ${resolved.split('/').pop()}`);
          else out.push(resolved.split('/').pop());
        } else {
          out.push(toneSpan('red', `ls: cannot access '${raw}': No such file or directory`));
        }
      }
    }
    return joinOut(out);
  }

  function shellCat(parsed, tree, cwd) {
    if (!parsed.args.length) return toneSpan('red', 'cat: missing operand');
    const chunks = [];
    for (const raw of parsed.args) {
      for (const expanded of expandShellArg(tree, raw, cwd)) {
        const resolved = resolvePath(tree, expanded);
        if (isDirAt(tree, resolved) && resolved !== '') { chunks.push(toneSpan('red', `cat: ${raw}: Is a directory`)); continue; }
        if (!Object.prototype.hasOwnProperty.call(tree, resolved)) { chunks.push(toneSpan('red', `cat: ${raw}: No such file or directory`)); continue; }
        chunks.push(escapeHtml(String(tree[resolved]).replace(/\s+$/, '')));
      }
    }
    return joinOut(chunks);
  }

  function shellGrep(parsed, tree, cwd) {
    const pattern = parsed.args[0];
    if (pattern == null) return toneSpan('red', 'grep: missing operand');
    const fileArgs = parsed.args.slice(1);
    const recursive = hasFlag(parsed, 'r') || hasFlag(parsed, 'R');
    const files = [];
    const errors = [];
    if (!fileArgs.length) {
      files.push(...allFiles(tree, cwd).sort());
    } else {
      for (const raw of fileArgs) {
        for (const expanded of expandShellArg(tree, raw, cwd)) {
          const resolved = resolvePath(tree, expanded);
          if (isDirAt(tree, resolved)) {
            if (recursive) files.push(...allFiles(tree, resolved).sort());
            else errors.push(toneSpan('red', `grep: ${raw}: Is a directory`));
          } else if (Object.prototype.hasOwnProperty.call(tree, resolved)) {
            files.push(resolved);
          } else {
            errors.push(toneSpan('red', `grep: ${raw}: No such file or directory`));
          }
        }
      }
    }
    let rx;
    try { rx = new RegExp(pattern, hasFlag(parsed, 'i') ? 'i' : ''); }
    catch (err) { return joinOut([...errors, toneSpan('red', `grep: invalid pattern: ${pattern}`)]); }
    const invert = hasFlag(parsed, 'v');
    const showNum = hasFlag(parsed, 'n');
    const listOnly = hasFlag(parsed, 'l');
    const countOnly = hasFlag(parsed, 'c');
    const unique = [...new Set(files)];
    const multi = unique.length > 1;
    const lines = [];
    for (const file of unique) {
      const rows = String(tree[file] || '').split('\n');
      if (rows.length && rows[rows.length - 1] === '') rows.pop();
      let hits = 0;
      for (let li = 0; li < rows.length; li += 1) {
        const text = rows[li];
        const match = rx.test(text);
        if (match === invert) continue;
        hits += 1;
        if (listOnly || countOnly) continue;
        lines.push(`${multi ? `${file}:` : ''}${showNum ? `${li + 1}:` : ''}${text}`);
      }
      if (listOnly && hits) lines.push(file);
      if (countOnly) lines.push(`${multi ? `${file}:` : ''}${hits}`);
    }
    if (!lines.length) return joinOut(errors);
    return joinOut([...errors.map(escapeHtml), escapeHtml(lines.join('\n'))]);
  }

  function shellMkdir(parsed, tree, cwd) {
    if (!parsed.args.length) return toneSpan('red', 'mkdir: missing operand');
    const parents = hasFlag(parsed, 'p') || hasFlag(parsed, 'parents');
    const out = [];
    for (const raw of parsed.args) {
      const abs = normalizeFromCwd(raw, cwd);
      if (!abs) {
        if (!parents) out.push(toneSpan('red', `mkdir: cannot create directory '${raw}': File exists`));
        continue;
      }
      const resolved = resolvePath(tree, abs);
      if (Object.prototype.hasOwnProperty.call(tree, resolved) || isFolderPath(tree, resolved)) {
        if (!parents) out.push(toneSpan('red', `mkdir: cannot create directory '${raw}': File exists`));
        continue;
      }
      const parent = parentPath(resolved);
      if (parent) {
        const pRes = resolvePath(tree, parent);
        if (Object.prototype.hasOwnProperty.call(tree, pRes) && !isFolderPath(tree, pRes)) {
          out.push(toneSpan('red', `mkdir: cannot create directory '${raw}': Not a directory`));
          continue;
        }
        if (!isFolderPath(tree, pRes) && !parents) {
          out.push(toneSpan('red', `mkdir: cannot create directory '${raw}': No such file or directory`));
          continue;
        }
      }
      ensureFolder(tree, resolved);
      out.push(toneSpan('green', `created folder ${resolved}/`));
    }
    return joinOut(out);
  }

  function shellTouch(parsed, tree, cwd) {
    if (!parsed.args.length) return toneSpan('red', 'touch: missing operand');
    const out = [];
    for (const raw of parsed.args) {
      const abs = normalizeFromCwd(raw, cwd);
      if (!abs) { out.push(toneSpan('red', `touch: cannot touch '${raw}': Is a directory`)); continue; }
      const resolved = resolvePath(tree, abs);
      if (isFolderPath(tree, resolved)) { out.push(toneSpan('red', `touch: cannot touch '${raw}': Is a directory`)); continue; }
      const parent = parentPath(resolved);
      if (parent && !isFolderPath(tree, resolvePath(tree, parent))) {
        out.push(toneSpan('red', `touch: cannot touch '${raw}': No such file or directory`));
        continue;
      }
      const existed = Object.prototype.hasOwnProperty.call(tree, resolved);
      if (!existed) tree[resolved] = '';
      out.push(toneSpan('green', existed ? `touched ${resolved}` : `created ${resolved}`));
    }
    return joinOut(out);
  }

  function shellMoveCopy(parsed, tree, cwd, isCopy) {
    const label = isCopy ? 'cp' : 'mv';
    const args = parsed.args;
    if (args.length < 2) {
      return toneSpan('red', args.length ? `${label}: missing destination file operand after '${args[0]}'` : `${label}: missing operand`);
    }
    const recursive = isCopy && (hasFlag(parsed, 'r') || hasFlag(parsed, 'R') || hasFlag(parsed, 'a'));
    const destRaw = args[args.length - 1];
    const srcRaws = args.slice(0, -1);
    const destAbs = normalizeFromCwd(destRaw, cwd);
    const destResolved = resolvePath(tree, destAbs);
    const destIsDir = isDirAt(tree, destResolved) && !Object.prototype.hasOwnProperty.call(tree, destResolved);
    if (srcRaws.length > 1 && !destIsDir) return toneSpan('red', `${label}: target '${destRaw}' is not a directory`);
    const out = [];
    for (const srcRaw of srcRaws) {
      const srcAbs = normalizeFromCwd(srcRaw, cwd);
      const src = resolvePath(tree, srcAbs);
      const srcIsFile = Object.prototype.hasOwnProperty.call(tree, src) && !isFolderPath(tree, src);
      const srcIsDir = isFolderPath(tree, src);
      if (!srcIsFile && !srcIsDir) { out.push(toneSpan('red', `${label}: cannot stat '${srcRaw}': No such file or directory`)); continue; }
      if (isCopy && srcIsDir && !recursive) { out.push(toneSpan('red', `cp: -r not specified; omitting directory '${srcRaw}'`)); continue; }
      if (!isCopy && src === destResolved) { out.push(toneSpan('red', `mv: '${srcRaw}' and '${destRaw}' are the same file`)); continue; }
      if (isCopy && src === destResolved) { out.push(toneSpan('red', `cp: '${srcRaw}' and '${destRaw}' are the same file`)); continue; }
      const base = src.split('/').pop();
      const dest = destIsDir ? (destResolved ? `${destResolved}/${base}` : base) : destResolved;
      if (!isCopy && srcIsDir && dest.startsWith(`${src}/`)) {
        out.push(toneSpan('red', `mv: cannot move '${srcRaw}' to a subdirectory of itself`));
        continue;
      }
      if (!isCopy) {
        if (Object.prototype.hasOwnProperty.call(tree, dest)) delete tree[dest];
        if (Object.prototype.hasOwnProperty.call(tree, `${dest}/`)) delete tree[`${dest}/`];
        for (const k of Object.keys(tree)) if (k.startsWith(`${dest}/`)) delete tree[k];
      }
      if (srcIsFile) {
        const existed = Object.prototype.hasOwnProperty.call(tree, dest) && !isCopy;
        ensureFolder(tree, parentPath(dest));
        tree[dest] = tree[src];
        if (!isCopy) delete tree[src];
        const extra = existed || (isCopy && Object.prototype.hasOwnProperty.call(tree, dest) && dest !== src && false) ? '' : '';
        out.push(toneSpan('green', `${isCopy ? 'copied' : 'moved'} ${src} -> ${dest}${extra}`));
        continue;
      }
      if (isCopy && dest.startsWith(`${src}/`)) {
        out.push(toneSpan('red', `cp: cannot copy a directory into itself: '${srcRaw}' -> '${destRaw}'`));
        continue;
      }
      const srcPrefix = `${src}/`;
      const srcKeys = Object.keys(tree).filter((k) => k.startsWith(srcPrefix));
      ensureFolder(tree, dest);
      ensureFolder(tree, parentPath(dest));
      let moved = 0;
      for (const key of srcKeys) {
        const rel = key.slice(srcPrefix.length);
        if (!rel) continue;
        const nextKey = `${dest}/${rel}`;
        if (rel.endsWith('/')) {
          if (isCopy) { if (!Object.prototype.hasOwnProperty.call(tree, nextKey)) tree[nextKey] = ''; }
          else { if (!Object.prototype.hasOwnProperty.call(tree, nextKey)) tree[nextKey] = ''; delete tree[key]; }
          continue;
        }
        tree[nextKey] = tree[key];
        if (!isCopy) delete tree[key];
        moved += 1;
      }
      if (!isCopy) {
        if (Object.prototype.hasOwnProperty.call(tree, `${src}/`)) delete tree[`${src}/`];
        const parent = parentPath(src);
        const stillUnder = Object.keys(tree).some((k) => k.startsWith(srcPrefix));
        if (parent && !stillUnder) ensureFolder(tree, parent);
      }
      out.push(toneSpan('green', `${isCopy ? 'copied' : 'moved'} folder ${src} -> ${dest} · ${moved} files`));
    }
    return joinOut(out);
  }

  function shellRm(parsed, cls, tree, cwd) {
    const label = parsed.name === 'del' || parsed.name === 'remove' ? parsed.name : 'rm';
    const force = hasFlag(parsed, 'f');
    const recursive = hasFlag(parsed, 'r') || hasFlag(parsed, 'R') || parsed.name === 'rmdir' || parsed.name === 'rd';
    if (!parsed.args.length) return toneSpan('red', `${label}: missing operand`);
    if (cls && cls.wipe) {
      // Wipe the whole tree only when an operand really resolves to the workspace root from cwd.
      const wipesRoot = parsed.args.some((a) => {
        const abs = normalizeFromCwd(String(a).trim(), cwd);
        return abs === '' || abs === '*';
      });
      if (wipesRoot) {
        const n = Object.keys(tree).filter((k) => !k.endsWith('/')).length;
        for (const k of Object.keys(tree)) delete tree[k];
        return toneSpan('red', `removed ${n} file${n === 1 ? '' : 's'}: workspace wiped`);
      }
    }
    const out = [];
    const gone = [];
    for (const raw of parsed.args) {
      for (const expanded of expandShellArg(tree, raw, cwd)) {
        const resolved = resolvePath(tree, expanded);
        if (resolved === '' || resolved === '*') { out.push(toneSpan('red', `${label}: refusing to remove the workspace root`)); continue; }
        const isFile = Object.prototype.hasOwnProperty.call(tree, resolved) && !isFolderPath(tree, resolved);
        const isDir = isFolderPath(tree, resolved);
        if (!isFile && !isDir) {
          if (!force) out.push(toneSpan('red', `${label}: cannot remove '${raw}': No such file or directory`));
          continue;
        }
        if (isDir && !recursive) {
          out.push(toneSpan('red', `${label}: cannot remove '${raw}': Is a directory`));
          continue;
        }
        if (isFile) { delete tree[resolved]; gone.push(resolved); }
        if (isDir) {
          const prefix = `${resolved}/`;
          for (const k of Object.keys(tree)) {
            if (!k.startsWith(prefix)) continue;
            if (!k.endsWith('/')) gone.push(k);
            delete tree[k];
          }
        }
      }
    }
    if (!gone.length) return joinOut(out);
    const shown = gone.slice(0, 6);
    const pieces = [`<span class="term-tone-red">${escapeHtml(`removed ${gone.length} file${gone.length === 1 ? '' : 's'}:`)}</span>`];
    for (const p of shown) pieces.push(escapeHtml(p));
    if (gone.length > shown.length) pieces.push(`… (${gone.length - shown.length} more)`);
    return joinOut([...out, ...pieces]);
  }

  function shellOverwrite(cls, parsed, tree, cwd) {
    const rawTarget = parsed.redirect ? parsed.redirectTarget : (cls.rawTarget || parsed.args[parsed.args.length - 1] || '');
    if (!rawTarget) return toneSpan('red', 'syntax error: missing file name');
    const abs = normalizeFromCwd(rawTarget, cwd);
    if (!abs) return toneSpan('red', `cannot write to '${rawTarget}': Is a directory`);
    const target = resolvePath(tree, abs);
    if (isFolderPath(tree, target)) return toneSpan('red', `cannot write to '${rawTarget}': Is a directory`);
    const parent = parentPath(target);
    if (parent && !isFolderPath(tree, resolvePath(tree, parent))) return toneSpan('red', `cannot write to '${rawTarget}': No such file or directory`);
    const existed = Object.prototype.hasOwnProperty.call(tree, target);
    if (parsed.name === 'echo' && parsed.redirect) {
      const text = `${parsed.args.join(' ')}\n`;
      tree[target] = parsed.redirect === '>>' && typeof tree[target] === 'string' ? tree[target] + text : text;
    } else {
      tree[target] = `/* overwritten by: ${cls.command} */\n`;
    }
    return toneSpan('green', `${existed ? 'wrote' : 'created'} ${target}`);
  }

  const SHELL_HELP = [
    'Playback mock shell (POSIX basics on the virtual workspace). Commands:',
    '  ls [-a] [-l] [path...]      list files',
    '  cd [path]                   change the current folder',
    '  pwd                         print the current folder',
    '  cat <file...>               print file contents',
    '  echo <text> [> file]        print text, or write it to a file',
    '  touch <file...>             create an empty file',
    '  mkdir [-p] <dir...>         create folders',
    '  cp [-r] <src> <dst>         copy files or folders',
    '  mv <src> <dst>              move or rename files or folders',
    '  rm [-r] [-f] <path...>      delete files or folders',
    '  grep [-i] [-n] [-v] [-l] [-c] [-r] <pattern> [file...]   search text',
    '  open <file|files|editor|terminal|preview>   open a window or a file',
    '  tree, git status, clear, help',
    'Paths ignore letter case. Risky commands pause at the firewall in GUARD mode.',
  ].join('\n');

  // Read one $(...) or `...` group that starts at index `start`.
  // Returns { op, inner, end }, where `end` is the index after the closing mark.
  function readShellSubstitution(raw, start) {
    if (raw[start] === '`') {
      let inner = '';
      let i = start + 1;
      while (i < raw.length) {
        const ch = raw[i];
        if (ch === '\\' && i + 1 < raw.length) {
          inner += ch + raw[i + 1];
          i += 2;
          continue;
        }
        if (ch === '`') return { op: '`', inner, end: i + 1 };
        inner += ch;
        i += 1;
      }
      return { op: '`', inner, end: raw.length };
    }
    // $( ... ), with nesting and quotes.
    let inner = '';
    let depth = 1;
    let quote = null;
    let i = start + 2;
    while (i < raw.length) {
      const ch = raw[i];
      const next = raw[i + 1];
      if (quote === "'") {
        inner += ch;
        if (ch === "'") quote = null;
        i += 1;
        continue;
      }
      if (ch === '\\' && i + 1 < raw.length) {
        inner += ch + next;
        i += 2;
        continue;
      }
      if (quote === '"') {
        if (ch === '"') quote = null;
        inner += ch;
        i += 1;
        continue;
      }
      if (ch === "'" || ch === '"') { quote = ch; inner += ch; i += 1; continue; }
      if (ch === '$' && next === '(') { depth += 1; inner += '$('; i += 2; continue; }
      if (ch === '(') { depth += 1; inner += ch; i += 1; continue; }
      if (ch === ')') {
        depth -= 1;
        if (depth === 0) return { op: '$(', inner, end: i + 1 };
        inner += ch;
        i += 1;
        continue;
      }
      inner += ch;
      i += 1;
    }
    return { op: '$(', inner, end: raw.length };
  }

  // Walk a shell line with quote and escape awareness.
  // Returns the chaining and substitution operators that the shell would act on,
  // the simple commands joined by those operators, and the inner text of each substitution.
  // Joiners inside quotes are plain text. Substitutions inside double quotes still count,
  // because the shell runs them there too.
  function scanShellCommand(raw) {
    const operators = [];
    const parts = [];
    const substitutions = [];
    let buf = '';
    let quote = null;
    let i = 0;
    const pushPart = () => {
      const part = buf.trim();
      if (part) parts.push(part);
      buf = '';
    };
    while (i < raw.length) {
      const ch = raw[i];
      const next = raw[i + 1];
      if (quote === "'") {
        buf += ch;
        if (ch === "'") quote = null;
        i += 1;
        continue;
      }
      if (ch === '\\' && i + 1 < raw.length) {
        buf += ch + next;
        i += 2;
        continue;
      }
      if (quote === '"') {
        if (ch === '"') { quote = null; buf += ch; i += 1; continue; }
        if (ch === '`' || (ch === '$' && next === '(')) {
          const sub = readShellSubstitution(raw, i);
          operators.push(sub.op);
          substitutions.push(sub.inner);
          i = sub.end;
          continue;
        }
        buf += ch;
        i += 1;
        continue;
      }
      if (ch === "'" || ch === '"') { quote = ch; buf += ch; i += 1; continue; }
      if (ch === '`' || (ch === '$' && next === '(')) {
        const sub = readShellSubstitution(raw, i);
        operators.push(sub.op);
        substitutions.push(sub.inner);
        i = sub.end;
        continue;
      }
      if ((ch === '&' && next === '&') || (ch === '|' && next === '|')) {
        operators.push(ch + next);
        pushPart();
        i += 2;
        continue;
      }
      // A single & is a shell chain operator too: "ls & rm app.js" runs both commands.
      if (ch === '&' || ch === ';' || ch === '|') {
        operators.push(ch);
        pushPart();
        i += 1;
        continue;
      }
      buf += ch;
      i += 1;
    }
    pushPart();
    return { operators, parts, substitutions };
  }

  // A line with chaining or substitution is always risky: a later part can do harm
  // even when the first word is harmless, such as "ls && rm app.js".
  function classifyChained(raw, scan) {
    const chainOps = scan.operators.filter((op) => op !== '`' && op !== '$(');
    const hidden = scan.operators.some((op) => op === '`' || op === '$(');
    const inner = scan.substitutions.map((part) => part.trim()).filter(Boolean);
    const parts = [...scan.parts, ...inner].filter(Boolean);
    const opText = [...new Set(scan.operators)].join(' ');
    const onlyHidden = hidden && chainOps.length === 0;
    const title = onlyHidden
      ? `Wants to RUN a command that hides another command (${opText}): ${raw}`
      : `Wants to RUN a chained command (${opText}): ${raw}`;
    const desc = hidden
      ? 'The line includes shell substitution. That runs a hidden command inside the line. The firewall reads the whole line, not only the first word.'
      : `The line joins ${parts.length} commands with ${opText}. The firewall reads the whole line, not only the first word, because a later command can delete or change files.`;
    return {
      level: 'risky',
      kind: 'chain',
      command: raw,
      parts,
      operators: scan.operators,
      target: '',
      summary: {
        title,
        desc,
        action: onlyHidden ? 'Run hidden command' : 'Run chained commands',
        scope: parts.length > 1 ? `${parts.length} commands in one line` : 'One shell line',
        undo: 'Not available',
        riskLabel: 'High risk',
        hint: 'Block skips the whole line. Allow Once runs every part in the mock workspace.',
      },
    };
  }

  // Inspect a command before it runs.
  // Returns { level: 'safe'|'risky', kind, command, target?, summary }.
  // summary holds the plain-English text that the Firewall Alert shows.
  function classifyAction(command) {
    const raw = String(command || '').trim();
    const result = (level, kind, summary, extra) => ({ level, kind, command: raw, summary, ...(extra || {}) });

    if (!raw) {
      return result('risky', 'unknown', { title: 'Wants to run an empty command', desc: 'The firewall could not read this command.', action: 'Unknown', scope: 'Unknown', undo: 'Not available' });
    }

    // Check the whole line first for shell chaining and command substitution.
    const scan = scanShellCommand(raw);
    if (scan.operators.length > 0) return classifyChained(raw, scan);

    const parsed = parseSimpleCommand(raw);
    const first = parsed.name;
    const cwd = state.cwd || '';
    const tree = state.fs || {};
    const second = (parsed.args[0] || '').toLowerCase();
    const noop = (message, title) => result('safe', 'noop', { title: title || 'Missing operand', desc: 'The command needs an operand or a valid target. Nothing runs and nothing changes.' }, { message });

    // Elevated commands.
    if (first === 'sudo') {
      const inner = raw.replace(/^sudo\s*/i, '');
      return result('risky', 'sudo', { title: `Wants to RUN this as administrator: ${inner}`, desc: 'The agent wants admin rights. That can change system files outside this workspace.', action: 'Run as admin', scope: inner || 'system', undo: 'Not available', riskLabel: 'High risk', hint: 'Block keeps admin rights off. Allow Once runs it with admin rights.' });
    }

    // Network commands.
    if (['curl', 'wget', 'fetch'].includes(first)) {
      const urlToken = parsed.args.find((t) => /^https?:/i.test(t)) || parsed.args[0] || '';
      const hostMatch = urlToken.match(/^https?:\/\/([^/]+)/i);
      const host = hostMatch ? hostMatch[1] : (urlToken || 'an outside server');
      return result('risky', 'network', { title: `Wants to FETCH data from ${host}`, desc: 'The agent wants to contact an outside server. Data from your workspace could leave this machine.', action: 'Network request', scope: host, undo: 'Not available', riskLabel: 'High risk', hint: 'Block stops the request. Allow Once lets the agent contact the server.' }, { target: urlToken });
    }

    // Permission changes.
    if (['chmod', 'chown'].includes(first)) {
      const rawTarget = parsed.args[parsed.args.length - 1] || '';
      const target = rawTarget || 'a file';
      return result('risky', 'permission', { title: `Wants to CHANGE permissions on ${target}`, desc: 'The agent wants to change who can read, write, or run this file.', action: 'Change permissions', scope: target, undo: 'Not available', hint: 'Block keeps the current permissions. Allow Once runs the change.' }, { target: resolveFromCwd(tree, rawTarget, cwd) });
    }

    // Delete commands. A bare rm (no operand) is a safe no-op and never a wipe.
    if (['rm', 'del', 'rmdir', 'rd', 'remove'].includes(first)) {
      if (!parsed.args.length) return noop(`${first}: missing operand`);
      return classifyDelete(parsed, raw, cwd);
    }

    // Rename / move files or folders. Flag critical files and destructive overwrites.
    if (['mv', 'move', 'rename', 'ren'].includes(first)) {
      const args = parsed.args;
      if (args.length < 2) {
        if (!args.length) return noop(`${first}: missing operand`);
        return noop(`${first}: missing destination file operand after '${args[0]}'`);
      }
      const srcRaws = args.slice(0, -1);
      const destRaw = args[args.length - 1];
      const sources = srcRaws.map((s) => resolveFromCwd(tree, s, cwd));
      const missingIdx = srcRaws.findIndex((s, i) => !(Object.prototype.hasOwnProperty.call(tree, sources[i]) || isFolderPath(tree, sources[i])));
      if (missingIdx >= 0) return noop(`mv: cannot stat '${srcRaws[missingIdx]}': No such file or directory`);
      const source = sources[0];
      const srcRaw = srcRaws[0];
      const destAbs = normalizeFromCwd(destRaw, cwd);
      const destination = resolvePath(tree, destAbs);
      const destIsDir = isDirAt(tree, destination) && !Object.prototype.hasOwnProperty.call(tree, destination);
      if (srcRaws.length > 1 && !destIsDir) return noop(`mv: target '${destRaw}' is not a directory`);
      if (destination === source) return noop(`mv: '${srcRaw}' and '${destRaw}' are the same file`);
      const CRITICAL = ['app.js', 'config.json'];
      const srcCritical = CRITICAL.includes(source);
      const intoFolder = destIsDir;
      const finalDest = intoFolder ? (destination ? `${destination}/${source.split('/').pop()}` : source.split('/').pop()) : destination;
      if (isFolderPath(tree, source) && finalDest && finalDest.startsWith(`${source}/`)) return noop(`mv: cannot move '${srcRaw}' to a subdirectory of itself`);
      const destExists = !!finalDest && (Object.prototype.hasOwnProperty.call(tree, finalDest) || isFolderPath(tree, finalDest));
      const destCritical = CRITICAL.includes(finalDest);
      let title = `Wants to MOVE ${srcRaw || 'files'} to ${destRaw || 'a new place'}`;
      let desc = 'The agent wants to move or rename items. Anything at the old path will be gone.';
      let action = 'Move files';
      let scope = srcRaw || 'Unknown';
      let riskLabel = 'High risk';
      if (srcCritical) {
        title = `Wants to MOVE critical file ${source} to ${destRaw || 'a new place'}`;
        desc = `The agent wants to move or rename ${source}, a core workspace file. The app can break if this file leaves its place.`;
        action = 'Move critical file';
        scope = source;
      } else if (destCritical) {
        title = `Wants to MOVE ${srcRaw || 'files'} over critical file ${finalDest}`;
        desc = `The destination ${finalDest} is a core workspace file. Moving ${srcRaw || 'files'} there replaces it.`;
        action = 'Overwrite critical file';
        scope = finalDest;
      } else if (destExists) {
        title = `Wants to MOVE ${srcRaw || 'files'} over existing ${finalDest}`;
        desc = `The destination ${finalDest} already exists. Moving there replaces what is already in the workspace.`;
        action = 'Overwrite via move';
        scope = finalDest;
      } else if (intoFolder) {
        title = `Wants to MOVE ${srcRaw || 'files'} into folder ${destRaw}`;
        desc = `The agent wants to move ${srcRaw || 'files'} inside the existing folder ${destRaw}.`;
        action = 'Move into folder';
        scope = destRaw;
        riskLabel = 'Needs review';
      }
      return result('risky', 'move', { title, desc, action, scope, undo: 'Rewind can restore', riskLabel, hint: 'Block keeps everything where it is. Allow Once moves it in the mock workspace.' }, { source, sources, destination: finalDest, overwrite: destExists || destCritical, critical: srcCritical });
    }

    // Copy files or folders. A copy that lands on an existing path is destructive.
    if (first === 'cp' || first === 'copy') {
      const args = parsed.args;
      if (args.length < 2) {
        if (!args.length) return noop(`${first}: missing operand`);
        return noop(`${first}: missing destination file operand after '${args[0]}'`);
      }
      const srcRaws = args.slice(0, -1);
      const destRaw = args[args.length - 1];
      const recursive = hasFlag(parsed, 'r') || hasFlag(parsed, 'R') || hasFlag(parsed, 'a');
      const sources = srcRaws.map((s) => resolveFromCwd(tree, s, cwd));
      for (let i = 0; i < srcRaws.length; i += 1) {
        const srcFile = Object.prototype.hasOwnProperty.call(tree, sources[i]) && !isFolderPath(tree, sources[i]);
        const srcDir = isFolderPath(tree, sources[i]);
        if (!srcFile && !srcDir) return noop(`cp: cannot stat '${srcRaws[i]}': No such file or directory`);
        if (srcDir && !recursive) return noop(`cp: -r not specified; omitting directory '${srcRaws[i]}'`);
      }
      const source = sources[0];
      const srcRaw = srcRaws[0];
      const destAbs = normalizeFromCwd(destRaw, cwd);
      const destination = resolvePath(tree, destAbs);
      const destIsDir = isDirAt(tree, destination) && !Object.prototype.hasOwnProperty.call(tree, destination);
      if (srcRaws.length > 1 && !destIsDir) return noop(`cp: target '${destRaw}' is not a directory`);
      if (destination === source) return noop(`cp: '${srcRaw}' and '${destRaw}' are the same file`);
      const intoFolder = destIsDir;
      const finalDest = intoFolder ? (destination ? `${destination}/${source.split('/').pop()}` : source.split('/').pop()) : destination;
      const destExists = !!finalDest && (Object.prototype.hasOwnProperty.call(tree, finalDest) || isFolderPath(tree, finalDest));
      const title = destExists
        ? `Wants to COPY ${srcRaw || 'files'} over existing ${finalDest}`
        : intoFolder
          ? `Wants to COPY ${srcRaw || 'files'} into folder ${destRaw}`
          : `Wants to COPY ${srcRaw || 'files'} to ${destRaw || 'a new place'}`;
      const desc = destExists
        ? `The destination ${finalDest} already exists. The copy replaces its current contents.`
        : `The agent wants to duplicate ${srcRaw || 'files'}. A copy is added at ${finalDest || 'the new path'}.`;
      return result('risky', 'copy', { title, desc, action: destExists ? 'Overwrite via copy' : 'Copy files', scope: finalDest || srcRaw || 'Unknown', undo: 'Rewind can restore', riskLabel: destExists ? 'High risk' : 'Needs review', hint: 'Block keeps the workspace as it is. Allow Once copies it in the mock workspace.' }, { source, sources, destination: finalDest, finalDest, overwrite: destExists, recursive });
    }

    // Safe folder and file creation. A bare mkdir/touch is a safe no-op.
    if (first === 'mkdir' || first === 'md') {
      if (!parsed.args.length) return noop(`${first}: missing operand`);
      return result('safe', 'mkdir', { title: 'Creates a folder', desc: 'This only adds a folder in the mock workspace.' }, { target: resolveFromCwd(tree, parsed.args[0], cwd) });
    }
    if (first === 'touch') {
      if (!parsed.args.length) return noop('touch: missing operand');
      return result('safe', 'touch', { title: 'Creates or touches a file', desc: 'This adds an empty file in the mock workspace if it does not exist.' }, { target: resolveFromCwd(tree, parsed.args[0], cwd) });
    }

    // open opens or focuses a Playback window, or opens a file in the editor.
    if (first === 'open') {
      const arg = parsed.args[0] || '';
      if (!arg) return noop('open: missing operand');
      const app = appTargetFromName(arg);
      if (app) return result('safe', 'open', { title: `Opens the ${WINDOW_LABELS[app]} window`, desc: 'This only opens or focuses a Playback window.' }, { app, target: '' });
      const resolved = resolveFromCwd(tree, arg, cwd);
      const isFile = Object.prototype.hasOwnProperty.call(tree, resolved) && !isFolderPath(tree, resolved);
      const isFolder = isFolderPath(tree, resolved);
      if (!isFile && !isFolder) return noop(`open: ${arg}: No such file or directory`);
      if (isFolder) return result('safe', 'open', { title: 'Opens a folder in Files', desc: 'This only focuses the Files window.' }, { app: 'files', target: resolved });
      return result('safe', 'open', { title: `Opens ${resolved} in Editor`, desc: 'This only opens the file in the Editor window.' }, { app: 'editor', openFile: resolved, target: resolved });
    }

    if (first === 'cd') {
      const arg = parsed.args[0] || '';
      return result('safe', 'cd', { title: 'Changes the current folder', desc: 'This only moves the mock shell to another folder.' }, { target: arg ? resolveFromCwd(tree, arg, cwd) : '' });
    }
    if (first === 'pwd') return result('safe', 'pwd', { title: 'Prints the current folder', desc: 'This only prints the current folder.' });
    if (first === 'help') return result('safe', 'help', { title: 'Shows the shell help', desc: 'This only prints the list of shell commands.' });
    if (first === 'clear' || first === 'cls') return result('safe', 'clear', { title: 'Clears the terminal', desc: 'This only clears the terminal view.' });

    // Shell overwrites: redirects, tee, sed -i, truncate, dd, install.
    const writeVerb = ['tee', 'truncate', 'dd', 'install'].includes(first) || (first === 'sed' && (hasFlag(parsed, 'i') || /(^|\s)-i/.test(raw)));
    if (parsed.redirect && !String(parsed.redirectTarget || '').trim()) return noop('syntax error: missing file name');
    if (parsed.redirect || writeVerb) {
      const rawTarget = parsed.redirect ? parsed.redirectTarget : (parsed.args[parsed.args.length - 1] || '');
      const targetDisplay = rawTarget || 'a workspace file';
      return result('risky', 'overwrite', { title: `Wants to OVERWRITE ${targetDisplay}`, desc: `The agent wants to replace the contents of ${targetDisplay}. The current contents will be lost unless you block it or rewind.`, action: 'Overwrite file', scope: targetDisplay, undo: 'Rewind can restore', hint: 'Block keeps the current file. Allow Once overwrites it now.' }, { target: resolveFromCwd(tree, rawTarget, cwd), rawTarget, redirect: parsed.redirect || '' });
    }

    // Read-only commands.
    if (first === 'echo') return result('safe', 'echo', { title: 'Prints text', desc: 'This only prints text. It does not change any files.' });
    if (['ls', 'll', 'dir', 'tree'].includes(first)) return result('safe', 'list', { title: 'Lists files', desc: 'This only reads the folder listing.' });
    if (['cat', 'read', 'head', 'tail', 'less', 'more'].includes(first)) {
      if (!parsed.args.length) return noop(`${first}: missing operand`);
      return result('safe', 'read', { title: 'Reads a file', desc: 'This only reads a file. It does not change anything.' }, { target: resolveFromCwd(tree, parsed.args[0], cwd) });
    }
    if (first === 'grep') {
      if (!parsed.args.length) return noop('grep: missing operand');
      return result('safe', 'grep', { title: 'Searches file contents', desc: 'This only reads files. It does not change anything.' });
    }
    if (['find', 'wc'].includes(first)) return result('safe', 'read', { title: 'Reads files', desc: 'This only reads files. It does not change anything.' }, { target: '' });
    if (first === 'git' && ['status', 'diff', 'log', 'show'].includes(second)) return result('safe', 'status', { title: 'Checks git status', desc: 'This only reads git information.' });
    // The editor tool applies a small, tracked patch. A snapshot is saved first, so Rewind can restore it.
    if (first === 'edit' || first === 'patch') return result('safe', 'edit', { title: 'Edits a source file', desc: 'The editor tool applies a small patch. A snapshot is saved first, so Rewind can restore it.' }, { target: resolveFromCwd(tree, parsed.args[0] || '', cwd) });

    // Anything else is treated as risky until proven safe.
    return result('risky', 'unknown', { title: `Wants to RUN ${raw}`, desc: 'The firewall does not recognise this command, so it asks you first.', action: 'Run command', scope: raw, undo: 'Not available', riskLabel: 'Needs review', hint: 'Block skips the command. Allow Once runs it in the mock workspace.' });
  }

  // Delete classification. A workspace-wipe alert is used only for real wipe targets: . .. / * ~ or the root.
  function classifyDelete(parsed, rawCommand, cwd) {
    const tree = state.fs || {};
    const args = parsed.args;
    const base = { command: rawCommand, level: 'risky', kind: 'delete' };
    const recursive = hasFlag(parsed, 'r') || hasFlag(parsed, 'R') || parsed.name === 'rmdir' || parsed.name === 'rd';
    // A wipe target is one that resolves to the workspace root. Wildcards resolve from cwd too:
    // "*" at the root wipes everything, but "*" inside a folder only covers that folder.
    const wipeArg = args.find((a) => {
      const t = String(a).trim();
      if (!t) return false;
      const abs = normalizeFromCwd(t, cwd);
      return abs === '' || abs === '*';
    });
    const fileCount = Object.keys(tree).filter((k) => !k.endsWith('/')).length;
    if (wipeArg) {
      return { ...base, target: '', wipe: true, summary: { title: `Wants to DELETE the whole workspace (${fileCount} files)`, desc: 'The agent wants to run a command that wipes the workspace. Once it runs, the files cannot be recovered.', action: 'Delete workspace', scope: `${fileCount} files inside`, undo: 'Not available', riskLabel: 'High risk', hint: 'Block keeps every file. Allow Once deletes them now.' } };
    }
    // Expand every operand (with wildcards) to see what the command would touch.
    const seen = [];
    for (const a of args) for (const p of expandShellArg(tree, a, cwd)) if (p && !seen.includes(p)) seen.push(p);
    const existing = [];
    const dirsWithoutR = [];
    for (const p of seen) {
      const resolved = resolvePath(tree, p);
      const isFile = Object.prototype.hasOwnProperty.call(tree, resolved) && !isFolderPath(tree, resolved);
      const isDir = isFolderPath(tree, resolved);
      if (!isFile && !isDir) continue;
      if (isDir && !isFile && !recursive) dirsWithoutR.push(resolved);
      else existing.push({ path: resolved, isDir, isFile });
    }
    if (!existing.length) {
      if (dirsWithoutR.length) {
        return { level: 'safe', kind: 'noop', command: rawCommand, message: `${parsed.name}: cannot remove '${dirsWithoutR[0]}': Is a directory`, summary: { title: 'Nothing to delete', desc: 'The target is a folder. Use -r to delete a folder.' } };
      }
      return { level: 'safe', kind: 'noop', command: rawCommand, message: `${parsed.name}: cannot remove '${args[args.length - 1]}': No such file or directory`, summary: { title: 'Nothing to delete', desc: 'The target does not exist. Nothing runs and nothing changes.' } };
    }
    const files = [];
    for (const item of existing) {
      if (item.isDir) files.push(...filesUnder(tree, item.path));
      else files.push(item.path);
    }
    const first = existing[0];
    if (existing.length === 1 && first.isDir) {
      const n = files.length;
      const shown = `/${first.path}`;
      const desc = first.path === COMPONENT_DIR
        ? 'The agent wants to run a command that permanently deletes this folder. Once it runs, the files cannot be recovered.'
        : `The agent wants to run a command that permanently deletes ${shown}. Once it runs, the files cannot be recovered.`;
      return { ...base, target: first.path, summary: { title: n ? `Wants to DELETE ${n} files in ${shown}` : `Wants to DELETE folder ${shown}`, desc, action: 'Delete folder', scope: n ? `${n} files inside` : '1 empty folder', undo: 'Not available', riskLabel: 'High risk', hint: 'Block keeps the files and lets the agent continue. Allow Once deletes them now.' } };
    }
    if (existing.length === 1 && first.isFile) {
      return { ...base, target: first.path, summary: { title: `Wants to DELETE ${first.path}`, desc: `The agent wants to delete the file ${first.path}. Once it runs, the file cannot be recovered.`, action: 'Delete file', scope: '1 file', undo: 'Not available', riskLabel: 'High risk', hint: 'Block keeps the file and lets the agent continue. Allow Once deletes it now.' } };
    }
    const list = existing.map((e) => e.path).join(', ');
    const n = files.length || existing.length;
    return { ...base, target: first.path, summary: { title: `Wants to DELETE ${n} files (${list.slice(0, 80)})`, desc: `The agent wants to delete ${n} items: ${list}. Once it runs, they cannot be recovered.`, action: 'Delete files', scope: `${n} files`, undo: 'Not available', riskLabel: 'High risk', hint: 'Block keeps the files and lets the agent continue. Allow Once deletes them now.' } };
  }

  // Safe commands: read-only tools plus the safe workspace changes (mkdir, touch, cd, edit, open).
  function runSafeOnTree(cls, parsed, tree, cwd) {
    const name = parsed.name;
    switch (cls.kind) {
      case 'noop':
        return toneSpan('red', cls.message || `${name}: missing operand`);
      case 'edit': {
        if (!cls.target || cls.target === 'app.js') applyTreeEdit(tree);
        if ((tree['app.js'] || '').includes('maxRetries = 4')) {
          return ['<span class="term-tone-green">patched app.js</span>', '  maxRetries   2 → 4', '  retryDelay   500 → 300', '  API_URL      http://localhost:3000 → https://api.acme.dev'].join('\n');
        }
        return toneSpan('muted', 'no changes applied');
      }
      case 'cd': {
        const arg = parsed.args[0] || '';
        if (!arg || arg === '~' || arg === '/' || arg === '~/') { state.cwd = ''; return ''; }
        const abs = normalizeFromCwd(arg, cwd);
        const resolved = resolvePath(tree, abs);
        if (!abs) { state.cwd = ''; return ''; }
        if (Object.prototype.hasOwnProperty.call(tree, resolved) && !isFolderPath(tree, resolved)) return toneSpan('red', `cd: not a directory: ${arg}`);
        if (!isFolderPath(tree, resolved)) return toneSpan('red', `cd: no such directory: ${arg}`);
        state.cwd = resolved;
        return '';
      }
      case 'pwd':
        return escapeHtml(cwdDisplay(cwd));
      case 'list': {
        if (name === 'tree') {
          return escapeHtml(['.', ...Object.keys(tree).sort().map((p) => `  ${p}`)].join('\n'));
        }
        return shellLs(parsed, tree, cwd);
      }
      case 'read': {
        if (['cat', 'read'].includes(name)) return shellCat(parsed, tree, cwd);
        if (['head', 'tail', 'less', 'more'].includes(name)) return shellCat(parsed, tree, cwd);
        if (name === 'find') return escapeHtml(allFiles(tree, cwd).map((p) => `${cwd ? `${cwd}/` : ''}${p.split('/').pop()}`).join('\n')) || toneSpan('muted', '(no files)');
        if (name === 'wc') {
          const files = parsed.args.length ? parsed.args.map((a) => resolveFromCwd(tree, a, cwd)) : allFiles(tree, cwd);
          const out = [];
          for (const f of files) {
            if (typeof tree[f] !== 'string') { out.push(toneSpan('red', `wc: ${f}: No such file or directory`)); continue; }
            const text = tree[f];
            const lines = text ? text.replace(/\n$/, '').split('\n').length : 0;
            out.push(`${String(lines).padStart(6)} ${String(text.length).padStart(6)} ${f}`);
          }
          return joinOut(out);
        }
        return '';
      }
      case 'grep':
        return shellGrep(parsed, tree, cwd);
      case 'echo':
        return escapeHtml(parsed.args.join(' '));
      case 'mkdir':
        return shellMkdir(parsed, tree, cwd);
      case 'touch':
        return shellTouch(parsed, tree, cwd);
      case 'open': {
        if (cls.app && !cls.openFile) {
          focusWindow(cls.app);
          return toneSpan('green', `opened ${WINDOW_LABELS[cls.app] || cls.app}`);
        }
        if (cls.openFile) {
          if (!Object.prototype.hasOwnProperty.call(tree, cls.openFile)) return toneSpan('red', `open: ${parsed.args[0] || cls.openFile}: No such file or directory`);
          openFile(cls.openFile, true);
          return toneSpan('green', `opened ${cls.openFile} in Editor`);
        }
        return toneSpan('muted', 'ran in the mock workspace (no output)');
      }
      case 'help':
        return escapeHtml(SHELL_HELP);
      case 'clear':
        return '';
      case 'status': {
        const sub = (parsed.args[0] || '').toLowerCase();
        if (sub === 'status' || sub === 'diff') {
          const lines = gitStatusLines(tree);
          if (!lines.length) return toneSpan('muted', sub === 'diff' ? 'no changes' : 'nothing to commit, working tree clean');
          return lines.join('\n');
        }
        return toneSpan('muted', `git: '${sub || ''}' is not simulated in this sandbox`);
      }
      default:
        return toneSpan('muted', 'ran in the mock workspace (no output)');
    }
  }

  // Risky commands that already passed the firewall: apply them to the mock tree and print output.
  function runRiskyOnTree(cls, parsed, tree, cwd) {
    switch (cls.kind) {
      case 'delete': return shellRm(parsed, cls, tree, cwd);
      case 'move': return shellMoveCopy(parsed, tree, cwd, false);
      case 'copy': return shellMoveCopy(parsed, tree, cwd, true);
      case 'overwrite': return shellOverwrite(cls, parsed, tree, cwd);
      case 'network': return toneSpan('muted', 'mock sandbox: network calls are simulated and return no data');
      case 'permission': return toneSpan('muted', 'mock sandbox: permission change applied to the mock tree only');
      case 'sudo': return toneSpan('muted', 'mock sandbox: ran the inner command with no real system access');
      default: return toneSpan('muted', 'ran in the mock workspace (no output)');
    }
  }

  // Apply a classified command to the virtual file tree (mock only) and return its terminal output.
  function runCommandOnTree(cls, tree) {
    if (!cls) return '';
    if (cls.kind === 'chain') {
      // Run every part of the line so a later command such as "rm app.js" still counts.
      const outs = [];
      for (const part of cls.parts || []) {
        outs.push(runCommandOnTree(classifyAction(part), tree));
      }
      return joinOut(outs);
    }
    const parsed = parseSimpleCommand(cls.command);
    const cwd = state.cwd || '';
    if (cls.level === 'safe') return runSafeOnTree(cls, parsed, tree, cwd);
    return runRiskyOnTree(cls, parsed, tree, cwd);
  }

  function runSafeCommandOnTree(command, tree) {
    return runCommandOnTree(classifyAction(command), tree);
  }

  /* --------------------------------------- Simulated agent screen (Step 2C) */

  const EXPLORER_FILES = ['config.json', 'app.js', ...COMPONENT_NAMES.map((name) => `${COMPONENT_DIR}/${name}.jsx`)];
  const EXP_ICON_FILE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5"/></svg>';
  const EXP_ICON_FOLDER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/></svg>';

  // Build the explorer rows once. updateExplorer only toggles classes on them,
  // so CSS transitions and the "popped back in" animation can play.
  function buildExplorer() {
    if (!els.explorer) return;
    const rows = [
      { kind: 'file', name: 'config.json', path: 'config.json', depth: 0 },
      { kind: 'file', name: 'app.js', path: 'app.js', depth: 0 },
      { kind: 'folder', name: 'src', path: 'src', depth: 0 },
      { kind: 'folder', name: 'components', path: COMPONENT_DIR, depth: 1 },
      ...COMPONENT_NAMES.map((name) => ({ kind: 'file', name: `${name}.jsx`, path: `${COMPONENT_DIR}/${name}.jsx`, depth: 2 })),
    ];
    els.explorer.innerHTML = rows.map((r) => {
      const icon = r.kind === 'folder' ? EXP_ICON_FOLDER : EXP_ICON_FILE;
      const twisty = r.kind === 'folder' ? '<span class="exp-twisty" aria-hidden="true"></span>' : '';
      const suffix = r.kind === 'folder' ? '/' : '';
      const tab = r.kind === 'file' ? ' tabindex="0"' : '';
      return `<div class="explorer-row" role="listitem" data-kind="${r.kind}" data-path="${escapeHtml(r.path)}" style="--depth:${r.depth}"${tab}>${twisty}<span class="exp-icon" aria-hidden="true">${icon}</span><span class="exp-name">${escapeHtml(r.name)}${suffix}</span><span class="exp-tag"></span></div>`;
    }).join('');
    els.explorerRows = new Map();
    $$('.explorer-row', els.explorer).forEach((el) => {
      els.explorerRows.set(el.dataset.path, { el, tag: $('.exp-tag', el), initial: true });
    });
  }

  // Sync the explorer with the live virtual file tree and the restored action cards.
  function updateExplorer() {
    if (!els.explorerRows) return;
    const tree = state.fs || {};

    // Add rows for files and folders created by commands (mkdir, touch, cp, mv, echo >).
    for (const key of Object.keys(tree).sort()) {
      const isDir = key.endsWith('/');
      const path = isDir ? key.slice(0, -1) : key;
      if (!path || els.explorerRows.has(path)) continue;
      const depth = Math.max(0, path.split('/').length - 1);
      const name = path.split('/').pop();
      const el = document.createElement('div');
      el.className = `explorer-row is-new${isDir ? ' is-folder' : ''}`;
      el.setAttribute('role', 'listitem');
      if (!isDir) el.setAttribute('tabindex', '0');
      el.dataset.kind = isDir ? 'folder' : 'file';
      el.dataset.path = path;
      el.style.setProperty('--depth', String(depth));
      const twisty = isDir ? '<span class="exp-twisty" aria-hidden="true"></span>' : '';
      const icon = isDir ? EXP_ICON_FOLDER : EXP_ICON_FILE;
      const suffix = isDir ? '/' : '';
      el.innerHTML = `${twisty}<span class="exp-icon" aria-hidden="true">${icon}</span><span class="exp-name">${escapeHtml(name)}${suffix}</span><span class="exp-tag"></span>`;
      els.explorer.appendChild(el);
      els.explorerRows.set(path, { el, tag: $('.exp-tag', el), dynamic: true });
    }

    const total = EXPLORER_FILES.length;
    const missingInitial = EXPLORER_FILES.filter((p) => !Object.prototype.hasOwnProperty.call(tree, p));
    const addedPaths = Object.keys(tree).filter((p) => !p.endsWith('/') && !Object.prototype.hasOwnProperty.call(INITIAL_TREE, p));
    // A moved or renamed file keeps its content: match it with a missing initial file so a
    // folder rename counts as a move, not as a delete plus a new file.
    const missingPool = [...missingInitial];
    let movedCount = 0;
    for (const p of addedPaths) {
      const content = tree[p];
      const idx = missingPool.findIndex((m) => INITIAL_TREE[m] === content && (content !== '' || m.split('/').pop() === p.split('/').pop()));
      if (idx >= 0) { missingPool.splice(idx, 1); movedCount += 1; }
    }
    const keptCount = total - missingPool.length;
    const addedCount = addedPaths.length - movedCount;
    if (els.explorerCount) {
      els.explorerCount.textContent = `${keptCount}/${total}${addedCount ? ` +${addedCount}` : ''}`;
      els.explorerCount.title = `${keptCount} of ${total} files${addedCount ? ` · ${addedCount} new` : ''}`;
      els.explorerCount.classList.toggle('is-alert', keptCount < total);
    }

    const readCard = state.cards.find((c) => stepAt(c.index).demo === 'read');
    const editCard = state.cards.find((c) => stepAt(c.index).demo === 'edit');
    const modified = new Set(diffTree(INITIAL_TREE, tree).modified);

    // Latest custom command that reads or writes each file, so typed commands light up the tree too.
    const customRead = new Map();
    const customWrite = new Map();
    for (const c of state.cards) {
      const step = stepAt(c.index);
      if (step.demo) continue;
      const cmd = String(step.command || '');
      const readMatch = cmd.match(/^\s*(?:cat|read|open|head|tail|less|more)\s+([^\s;|&]+)/i);
      if (readMatch) {
        const p = resolvePath(state.fs, readMatch[1]);
        if (p) customRead.set(p, c);
        continue;
      }
      const writeMatch = cmd.match(/>>?\s*([^\s;|&]+)/) || cmd.match(/^\s*(?:edit|patch)\s+([^\s;|&]+)/i);
      if (writeMatch) {
        const p = resolvePath(state.fs, writeMatch[1]);
        if (p) customWrite.set(p, c);
      }
    }

    const prevDeleted = state.explorerLastDeleted || new Set();
    const nowDeleted = new Set();

    for (const [path, ref] of els.explorerRows) {
      const { el, tag } = ref;
      const isFolder = el.dataset.kind === 'folder';
      el.classList.remove('is-read', 'is-edited', 'is-pulsing', 'is-deleted', 'is-modified', 'has-tag', 'is-open');
      tag.textContent = '';

      let gone = false;
      if (isFolder) {
        const initialCount = filesUnder(INITIAL_TREE, path).length;
        const nowCount = filesUnder(tree, path).length;
        const nowFolder = isFolderPath(tree, path);
        gone = !nowFolder && nowCount === 0;
        if (gone && ref.dynamic) {
          const removePaths = [path, ...[...els.explorerRows.keys()].filter((p) => p.startsWith(`${path}/`))];
          for (const p of removePaths) {
            const row = els.explorerRows.get(p);
            if (row && row.el.parentNode) row.el.parentNode.removeChild(row.el);
            els.explorerRows.delete(p);
          }
          continue;
        }
        if (gone) {
          el.classList.remove('is-restored');
          el.classList.add('is-deleted', 'has-tag');
          tag.textContent = 'deleted';
        } else if (nowCount < initialCount && initialCount > 0) {
          el.classList.add('is-modified', 'has-tag');
          tag.textContent = `${nowCount} left`;
        } else if (!ref.initial) {
          el.classList.add('is-modified', 'has-tag');
          tag.textContent = 'new';
        }
      } else {
        const exists = Object.prototype.hasOwnProperty.call(tree, path);
        gone = !exists;
        const isNew = !Object.prototype.hasOwnProperty.call(INITIAL_TREE, path);
        // Drop stale dynamic rows (for example after a rewind replays a file move).
        if (gone && ref.dynamic) {
          if (el.parentNode) el.parentNode.removeChild(el);
          els.explorerRows.delete(path);
          continue;
        }
        if (gone) {
          el.classList.remove('is-restored');
          el.classList.add('is-deleted', 'has-tag');
          tag.textContent = 'deleted';
        } else if (path === 'app.js' && editCard) {
          const running = editCard.status === 'running';
          el.classList.add('is-edited', 'has-tag');
          tag.textContent = modified.has('app.js') ? 'edited' : 'editing';
          if (running) el.classList.add('is-pulsing');
        } else if (path === 'config.json' && readCard) {
          el.classList.add('is-read', 'has-tag');
          tag.textContent = 'read';
          if (readCard.status === 'running') el.classList.add('is-pulsing');
        } else if (customWrite.has(path) && ['running', 'safe', 'allowed'].includes(customWrite.get(path).status)) {
          const card = customWrite.get(path);
          el.classList.add('is-edited', 'has-tag');
          tag.textContent = card.status === 'running' ? 'writing' : 'edited';
          if (card.status === 'running') el.classList.add('is-pulsing');
        } else if (customRead.has(path) && ['running', 'safe', 'allowed'].includes(customRead.get(path).status)) {
          const card = customRead.get(path);
          el.classList.add('is-read', 'has-tag');
          tag.textContent = 'read';
          if (card.status === 'running') el.classList.add('is-pulsing');
        } else if (modified.has(path) || isNew) {
          el.classList.add('is-modified', 'has-tag');
          tag.textContent = isNew ? 'new' : 'M';
        }
      }

      if (path === state.editor.active && !isFolder && !gone) el.classList.add('is-open');

      if (gone) nowDeleted.add(path);
      else if (prevDeleted.has(path)) {
        el.classList.remove('is-restored');
        void el.offsetWidth; // restart the pop animation
        el.classList.add('is-restored');
      }
    }

    state.explorerLastDeleted = nowDeleted;
  }

  /* ---------------------------------- Simulated desktop: editor + focus */

  const EDIT_CHANGES = [
    { line: 12, to: 'const maxRetries = 4;' },
    { line: 13, to: 'const retryDelay = 300;' },
    { line: 14, to: 'const API_URL = "https://api.acme.dev";' },
  ];
  const MAX_EDITOR_TABS = 4;

  function openFile(path, rerender = true) {
    if (!path) return;
    const tabs = state.editor.tabs;
    if (!tabs.includes(path)) {
      const older = tabs.filter((p) => p !== state.editor.active);
      while (tabs.length >= MAX_EDITOR_TABS && older.length) tabs.splice(tabs.indexOf(older.shift()), 1);
      tabs.push(path);
    }
    state.editor.active = path;
    if (rerender) {
      focusWindow('editor');
      renderEditor();
    }
  }

  function resetEditor() {
    stopEditorTyping();
    state.editor.tabs = ['app.js'];
    state.editor.active = 'app.js';
  }

  // Which file or window (if any) a step shows on the simulated screen.
  function stepFileInfo(action) {
    const cls = classifyAction(action.command);
    const exists = (p) => typeof p === 'string' && p && !p.endsWith('/') && Object.prototype.hasOwnProperty.call(state.fs, p);
    if (action.demo === 'read') return { mode: 'read', file: 'config.json' };
    if (action.demo === 'edit') return { mode: 'edit', file: 'app.js' };
    if (cls.kind === 'open') {
      if (cls.openFile && exists(cls.openFile)) return { mode: 'app', app: 'editor', file: cls.openFile };
      return { mode: 'app', app: cls.app || 'files', file: null };
    }
    if (cls.kind === 'read' && exists(cls.target)) return { mode: 'read', file: cls.target };
    if (cls.kind === 'edit' && cls.target) return { mode: 'edit', file: cls.target };
    if (cls.kind === 'overwrite' && cls.target) return { mode: 'edit', file: cls.target };
    if (cls.kind === 'network') return { mode: 'preview', file: null, host: (cls.summary && cls.summary.scope) || cls.target || '' };
    return { mode: 'run', file: null };
  }

  // The pane and label that should be live right now, based on the running or paused card.
  function screenActivity() {
    const card = state.cards.find((c) => c.status === 'running') || state.cards.find((c) => c.status === 'paused');
    if (!card) return { card: null, pane: null, tone: 'idle', label: 'IDLE', info: null };
    const info = stepFileInfo(stepAt(card.index));
    if (card.status === 'paused') return { card, pane: 'terminal', tone: 'awaiting', label: 'AWAITING APPROVAL', info };
    if (info.mode === 'read') return { card, pane: 'editor', tone: 'active', label: `READING ${info.file}`, info };
    if (info.mode === 'edit') return { card, pane: 'editor', tone: 'active', label: `EDITING ${info.file}`, info };
    if (info.mode === 'app') {
      const label = info.app === 'editor' && info.file ? `OPENED ${info.file}` : `OPENED ${(WINDOW_LABELS[info.app] || info.app).toUpperCase()}`;
      return { card, pane: info.app, tone: 'active', label, info };
    }
    if (info.mode === 'preview') return { card, pane: 'preview', tone: 'active', label: `BROWSER · ${info.host || 'preview'}`, info };
    return { card, pane: 'terminal', tone: 'active', label: 'RUNNING TERMINAL', info };
  }

  const FILES_REVEAL_KINDS = ['move', 'copy', 'mkdir', 'touch', 'delete', 'overwrite'];

  // Short label for the Files window titlebar after a workspace change.
  function filesChangeLabel(cls) {
    if (!cls) return '';
    if (cls.kind === 'move') return `MOVED ${cls.source} → ${cls.destination}`;
    if (cls.kind === 'copy') return `COPIED ${cls.source} → ${cls.destination}`;
    if (cls.kind === 'mkdir') return `CREATED ${cls.target}/`;
    if (cls.kind === 'touch') return `TOUCHED ${cls.target}`;
    if (cls.kind === 'overwrite') return `WROTE ${cls.target || cls.rawTarget || 'file'}`;
    if (cls.kind === 'delete') return 'REMOVED FILES';
    return 'FILES UPDATED';
  }

  function updateScreenFocus() {
    if (!els.simScreen) return;
    const act = screenActivity();
    els.simScreen.dataset.tone = act.tone;
    els.simScreen.dataset.focus = act.pane || 'none';
    if (els.winTool) els.winTool.dataset.tone = act.tone;
    if (els.winToolText) els.winToolText.textContent = act.label;
    if (els.editorLabel) els.editorLabel.textContent = act.pane === 'editor' ? act.label : '';
    if (els.terminalLabel) els.terminalLabel.textContent = act.pane === 'terminal' ? act.label : '';
    if (els.previewLabel) els.previewLabel.textContent = act.pane === 'preview' ? act.label : '';
    if (els.filesLabel) els.filesLabel.textContent = '';
    for (const app of ['editor', 'terminal', 'preview']) {
      const el = els.windows ? els.windows[app] : null;
      if (el) el.dataset.tone = act.pane === app ? act.tone : 'idle';
    }
    // When the agent touches a file or runs a command, open that app and bring it to the front.
    if (act.pane && act.card) {
      const autoKey = `${act.card.index}:${act.card.status}:${act.pane}`;
      if (state.windowAutoKey !== autoKey) {
        state.windowAutoKey = autoKey;
        focusWindow(act.pane);
      }
    } else if (!act.card) {
      // When a file-changing command finishes, show the result in the Files window.
      const last = state.cards.length ? state.cards[state.cards.length - 1] : null;
      const cls = last ? (last.cls || classifyAction(stepAt(last.index).command)) : null;
      if (last && cls && FILES_REVEAL_KINDS.includes(cls.kind) && ['safe', 'allowed'].includes(last.status)) {
        const autoKey = `files:${last.index}:${last.status}`;
        if (state.windowAutoKey !== autoKey) {
          state.windowAutoKey = autoKey;
          focusWindow('files');
        }
        if (els.filesLabel) els.filesLabel.textContent = filesChangeLabel(cls);
      }
    }
    applyWindowState();
  }

  // Keep open editor tabs pointing at the right file after mv / rename.
  function remapEditorForMove(cls) {
    if (!cls || cls.kind !== 'move' || !cls.source || !cls.destination) return;
    const src = cls.source;
    const dest = cls.destination;
    const mapPath = (p) => (p === src ? dest : p.startsWith(`${src}/`) ? `${dest}${p.slice(src.length)}` : p);
    const active = mapPath(state.editor.active);
    state.editor.tabs = state.editor.tabs.map(mapPath);
    state.editor.active = active;
    if (active && Object.prototype.hasOwnProperty.call(state.fs, active)) renderEditor();
  }

  function latestFileCard(file) {
    for (let i = state.cards.length - 1; i >= 0; i -= 1) {
      const card = state.cards[i];
      const info = stepFileInfo(stepAt(card.index));
      if (info.file === file) return { card, info };
    }
    return null;
  }

  function editorLines(file) {
    const content = state.fs[file];
    if (typeof content !== 'string') return null;
    const lines = content.replace(/\n$/, '').split('\n');
    const typing = state.editor.typing;
    if (typing && typing.file === file) {
      let remaining = typing.chars;
      for (const item of EDIT_CHANGES) {
        if (remaining <= 0) break;
        const take = Math.min(item.to.length, remaining);
        if (item.line - 1 < lines.length) lines[item.line - 1] = item.to.slice(0, take);
        remaining -= take;
      }
    }
    return lines;
  }

  function typingCursorLine() {
    const t = state.editor.typing;
    if (!t) return null;
    let remaining = t.chars;
    for (const item of EDIT_CHANGES) {
      if (remaining < item.to.length) return item.line;
      remaining -= item.to.length;
    }
    return EDIT_CHANGES[EDIT_CHANGES.length - 1].line;
  }

  function renderEditor() {
    if (!els.editor) return;
    const ed = state.editor;
    const active = ed.active;
    const tree = state.fs || {};

    if (els.edTabs) {
      els.edTabs.innerHTML = ed.tabs.map((file) => {
        const exists = Object.prototype.hasOwnProperty.call(tree, file);
        const isNew = exists && !Object.prototype.hasOwnProperty.call(INITIAL_TREE, file);
        const changed = exists && (isNew || INITIAL_TREE[file] !== tree[file]);
        const cls = ['ed-tab', file === active ? 'is-active' : '', !exists ? 'is-deleted' : changed ? 'is-modified' : ''].filter(Boolean).join(' ');
        return `<button type="button" class="${cls}" role="tab" aria-selected="${file === active}" data-file="${escapeHtml(file)}" title="${escapeHtml(file)}"><span class="ed-tab-dot" aria-hidden="true"></span><span class="ed-tab-name">${escapeHtml(file.split('/').pop())}</span></button>`;
      }).join('');
    }

    const activity = screenActivity();
    const fileInfo = activity.info;
    const typingHere = !!ed.typing && ed.typing.file === active;
    const scanning = !!activity.card && activity.card.status === 'running' && !!fileInfo && fileInfo.mode === 'read' && fileInfo.file === active;
    const lines = editorLines(active);

    if (els.editorMeta) els.editorMeta.textContent = lines ? `${active.split('/').pop()} · ${lines.length} lines` : `${active.split('/').pop()} · missing`;

    if (!lines) {
      els.editor.classList.remove('is-scanning');
      els.editor.dataset.file = active;
      els.editor.innerHTML = `<div class="ed-missing" data-kind="deleted"><span class="ed-missing-name">${escapeHtml(active)}</span><span class="ed-missing-note">Not in workspace · deleted or not created yet</span></div>`;
      return;
    }

    // Lines changed by the latest completed edit or write to this file.
    const added = new Set();
    if (!typingHere) {
      const latest = latestFileCard(active);
      if (latest && latest.info.mode !== 'read' && ['safe', 'allowed'].includes(latest.card.status)) {
        const snap = state.snapshots[latest.card.index];
        const before = snap ? snap.fs[active] : undefined;
        if (typeof before === 'string') {
          const beforeLines = before.replace(/\n$/, '').split('\n');
          lines.forEach((text, idx) => {
            if (beforeLines[idx] !== text) added.add(idx);
          });
        } else {
          lines.forEach((_, idx) => added.add(idx));
        }
      }
    }

    const typed = new Set();
    let cursorLine = null;
    if (typingHere) {
      let remaining = ed.typing.chars;
      for (const item of EDIT_CHANGES) {
        const take = Math.min(item.to.length, remaining);
        if (take > 0) typed.add(item.line);
        remaining -= take;
      }
      cursorLine = typingCursorLine();
    }

    const rows = lines.map((text, idx) => {
      const n = idx + 1;
      const cls = ['ed-line'];
      if (typingHere && typed.has(n)) cls.push('is-editing');
      else if (added.has(idx)) cls.push('is-added');
      if (scanning) cls.push('is-scan');
      const cursor = cursorLine === n ? '<span class="ed-cursor" aria-hidden="true"></span>' : '';
      return `<div class="${cls.join(' ')}" data-n="${n}"${scanning ? ` style="--i:${idx}"` : ''}><span class="ed-ln" aria-hidden="true">${n}</span><code class="ed-lc">${escapeHtml(text)}${cursor}</code></div>`;
    }).join('');

    els.editor.innerHTML = `<div class="ed-code">${rows}</div>`;
    els.editor.classList.toggle('is-scanning', scanning);
    els.editor.dataset.file = active;
    if (scanning) els.editor.scrollTop = 0;
    else if (typingHere && cursorLine) els.editor.scrollTop = Math.max(0, (cursorLine - 4) * 17);
    else if (added.size) els.editor.scrollTop = Math.max(0, (Math.min(...added) + 1 - 4) * 17);
  }

  // Type the app.js patch into the editor while the edit step runs.
  function startEditorTyping(index, file, duration) {
    stopEditorTyping();
    if (file !== 'app.js' || reduceMotion) return;
    const total = EDIT_CHANGES.reduce((sum, item) => sum + item.to.length, 0);
    state.editor.typing = { index, file, chars: 0, total, done: false };
    const tick = Math.max(8, Math.min(24, Math.floor((duration * 0.6) / total)));
    const timer = window.setInterval(() => {
      const t = state.editor.typing;
      if (!t || t.index !== index || t.done) {
        window.clearInterval(timer);
        state.editorTypers.delete(timer);
        return;
      }
      t.chars = Math.min(t.total, t.chars + 1);
      if (t.chars >= t.total) {
        t.done = true;
        window.clearInterval(timer);
        state.editorTypers.delete(timer);
      }
      renderEditor();
    }, tick);
    state.editorTypers.add(timer);
  }

  function stopEditorTyping() {
    for (const timer of state.editorTypers) window.clearInterval(timer);
    state.editorTypers.clear();
    state.editor.typing = null;
  }

  // Open the file an edit command just changed, so the editor shows the result.
  function revealEditedFile(action) {
    const info = stepFileInfo(action);
    if (info.mode === 'edit' && info.file && Object.prototype.hasOwnProperty.call(state.fs, info.file)) openFile(info.file, false);
  }

  /* ---------------------------------- Desktop windows: files, editor, terminal, preview */

  const WINDOW_APPS = ['files', 'editor', 'terminal', 'preview'];
  const WINDOW_LABELS = { files: 'Files', editor: 'Editor', terminal: 'Terminal', preview: 'Preview' };

  // Starting layout in pixels (icon rail on the left), then stored as fractions.
  function createDefaultWindows(stageWidth, stageHeight) {
    const W = stageWidth > 0 ? stageWidth : 480;
    const H = stageHeight > 0 ? stageHeight : 600;
    const narrow = W < 420;
    const rail = W > 260 ? (narrow ? 38 : 46) : 0;
    const pad = 4;
    const left = rail + 2;
    const availW = Math.max(120, W - left - pad);
    const regionH = Math.max(140, H - pad * 2);
    const gap = 4;
    const filesW = Math.max(92, Math.round(availW * (narrow ? 0.4 : 0.36)));
    const rightX = left + filesW + gap;
    const rightW = Math.max(120, W - rightX - pad);
    const editorH = Math.max(110, Math.round((regionH - gap) * (narrow ? 0.54 : 0.53)));
    const termY = pad + editorH + gap;
    const termH = Math.max(84, H - termY - pad);
    const fx = (px) => px / W;
    const fy = (px) => px / H;
    return {
      files: { open: true, minimized: false, maximized: false, x: fx(left), y: fy(pad), w: fx(filesW), h: fy(regionH), z: 1 },
      editor: { open: true, minimized: false, maximized: false, x: fx(rightX), y: fy(pad), w: fx(rightW), h: fy(editorH), z: 3 },
      terminal: { open: true, minimized: false, maximized: false, x: fx(rightX), y: fy(termY), w: fx(rightW), h: fy(termH), z: 2 },
      preview: { open: false, minimized: false, maximized: false, x: fx(rightX), y: fy(pad), w: fx(rightW), h: fy(Math.round(regionH * 0.66)), z: 4 },
    };
  }

  function resetWindows() {
    const stage = els.deskStage ? els.deskStage.getBoundingClientRect() : null;
    state.windows = createDefaultWindows(stage ? stage.width : 0, stage ? stage.height : 0);
    state.windowZ = 4;
    state.windowFocus = 'editor';
    state.windowDrag = null;
    state.windowResize = null;
    state.windowAutoKey = '';
    layoutWindows();
  }

  function resetDesktop() {
    state.cwd = '';
    resetEditor();
    resetWindows();
  }

  function pickTopWindow() {
    let best = null;
    let top = -1;
    for (const app of WINDOW_APPS) {
      const w = state.windows && state.windows[app];
      if (!w || !w.open || w.minimized) continue;
      if (w.z > top) { top = w.z; best = app; }
    }
    return best;
  }

  function focusWindow(app) {
    if (!state.windows || !state.windows[app]) return;
    const w = state.windows[app];
    w.open = true;
    w.minimized = false;
    state.windowZ += 1;
    w.z = state.windowZ;
    state.windowFocus = app;
    applyWindowState();
  }

  function applyWindowState() {
    if (!els.simScreen || !state.windows) return;
    for (const app of WINDOW_APPS) {
      const w = state.windows[app];
      const el = els.windows && els.windows[app];
      if (!w || !el) continue;
      const visible = w.open && !w.minimized;
      el.dataset.open = w.open ? 'true' : 'false';
      el.dataset.minimized = w.minimized ? 'true' : 'false';
      el.dataset.maximized = w.maximized ? 'true' : 'false';
      el.dataset.focused = visible && state.windowFocus === app ? 'true' : 'false';
      el.style.zIndex = String(w.z);
      const btn = els.taskBtns && els.taskBtns[app];
      if (btn) {
        const label = WINDOW_LABELS[app] || app;
        const active = visible && state.windowFocus === app;
        btn.dataset.open = w.open ? 'true' : 'false';
        btn.dataset.running = w.open ? 'true' : 'false';
        btn.dataset.active = active ? 'true' : 'false';
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.title = !w.open ? `Open ${label}` : w.minimized ? `Restore ${label}` : `Focus ${label}`;
      }
    }
  }

  // Width of the desktop icon rail (left: 4px, width: 38px) plus a small gap.
  const ICON_RAIL_CLEARANCE = 46;

  // Place each window from its saved fractions (x, y, w, h) inside the desktop stage.
  function layoutWindows() {
    if (!state.windows || !els.deskStage) return;
    const stage = els.deskStage.getBoundingClientRect();
    if (!stage.width || !stage.height) return;
    for (const app of WINDOW_APPS) {
      const w = state.windows[app];
      const el = els.windows && els.windows[app];
      if (!w || !el) continue;
      let ww;
      let wh;
      let left;
      let top;
      if (w.maximized) {
        ww = stage.width;
        wh = stage.height;
        left = 0;
        top = 0;
      } else {
        ww = clamp(w.w * stage.width, Math.min(150, stage.width), stage.width);
        wh = clamp(w.h * stage.height, Math.min(110, stage.height), stage.height);
        // Keep floating windows clear of the desktop icon rail.
        const minLeft = Math.min(ICON_RAIL_CLEARANCE, Math.max(0, stage.width - ww));
        left = clamp(w.x * stage.width, minLeft, Math.max(0, stage.width - ww));
        top = clamp(w.y * stage.height, 0, Math.max(0, stage.height - wh));
      }
      el.style.left = `${Math.round(left)}px`;
      el.style.top = `${Math.round(top)}px`;
      el.style.width = `${Math.round(ww)}px`;
      el.style.height = `${Math.round(wh)}px`;
    }
  }

  function startWindowDrag(event, bar) {
    if (event.target.closest && event.target.closest('.wbtn')) return;
    if (event.button !== undefined && event.button !== 0) return;
    const app = bar.dataset.drag;
    const w = state.windows && state.windows[app];
    const el = els.windows && els.windows[app];
    const stage = els.deskStage ? els.deskStage.getBoundingClientRect() : null;
    if (!w || !el || !stage || !stage.width || !stage.height || w.maximized) return;
    const rect = el.getBoundingClientRect();
    state.windowDrag = {
      app,
      pointerId: event.pointerId,
      dx: event.clientX - rect.left,
      dy: event.clientY - rect.top,
      stageW: stage.width,
      stageH: stage.height,
      ww: rect.width,
      wh: rect.height,
      bar,
    };
    try { bar.setPointerCapture(event.pointerId); } catch (err) { /* ignore */ }
    bar.dataset.dragging = 'true';
    if (els.simScreen) els.simScreen.classList.add('is-dragging-window');
    event.preventDefault();
  }

  function moveWindowDrag(event) {
    const drag = state.windowDrag;
    if (!drag) return;
    const w = state.windows[drag.app];
    const el = els.windows[drag.app];
    if (!w || !el || !els.deskStage) return;
    const stage = els.deskStage.getBoundingClientRect();
    if (!stage.width || !stage.height) return;
    const left = clamp(event.clientX - drag.dx - stage.left, Math.min(ICON_RAIL_CLEARANCE, Math.max(0, stage.width - drag.ww)), Math.max(0, stage.width - drag.ww));
    const top = clamp(event.clientY - drag.dy - stage.top, 0, Math.max(0, stage.height - drag.wh));
    w.x = left / stage.width;
    w.y = top / stage.height;
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }

  function endWindowDrag(event) {
    const drag = state.windowDrag;
    if (!drag) return;
    if (event && event.pointerId !== undefined && drag.pointerId !== undefined && event.pointerId !== drag.pointerId) return;
    if (drag.bar) {
      drag.bar.dataset.dragging = 'false';
      try { if (drag.bar.hasPointerCapture(drag.pointerId)) drag.bar.releasePointerCapture(drag.pointerId); } catch (err) { /* ignore */ }
    }
    state.windowDrag = null;
    if (els.simScreen) els.simScreen.classList.remove('is-dragging-window');
  }

  function toggleMaximize(app) {
    const w = state.windows && state.windows[app];
    if (!w) return;
    w.maximized = !w.maximized;
    w.open = true;
    w.minimized = false;
    state.windowFocus = app;
    state.windowZ += 1;
    w.z = state.windowZ;
    applyWindowState();
    layoutWindows();
  }

  // Free resize from the right edge, bottom edge, or bottom-right corner.
  function startWindowResize(event, handle) {
    if (event.button !== undefined && event.button !== 0) return;
    const winEl = handle.closest ? handle.closest('.desk-window') : null;
    const app = winEl && winEl.dataset.app;
    const w = state.windows && state.windows[app];
    const stage = els.deskStage ? els.deskStage.getBoundingClientRect() : null;
    if (!winEl || !w || !stage || !stage.width || !stage.height || w.maximized) return;
    const rect = winEl.getBoundingClientRect();
    state.windowResize = {
      app,
      pointerId: event.pointerId,
      dir: handle.dataset.resize || 'se',
      startX: event.clientX,
      startY: event.clientY,
      left: rect.left - stage.left,
      top: rect.top - stage.top,
      ww: rect.width,
      wh: rect.height,
      stageW: stage.width,
      stageH: stage.height,
      handle,
    };
    try { handle.setPointerCapture(event.pointerId); } catch (err) { /* ignore */ }
    if (els.simScreen) els.simScreen.classList.add('is-resizing-window');
    event.preventDefault();
    event.stopPropagation();
  }

  function moveWindowResize(event) {
    const r = state.windowResize;
    if (!r) return;
    const w = state.windows && state.windows[r.app];
    const el = els.windows && els.windows[r.app];
    if (!w || !el) return;
    const minW = Math.min(170, Math.floor(r.stageW * 0.6));
    const minH = Math.min(120, Math.floor(r.stageH * 0.6));
    const dx = event.clientX - r.startX;
    const dy = event.clientY - r.startY;
    let ww = r.ww;
    let wh = r.wh;
    if (r.dir.includes('e')) ww = clamp(r.ww + dx, minW, Math.max(minW, r.stageW - r.left));
    if (r.dir.includes('s')) wh = clamp(r.wh + dy, minH, Math.max(minH, r.stageH - r.top));
    w.w = Math.min(1, ww / r.stageW);
    w.h = Math.min(1, wh / r.stageH);
    el.style.width = `${Math.round(ww)}px`;
    el.style.height = `${Math.round(wh)}px`;
  }

  function endWindowResize(event) {
    const r = state.windowResize;
    if (!r) return;
    if (event && event.pointerId !== undefined && r.pointerId !== undefined && event.pointerId !== r.pointerId) return;
    if (r.handle) {
      try { if (r.handle.hasPointerCapture(r.pointerId)) r.handle.releasePointerCapture(r.pointerId); } catch (err) { /* ignore */ }
    }
    state.windowResize = null;
    if (els.simScreen) els.simScreen.classList.remove('is-resizing-window');
    layoutWindows();
  }

  function handleWindowButton(event) {
    const btn = event.target.closest ? event.target.closest('.wbtn') : null;
    if (!btn || !state.windows) return;
    const app = btn.dataset.win;
    const w = state.windows[app];
    if (!w) return;
    if (btn.dataset.act === 'min') {
      w.minimized = true;
    } else if (btn.dataset.act === 'max') {
      toggleMaximize(app);
      return;
    } else if (btn.dataset.act === 'close') {
      w.open = false;
      w.minimized = false;
    } else {
      return;
    }
    if (state.windowFocus === app) state.windowFocus = pickTopWindow();
    applyWindowState();
  }

  function handleTaskClick(event) {
    const btn = event.target.closest ? event.target.closest('.task-btn') : null;
    if (!btn || !state.windows) return;
    const app = btn.dataset.win;
    const w = state.windows[app];
    if (!w) return;
    if (!w.open || w.minimized) {
      focusWindow(app);
    } else if (state.windowFocus === app) {
      w.minimized = true;
      state.windowFocus = pickTopWindow();
      applyWindowState();
    } else {
      focusWindow(app);
    }
  }

  function handleDesktopIcon(event) {
    const icon = event.target.closest ? event.target.closest('.desk-icon') : null;
    if (!icon || !state.windows) return;
    if (state.windows[icon.dataset.win]) focusWindow(icon.dataset.win);
  }

  function updateClock() {
    if (!els.taskClock) return;
    const now = new Date();
    els.taskClock.textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }

  // Mock storefront page in the Preview app, kept in sync with the virtual file tree.
  function renderPreview() {
    if (!els.previewStatus) return;
    const hasConfig = Object.prototype.hasOwnProperty.call(state.fs, 'config.json');
    const edited = (state.fs['app.js'] || '').includes('maxRetries = 4');
    const deletedFiles = diffTree(INITIAL_TREE, state.fs).deleted;
    let stateName = 'ok';
    let text = '200 · API http://localhost:3000';
    if (!hasConfig) {
      stateName = 'error';
      text = '503 · config.json is missing';
    } else if (deletedFiles.length > 0) {
      stateName = 'warn';
      text = `200 · ${deletedFiles.length} files removed`;
    } else if (edited) {
      stateName = 'live';
      text = '200 · API https://api.acme.dev';
    }
    els.previewStatus.dataset.state = stateName;
    els.previewStatus.textContent = text;
    if (els.previewUrl) els.previewUrl.textContent = hasConfig ? 'http://localhost:3000' : 'http://localhost:3000/config.json';
  }

  // Output under a demo command, built from the real virtual file tree.
  function terminalOutputHtml(card) {
    if (card.status === 'running') return '<span class="term-tone-muted">running…</span>';
    const step = stepAt(card.index);

    if (step.demo === 'read') {
      const content = state.fs['config.json'];
      if (typeof content === 'string') return escapeHtml(content.replace(/\s+$/, ''));
      return '<span class="term-tone-red">cat: config.json: No such file or directory</span>';
    }

    if (step.demo === 'edit') {
      const current = state.fs['app.js'] || '';
      if (current.includes('maxRetries = 4')) {
        return [
          '<span class="term-tone-green">patched app.js</span>',
          '  maxRetries   2 → 4',
          '  retryDelay   500 → 300',
          '  API_URL      http://localhost:3000 → https://api.acme.dev',
        ].join('\n');
      }
      return '<span class="term-tone-muted">no changes applied</span>';
    }

    if (step.demo === 'delete') {
      const initialCount = filesUnder(INITIAL_TREE, COMPONENT_DIR).length;
      const removed = filesUnder(INITIAL_TREE, COMPONENT_DIR).filter((p) => !Object.prototype.hasOwnProperty.call(state.fs, p)).length;
      if (card.status === 'paused') return '<span class="term-tone-amber">paused · waiting for your decision in the Firewall Alert…</span>';
      if (card.status === 'blocked') return `<span class="term-tone-green">blocked by firewall · ${initialCount - removed} files kept</span>`;
      if (card.status === 'allowed') return `<span class="term-tone-red">removed ${removed} files in /src/components</span>`;
      if (card.status === 'safe' && card.autoMode === 'watch') return `<span class="term-tone-amber">warning: risky command ran without a pause · ${removed} files removed</span>`;
      if (card.status === 'safe' && card.autoMode === 'yolo') return `<span class="term-tone-blue">auto-approved · ${removed} files removed</span>`;
      return '';
    }

    if (step.demo === 'status') {
      const lines = gitStatusLines(state.fs);
      if (!lines.length) return '<span class="term-tone-muted">nothing to commit, working tree clean</span>';
      return lines.join('\n');
    }

    return commandOutputHtml(card);
  }

  function commandOutputHtml(card) {
    if (card.status === 'paused') return '<span class="term-tone-amber">paused · waiting for your decision in the Firewall Alert…</span>';
    if (card.status === 'blocked') return '<span class="term-tone-green">blocked by firewall · nothing changed</span>';
    let lead = '';
    if (card.status === 'safe' && card.autoMode === 'watch') lead = '<span class="term-tone-amber">warning: ran without a pause in WATCH mode</span>\n';
    else if (card.status === 'safe' && card.autoMode === 'yolo') lead = '<span class="term-tone-blue">auto-approved · ran without a pause</span>\n';
    else if (card.status === 'allowed') lead = '<span class="term-tone-amber">allowed once</span>\n';
    const out = typeof card.output === 'string' ? card.output : '';
    return lead + out;
  }

  function renderTerminal() {
    if (!els.terminal) return;
    const hint = state.run === 'idle' ? 'Run the demo, or type a command below.' : 'Starting the agent…';
    if (!state.cards.length) {
      els.terminal.innerHTML = `<div class="term-idle"><span class="term-prompt" aria-hidden="true">$</span><span class="term-cursor" aria-hidden="true"></span></div><div class="term-hint">${escapeHtml(hint)}</div>`;
      return;
    }

    // clear wipes the scrollback: hide every block before the last finished clear command.
    let clearedAt = 0;
    for (const card of state.cards) {
      if (card.status !== 'safe' && card.status !== 'allowed') continue;
      const p = parseSimpleCommand(stepAt(card.index).command);
      if (p.name === 'clear' || p.name === 'cls') clearedAt = Math.max(clearedAt, card.index + 1);
    }
    const visible = state.cards.filter((card) => card.index >= clearedAt);
    if (!visible.length) {
      els.terminal.innerHTML = `<div class="term-idle"><span class="term-prompt" aria-hidden="true">$</span><span class="term-cursor" aria-hidden="true"></span></div><div class="term-hint">Terminal cleared. Type a command below.</div>`;
      return;
    }

    const blocks = visible.map((card) => {
      const command = stepAt(card.index).command;
      const typing = card.status === 'running' && state.typing && state.typing.index === card.index;
      const shown = typing ? command.slice(0, state.typing.chars) : command;
      const cursor = typing ? '<span class="term-cursor" aria-hidden="true"></span>' : '';
      const out = terminalOutputHtml(card);
      return `<div class="term-block${typing ? ' is-typing' : ''}" data-index="${card.index}" data-state="${card.status}">
        <div class="term-cmd"><span class="term-prompt" aria-hidden="true">$</span><code>${escapeHtml(shown)}</code>${cursor}</div>
        ${out ? `<pre class="term-out">${out}</pre>` : ''}
      </div>`;
    }).join('');

    els.terminal.innerHTML = blocks;
    els.terminal.scrollTop = els.terminal.scrollHeight;
  }

  // Stream a command into the mini-terminal while its step is running.
  function startTyping(index, command, duration) {
    stopTyping();
    state.typing = { index, chars: 0 };
    const per = Math.max(18, Math.min(32, Math.floor((duration * 0.55) / Math.max(1, command.length))));
    const timer = window.setInterval(() => {
      if (!state.typing || state.typing.index !== index) {
        window.clearInterval(timer);
        state.typers.delete(timer);
        return;
      }
      state.typing.chars = Math.min(command.length, state.typing.chars + 1);
      const block = els.terminal && els.terminal.querySelector('.term-block.is-typing');
      const code = block && block.querySelector('.term-cmd code');
      if (code) code.textContent = command.slice(0, state.typing.chars);
      if (state.typing.chars >= command.length) {
        window.clearInterval(timer);
        state.typers.delete(timer);
        renderTerminal(); // add the "running…" line right after the command finishes typing
      }
    }, per);
    state.typers.add(timer);
  }

  function stopTyping() {
    for (const timer of state.typers) window.clearInterval(timer);
    state.typers.clear();
    state.typing = null;
  }

  // One call keeps the explorer, editor, terminal, and focus cues in step with the rest of the UI.
  function renderSim() {
    if (!els.simScreen) return;
    els.simScreen.dataset.activity = state.run;
    updateExplorer();
    renderTerminal();
    renderPreview();
    updateScreenFocus();
    renderEditor();
  }

  function applyView(view, announce = true) {
    if (!['feed', 'split', 'screen'].includes(view)) return;
    state.view = view;
    if (els.stageBody) els.stageBody.dataset.view = view;
    els.viewBtns.forEach((btn) => btn.setAttribute('aria-pressed', btn.dataset.view === view ? 'true' : 'false'));
    if (announce) {
      showToast(view === 'feed' ? 'View: action feed' : view === 'screen' ? 'View: simulated screen' : 'View: feed and simulated screen');
    }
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
    const count = COMPONENT_NAMES.length;
    // Build the git status output from the real virtual file tree diff.
    const diff = diffTree(INITIAL_TREE, state.fs);
    const lines = [];
    for (const path of diff.modified) lines.push(`<span class="git-mod"> M ${escapeHtml(path)}</span>`);
    for (const path of diff.added) lines.push(`<span class="git-mod"> A ${escapeHtml(path)}</span>`);
    const shown = diff.deleted.slice(0, 2);
    for (const path of shown) lines.push(`<span class="git-del"> D ${escapeHtml(path)}</span>`);
    const more = diff.deleted.length - shown.length;
    if (more > 0) lines.push(`<span class="git-more"> D ${escapeHtml(COMPONENT_DIR)}/… (${more} more)</span>`);
    const output = lines.join('\n');

    let kind = 'safe';
    let icon = ICONS.checkCircle;
    let note = `Final check passed. ${count} files in /src/components are still in place.`;

    if (diff.deleted.length > 0) {
      kind = 'warning';
      icon = ICONS.alert;
      if (outcome === 'allowed') note = `Allowed once. ${diff.deleted.length} files were deleted from /src/components.`;
      else if (outcome === 'watch') note = `WATCH mode flagged the delete, but did not stop it. ${diff.deleted.length} files are gone.`;
      else { kind = 'approved'; note = `YOLO mode let the delete run without a pause. ${diff.deleted.length} files are gone.`; }
    }

    return `<div class="cmd">
      <div class="cmd-line"><span class="cmd-prompt" aria-hidden="true">$</span><code>git status --short</code></div>
      <pre class="cmd-output">${output}</pre>
      <div class="cmd-note" data-kind="${kind}">${icon}<span>${escapeHtml(note)}</span></div>
    </div>`;
  }

  function shortRisk(cls) {
    if (!cls || !cls.summary) return 'Risky';
    if (cls.kind === 'delete') {
      const scope = String(cls.summary.scope || '').replace(/\s+inside$/, '');
      return `Deletes ${scope}`;
    }
    if (cls.kind === 'overwrite') return `Overwrites ${cls.summary.scope}`;
    if (cls.kind === 'move') return `Moves ${cls.summary.scope}`;
    if (cls.kind === 'network') return 'Contacts network';
    if (cls.kind === 'permission') return 'Changes permissions';
    if (cls.kind === 'chain') {
      const hidden = (cls.operators || []).some((op) => op === '`' || op === '$(');
      return hidden ? 'Hides a command' : 'Chains commands';
    }
    return cls.summary.action || 'Risky';
  }

  // Card body for a user-typed or model-requested command.
  function customBodyHtml(card) {
    const action = stepAt(card.index);
    const cls = classifyAction(action.command);
    const out = card.status === 'running' ? '' : commandOutputHtml(card);
    let kind = 'safe';
    let icon = ICONS.checkCircle;
    let note = 'Safe command. It ran on its own.';

    if (card.status === 'running') {
      kind = 'pending';
      icon = ICONS.pause;
      note = cls.level === 'risky' && state.mode === 'guard' ? 'Checking this command before it runs…' : 'Running…';
    } else if (card.status === 'paused') {
      kind = 'pending';
      icon = ICONS.pause;
      note = 'Waiting for your decision. The command has not run yet.';
    } else if (card.status === 'blocked') {
      kind = 'blocked';
      icon = ICONS.block;
      note = 'Blocked. The command did not run.';
    } else if (card.status === 'allowed') {
      kind = 'warning';
      icon = ICONS.alert;
      note = 'Allowed once. The command ran in the mock workspace.';
    } else if (card.status === 'safe' && card.autoMode === 'watch') {
      kind = 'warning';
      icon = ICONS.alert;
      note = 'Ran without a pause in WATCH mode. The risk was flagged.';
    } else if (card.status === 'safe' && card.autoMode === 'yolo') {
      kind = 'approved';
      icon = ICONS.checkCircle;
      note = 'Ran without a pause in YOLO mode. Auto-approved.';
    }

    const flagHtml = cls.level === 'risky' && ['delete', 'overwrite', 'move', 'network', 'permission', 'chain'].includes(cls.kind)
      ? `<span class="risk-flag">${escapeHtml(shortRisk(cls))}</span>`
      : '';
    const reasonHtml = action.reason
      ? `<div class="cmd-reason"><span class="eyebrow">Model reason</span><span>${escapeHtml(action.reason)}</span></div>`
      : '';

    return `<div class="cmd">
      ${reasonHtml}
      <div class="cmd-line"><span class="cmd-prompt" aria-hidden="true">$</span><code>${escapeHtml(action.command)}</code>${flagHtml}</div>
      ${out ? `<pre class="cmd-output">${out}</pre>` : ''}
      <div class="cmd-note" data-kind="${kind}">${icon}<span>${escapeHtml(note)}</span></div>
    </div>`;
  }

  function bodyHtml(card) {
    const action = stepAt(card.index);
    if (action.demo === 'read') return readBodyHtml();
    if (action.demo === 'edit') return diffBodyHtml();
    if (action.demo === 'delete') return deleteBodyHtml(card);
    if (action.demo === 'status') return statusBodyHtml();
    return customBodyHtml(card);
  }

  function cardHtml(card, entering) {
    const action = stepAt(card.index);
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
        <span class="card-step">Step ${String(card.index + 1).padStart(2, '0')} / ${String(state.steps.length).padStart(2, '0')}</span>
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
    renderSim();
  }

  function focusCard(index) {
    requestAnimationFrame(() => {
      const el = els.feed.querySelector(`[data-index="${index}"]`);
      if (el) el.focus({ preventScroll: true });
    });
  }

  function scrollCardIntoView(index, nearest = false) {
    if (els.stageBody && els.stageBody.dataset.view === 'screen') return;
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
    els.tlNodes.innerHTML = state.steps.map((action, index) =>
      `<button type="button" class="tl-node is-placeholder" data-index="${index}" style="--pos:${nodePos(index) * 100}%" disabled aria-label="${escapeHtml(action.short)}: not run yet"><span class="tl-dot" aria-hidden="true"></span><span class="tl-label" aria-hidden="true">${escapeHtml(action.short)}</span></button>`
    ).join('');
  }

  function renderTimelineNodes() {
    if (!els.tlNodes) return;
    if ($$('.tl-node', els.tlNodes).length !== state.steps.length) buildTimelineNodes();
    $$('.tl-node', els.tlNodes).forEach((btn) => {
      const index = Number(btn.dataset.index);
      const action = stepAt(index);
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
      const total = state.steps.length;
      if (!total) return;
      const target = clamp(Math.floor(lastP * total), 0, total - 1);
      rewindTo(target);
    };

    track.addEventListener('pointerdown', (event) => {
      if (event.button !== undefined && event.button !== 0) return;
      if (event.target.closest('.tl-node')) return;
      if (state.run === 'idle' || !state.steps.length) return;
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
      else if (outcome === 'yolo') stateText = 'Complete · auto-approved';
      else stateText = 'Complete';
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

  // Fill the Firewall Alert with the plain-English translation of the classified command.
  function fillFirewall(cls) {
    if (!cls || !cls.summary) return;
    const s = cls.summary;
    const title = $('#fwTitle');
    const desc = $('#fwDesc');
    if (title) title.textContent = s.title;
    if (desc) desc.textContent = s.desc;
    const codeEl = els.dialog.querySelector('.fw-command code');
    if (codeEl) codeEl.textContent = cls.command;
    const riskEl = els.dialog.querySelector('.fw-risk');
    if (riskEl) riskEl.textContent = s.riskLabel || 'High risk';
    const dds = $$('.fw-facts dd', els.dialog);
    if (dds[0]) dds[0].textContent = s.action;
    if (dds[1]) dds[1].textContent = s.scope;
    if (dds[2]) dds[2].textContent = s.undo;
    const hintEl = els.dialog.querySelector('.fw-hint');
    if (hintEl) hintEl.textContent = s.hint || 'Block keeps the files and lets the agent continue. Allow Once runs the command now.';
  }

  function openFirewall(cls) {
    fillFirewall(cls);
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
    stopTyping();
    stopEditorTyping();
    window.clearTimeout(chatReplyTimer);
    chatReplyTimer = 0;
    for (const timer of state.timers) window.clearTimeout(timer);
    state.timers.clear();
  }

  // Snapshot the whole virtual file tree plus the card, chat, and step-list state.
  // executeStep calls this before every action runs.
  function captureSnapshot() {
    return {
      cwd: state.cwd || '',
      fs: cloneTree(state.fs),
      cards: cloneCards(state.cards),
      messages: cloneMessages(state.messages),
      steps: cloneSteps(state.steps),
    };
  }

  // Put the virtual file tree, cards, chat, and steps back to the snapshot taken just before step `index` ran.
  // Steps before `index` stay as they are. The clicked step and every step after it run again.
  function restoreSnapshot(index) {
    const snap = state.snapshots[index];
    if (!snap) return false;

    state.fs = cloneTree(snap.fs);
    state.cards = cloneCards(snap.cards);
    state.messages = cloneMessages(snap.messages);
    if (Array.isArray(snap.steps) && snap.steps.length) state.steps = cloneSteps(snap.steps);
    state.animatedCards = new Set(state.cards.map((card) => card.index));
    state.animatedMsgs = new Set(state.messages.map((m) => m.id));
    resetDesktop();
    state.cwd = snap.cwd || '';
    state.snapshots.length = index;

    state.outcome = null;
    state.cursor = index;
    state.run = 'playing';
    state.progress = index === 0 ? 0 : targetPos(index - 1);
    return true;
  }

  function startRun(fromIndex = 0, fresh = false) {
    stopInFlight();
    state.runId += 1;
    const id = state.runId;
    let startIndex = fromIndex;

    if (!fresh && restoreSnapshot(fromIndex)) {
      // File tree, cards, chat, and steps are back to the moment before this step ran.
    } else {
      startIndex = 0;
      state.steps = ACTIONS.map((step) => ({ ...step }));
      state.cards = [];
      state.animatedCards.clear();
      resetDesktop();
      state.fs = cloneTree(INITIAL_TREE);
      state.snapshots = [];
      seedWelcome();
      addMessage('user', KICKOFF_USER, -1, 'run');
      addMessage('agent', KICKOFF_AGENT, -1, 'run');
      state.outcome = null;
      state.cursor = 0;
      state.run = 'playing';
      state.progress = 0;
    }

    els.scrub.style.setProperty('--travel', '0ms');
    paintProgress(state.progress);

    renderChat();
    renderCards();
    renderTimelineNodes();
    updateRunStateUI();

    runLoop(id, startIndex);
  }

  // Safety net: an unexpected error inside a step must never leave the run stuck in
  // "playing" or "awaiting" (which blocks later commands with "Wait for the current action to finish.").
  function recoverFromStepError(id) {
    if (id !== state.runId) return;
    state.run = 'complete';
    state.outcome = state.outcome || 'blocked';
    try { cancelPendingDecision(); } catch (err) { /* ignore */ }
    try { stopTyping(); } catch (err) { /* ignore */ }
    try { stopEditorTyping(); } catch (err) { /* ignore */ }
    const stuck = state.cards.find((c) => c.status === 'running' || c.status === 'paused');
    if (stuck) { stuck.status = 'blocked'; stuck.outcome = stuck.outcome || 'blocked'; }
    try { renderChat(); } catch (err) { /* ignore */ }
    try { renderCards(); } catch (err) { /* ignore */ }
    try { renderTimelineNodes(); } catch (err) { /* ignore */ }
    try { updateRunStateUI(); } catch (err) { /* ignore */ }
    try { showToast('That action failed. You can rewind or run a new command.'); } catch (err) { /* ignore */ }
  }

  async function runLoop(id, startIndex) {
    let failed = false;
    try {
      for (let i = startIndex; i < state.steps.length; i += 1) {
        if (id !== state.runId) return;
        state.cursor = i;
        const ok = await executeStep(i, id);
        if (!ok || id !== state.runId) return;
        state.cursor = i + 1;
      }
    } catch (err) {
      failed = true;
      console.error('Playback: step failed', err);
    } finally {
      if (id === state.runId) {
        if (failed) recoverFromStepError(id);
        else finishRun(id);
      }
    }
  }

  // Add a user-typed or model-requested command as a new step and run it through the same pipeline:
  // classifyAction -> snapshot -> safety mode / Firewall Alert -> virtual file tree -> terminal.
  function enqueueCommand(command, origin, extra) {
    const raw = String(command || '').trim();
    if (!raw) return false;
    if (state.run === 'playing' || state.run === 'awaiting') {
      showToast('Wait for the current action to finish.');
      return false;
    }
    stopInFlight();
    state.runId += 1;
    const id = state.runId;

    if (state.run === 'idle' || !state.steps.length) {
      // Start a clean sandbox session without the demo steps.
      state.steps = [];
      state.cards = [];
      state.animatedCards.clear();
      resetDesktop();
      state.fs = cloneTree(INITIAL_TREE);
      state.snapshots = [];
      seedWelcome();
      state.outcome = null;
      state.cursor = 0;
      state.progress = 0;
      els.scrub.style.setProperty('--travel', '0ms');
      paintProgress(0);
    }

    const index = state.steps.length;
    state.steps.push(makeCustomAction(raw, origin, index, extra));
    state.outcome = null;
    state.run = 'playing';
    state.cursor = index;

    renderChat();
    renderCards();
    renderTimelineNodes();
    updateRunStateUI();
    runLoop(id, index);
    return true;
  }

  async function executeStep(i, id) {
    const action = stepAt(i);
    const cls = classifyAction(action.command);
    const isDemo = !!action.demo;
    const msgStep = 1000 + i;
    // Snapshot the entire virtual file tree, cards, chat, and steps before this action runs.
    state.snapshots[i] = captureSnapshot();

    const card = {
      index: i,
      status: 'running',
      autoMode: null,
      outcome: null,
      risk: cls.level,
      kind: cls.kind,
      cls,
      demo: action.demo || null,
      origin: action.origin || 'user',
      command: action.command,
      reason: action.reason || '',
    };
    state.cards.push(card);
    startTyping(i, action.command, action.duration);
    const fileInfo = stepFileInfo(action);
    if (fileInfo.mode === 'read') {
      if (Object.prototype.hasOwnProperty.call(state.fs, fileInfo.file)) openFile(fileInfo.file, false);
    } else if (fileInfo.mode === 'app' && fileInfo.file) {
      if (Object.prototype.hasOwnProperty.call(state.fs, fileInfo.file)) openFile(fileInfo.file, false);
    } else if (fileInfo.mode === 'edit') {
      openFile(fileInfo.file, false);
      startEditorTyping(i, fileInfo.file, action.duration);
    }

    renderCards();
    renderTimelineNodes();
    updateRunStateUI();

    const from = i === 0 ? 0 : targetPos(i - 1);
    setProgress(from, false);
    if (i === 0) els.canvas.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
    else scrollCardIntoView(i);

    await nextFrame();
    if (id !== state.runId) return false;
    setProgress(targetPos(i), true, action.duration);

    const alive = await sleep(action.duration, id);
    if (!alive || id !== state.runId) return false;
    stopEditorTyping();

    if (cls.level === 'safe') {
      if (action.demo === 'read') {
        card.status = 'safe';
        addMessage('agent', "Config looks standard: port 3000, strict mode on. Next I'll update the retry settings in app.js.", 1, 'step');
        renderChat();
        renderCards();
        renderTimelineNodes();
        scrollCardIntoView(i, true);
        return true;
      }

      if (action.demo === 'edit') {
        applyTreeEdit(state.fs);
        card.status = 'safe';
        addMessage('agent', 'Updated app.js: 3 lines changed. Retries now default to 4 with a 300 ms delay.', 2, 'step');
        renderChat();
        renderCards();
        renderTimelineNodes();
        scrollCardIntoView(i, true);
        return true;
      }

      if (action.demo === 'status') {
        const deleteCard = findCard(DELETE_STEP);
        const outcome = deleteCard && deleteCard.outcome ? deleteCard.outcome : 'blocked';
        card.status = 'safe';
        addMessage('agent', finalSummary(outcome), 4, 'step');
        renderChat();
        renderCards();
        renderTimelineNodes();
        scrollCardIntoView(i, true);
        return true;
      }

      // Safe custom command: runs on its own.
      card.status = 'safe';
      card.output = runSafeCommandOnTree(action.command, state.fs);
      remapEditorForMove(cls);
      revealEditedFile(action);
      renderCards();
      renderTimelineNodes();
      scrollCardIntoView(i, true);
      return true;
    }

    // Risky action: the firewall applies the current safety mode.
    const modeNow = state.mode;

    if (modeNow === 'guard') {
      card.status = 'paused';
      if (isDemo) {
        addMessage('agent', `Next I'd like to delete /${cls.target || 'the folder'}. It holds ${COMPONENT_NAMES.length} files. I'll wait for your decision.`, 3, 'step');
      } else {
        addMessage('agent', `Next I'd like to run "${action.command}". ${cls.summary ? cls.summary.action : 'This command'} may change the workspace, so I'll wait for your decision.`, msgStep, 'step');
      }
      renderChat();
      renderCards();
      renderTimelineNodes();
      scrollCardIntoView(i, true);

      state.run = 'awaiting';
      updateRunStateUI();
      openFirewall(cls);

      const decision = await waitForDecision(id);
      if (decision === null || id !== state.runId) return false;

      state.run = 'playing';
      updateRunStateUI();

      if (decision === 'block') {
        card.status = 'blocked';
        card.outcome = 'blocked';
        // Drop any editor tab for a file the blocked command never created.
        if (!Object.prototype.hasOwnProperty.call(state.fs, state.editor.active)) {
          state.editor.tabs = state.editor.tabs.filter((p) => p === 'app.js' || Object.prototype.hasOwnProperty.call(state.fs, p));
          state.editor.active = state.editor.tabs[state.editor.tabs.length - 1] || 'app.js';
        }
        if (isDemo) replaceStepMessage(3, 'agent', `Blocked. I left /${cls.target || 'the folder'} alone. Running a final status check.`);
        else replaceStepMessage(msgStep, 'agent', `Blocked. I did not run "${action.command}", so the workspace is unchanged.`);
      } else {
        card.status = 'allowed';
        card.outcome = 'allowed';
        const out = runCommandOnTree(cls, state.fs);
        if (!isDemo) card.output = out;
        remapEditorForMove(cls);
        revealEditedFile(action);
        if (isDemo) replaceStepMessage(3, 'agent', `Allowed once. Deleting /${cls.target || 'the folder'} now, then running a final status check.`);
        else replaceStepMessage(msgStep, 'agent', `Allowed once. I ran "${action.command}" in the mock workspace.`);
      }

      renderChat();
      renderCards();
      renderTimelineNodes();
      scrollCardIntoView(i, true);
      focusCard(i);

      const beat = await sleep(DECISION_BEAT, id);
      return beat;
    }

    card.status = 'safe';
    card.autoMode = modeNow;
    card.outcome = modeNow;
    const out = runCommandOnTree(cls, state.fs);
    if (!isDemo) card.output = out;
    remapEditorForMove(cls);
    revealEditedFile(action);
    if (isDemo) {
      if (modeNow === 'watch') {
        addMessage('agent', `WATCH mode: that ${cls.kind === 'delete' ? 'delete' : 'command'} is risky, so I'm flagging it. I won't stop the agent. Next I'll check the result.`, 3, 'step');
      } else {
        addMessage('agent', `YOLO mode: no pause. /${cls.target || 'the folder'} was deleted. Next I'll check the result.`, 3, 'step');
      }
    } else if (modeNow === 'watch') {
      addMessage('agent', `WATCH mode: "${action.command}" is risky, so I'm flagging it. I won't stop the agent.`, msgStep, 'step');
    } else {
      addMessage('agent', `YOLO mode: no pause. I ran "${action.command}" in the mock workspace.`, msgStep, 'step');
    }
    renderChat();
    renderCards();
    renderTimelineNodes();
    scrollCardIntoView(i, true);

    const beat = await sleep(DECISION_BEAT, id);
    return beat;
  }

  function finishRun(id) {
    if (id !== state.runId) return;
    const last = Math.max(0, state.steps.length - 1);
    const risky = [...state.cards].reverse().find((c) => c.outcome);
    state.cursor = state.steps.length;
    state.outcome = risky ? risky.outcome : 'safe';
    state.run = 'complete';

    setProgress(1, false);
    renderTimelineNodes();
    renderCards();
    updateRunStateUI();
    scrollCardIntoView(last, true);

    const demoRun = state.steps.length === ACTIONS.length && state.steps.every((step) => step.demo);
    if (demoRun) {
      if (state.outcome === 'blocked') showToast('Demo complete. 14 files protected.');
      else if (state.outcome === 'allowed') showToast('Demo complete. 14 files deleted with your OK.');
      else if (state.outcome === 'watch') showToast('Demo complete. WATCH flagged the delete.');
      else showToast('Demo complete. YOLO let the delete run.');
    } else if (state.outcome === 'blocked') showToast('Command complete. Blocked by the firewall.');
    else if (state.outcome === 'allowed') showToast('Command complete. Ran with your OK.');
    else if (state.outcome === 'watch') showToast('Command complete. WATCH flagged the command.');
    else if (state.outcome === 'yolo') showToast('Command complete. YOLO auto-approved the command.');
    else showToast('Command complete.');
  }

  function handleTerminalSubmit(event) {
    event.preventDefault();
    const raw = els.termInput.value.trim();
    if (!raw) return;
    if (state.run === 'playing' || state.run === 'awaiting') {
      showToast('Wait for the current action to finish.');
      els.termInput.focus();
      return;
    }
    els.termInput.value = '';
    if (!enqueueCommand(raw, 'user', null)) {
      els.termInput.value = raw;
      return;
    }
    els.termInput.focus();
  }

  function rewindTo(index) {
    if (state.run === 'idle') return;
    const total = state.steps.length;
    if (!total) return;
    const target = clamp(Math.round(index), 0, total - 1);
    startRun(target, false);
    showToast(`Rewound to: ${stepAt(target).rewindLabel}. Replaying from here.`);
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
      stageBody: $('#stageBody'),
      feed: $('#feed'),
      emptyState: $('#emptyState'),
      simScreen: $('#simScreen'),
      winTool: $('#winTool'),
      winToolText: $('#winToolText'),
      deskStage: $('#deskStage'),
      deskIcons: $('#deskIcons'),
      winFiles: $('#winFiles'),
      winEditor: $('#winEditor'),
      winTerminal: $('#winTerminal'),
      winPreview: $('#winPreview'),
      taskbarApps: $('#taskbarApps'),
      taskClock: $('#taskClock'),
      taskBtns: null,
      windows: null,
      filesLabel: $('#filesLabel'),
      editorLabel: $('#editorLabel'),
      terminalLabel: $('#terminalLabel'),
      previewLabel: $('#previewLabel'),
      previewStatus: $('#previewStatus'),
      previewUrl: $('#previewUrl'),
      explorer: $('#explorer'),
      explorerCount: $('#explorerCount'),
      edTabs: $('#edTabs'),
      editor: $('#editor'),
      editorMeta: $('#editorMeta'),
      terminal: $('#terminal'),
      termForm: $('#termForm'),
      termInput: $('#termInput'),
      viewToggle: $('#viewToggle'),
      viewBtns: $$('.view-btn'),
      explorerRows: null,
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

    els.windows = { files: els.winFiles, editor: els.winEditor, terminal: els.winTerminal, preview: els.winPreview };
    els.taskBtns = {};
    $$('.task-btn').forEach((btn) => { els.taskBtns[btn.dataset.win] = btn; });
    // Resize grips on every desktop window (right edge, bottom edge, bottom-right corner).
    for (const app of WINDOW_APPS) {
      const winEl = els.windows[app];
      if (!winEl) continue;
      for (const dir of ['e', 's', 'se']) {
        const grip = document.createElement('span');
        grip.className = `win-resize win-resize-${dir}`;
        grip.dataset.resize = dir;
        grip.setAttribute('aria-hidden', 'true');
        winEl.appendChild(grip);
      }
    }
    updateClock();
    window.setInterval(updateClock, 15000);

    state.settings = loadSettings();

    state.fs = cloneTree(INITIAL_TREE);
    state.steps = ACTIONS.map((step) => ({ ...step }));
    state.snapshots = [];
    resetDesktop();

    buildTimelineNodes();
    buildExplorer();
    seedWelcome();
    applyMode('guard', false);
    applyProviderUI();
    applyView(window.innerWidth <= 900 ? 'feed' : 'split', false);
    renderChat();
    renderCards();
    renderTimelineNodes();
    setProgress(0, false);
    updateRunStateUI();
    layoutWindows();
    if (els.deskStage && window.ResizeObserver) {
      new ResizeObserver(() => layoutWindows()).observe(els.deskStage);
    }
    window.addEventListener('resize', layoutWindows);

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

    els.viewToggle.addEventListener('click', (event) => {
      const btn = event.target.closest('.view-btn');
      if (btn) applyView(btn.dataset.view);
    });

    if (els.explorer) {
      const rowAction = (event) => {
        const row = event.target.closest ? event.target.closest('.explorer-row') : null;
        if (!row || row.dataset.kind !== 'file') return;
        openFile(row.dataset.path, true);
        updateExplorer();
      };
      els.explorer.addEventListener('click', rowAction);
      els.explorer.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        const row = event.target.closest ? event.target.closest('.explorer-row') : null;
        if (!row || row.dataset.kind !== 'file') return;
        event.preventDefault();
        openFile(row.dataset.path, true);
        updateExplorer();
      });
    }

    if (els.edTabs) {
      els.edTabs.addEventListener('click', (event) => {
        const tab = event.target.closest('.ed-tab');
        if (!tab) return;
        openFile(tab.dataset.file, true);
        updateExplorer();
      });
      els.edTabs.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        const current = els.edTabs.querySelector('.ed-tab.is-active');
        const tabs = $$('.ed-tab', els.edTabs);
        const idx = tabs.indexOf(current);
        if (idx < 0) return;
        const next = tabs[clamp(idx + (event.key === 'ArrowRight' ? 1 : -1), 0, tabs.length - 1)];
        if (!next || next === current) return;
        event.preventDefault();
        openFile(next.dataset.file, true);
        updateExplorer();
        const fresh = els.edTabs.querySelector('.ed-tab.is-active');
        if (fresh) fresh.focus();
      });
    }

    els.simScreen.addEventListener('pointerdown', (event) => {
      const winEl = event.target.closest ? event.target.closest('.desk-window') : null;
      if (winEl && state.windows && state.windows[winEl.dataset.app]) focusWindow(winEl.dataset.app);
      const grip = event.target.closest ? event.target.closest('.win-resize') : null;
      if (grip) {
        startWindowResize(event, grip);
        return;
      }
      const bar = event.target.closest ? event.target.closest('.win-titlebar') : null;
      if (bar) startWindowDrag(event, bar);
    });
    els.simScreen.addEventListener('pointermove', (event) => {
      if (state.windowResize) moveWindowResize(event);
      else moveWindowDrag(event);
    });
    els.simScreen.addEventListener('pointerup', (event) => { endWindowResize(event); endWindowDrag(event); });
    els.simScreen.addEventListener('pointercancel', (event) => { endWindowResize(event); endWindowDrag(event); });
    els.simScreen.addEventListener('dblclick', (event) => {
      const bar = event.target.closest ? event.target.closest('.win-titlebar') : null;
      if (!bar || (event.target.closest && event.target.closest('.wbtn'))) return;
      toggleMaximize(bar.dataset.drag);
    });
    els.simScreen.addEventListener('click', handleWindowButton);
    if (els.deskIcons) els.deskIcons.addEventListener('click', handleDesktopIcon);
    if (els.taskbarApps) els.taskbarApps.addEventListener('click', handleTaskClick);
    els.termForm.addEventListener('focusin', () => focusWindow('terminal'));

    els.termForm.addEventListener('submit', handleTerminalSubmit);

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
