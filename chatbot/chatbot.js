/*
 * Chat widget. Add to any page with:
 *   <script src="chatbot/chatbot.js" defer></script>      (use ../chatbot/ inside sub-folders)
 *
 * Two modes:
 *   Site data (RAG) - answers from this portal's content. Gemini writes the answer when
 *                     available; otherwise the matching content is shown directly.
 *   Gemini (API)    - general questions sent straight to Gemini.
 */
(function () {
  'use strict';

  var script = document.currentScript;
  if (!script || window.__cgChatLoaded) return;
  window.__cgChatLoaded = true;

  var ASSETS = new URL('./', script.src).href;
  var SITE = new URL('../', script.src).href;
  var STORE = 'cg-chat-v1';
  var SUGGESTIONS = ['Tell me about yourself', 'Questions asked by TCS', 'Percentage questions'];

  var state = { mode: 'rag', open: false, messages: [] };
  try {
    var saved = JSON.parse(sessionStorage.getItem(STORE));
    if (saved && Array.isArray(saved.messages)) state = saved;
  } catch (e) { /* storage unavailable */ }
  function save() {
    try { sessionStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  var css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = ASSETS + 'chatbot.css';

  function el(tag, className, text) {
    var n = document.createElement(tag);
    if (className) n.className = className;
    if (text) n.textContent = text;
    return n;
  }

  /* ---------- markup ---------- */
  var toggle = el('button', 'cg-toggle', 'Ask AI');
  toggle.type = 'button';
  toggle.setAttribute('aria-controls', 'cg-chat');
  toggle.setAttribute('aria-expanded', 'false');

  var panel = el('section', 'cg-chat');
  panel.id = 'cg-chat';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Career assistant');
  panel.innerHTML =
    '<div class="cg-head">' +
      '<strong>Career Assistant</strong>' +
      '<span><button type="button" class="cg-clear">Clear</button>' +
      '<button type="button" class="cg-close" aria-label="Close assistant">&times;</button></span>' +
    '</div>' +
    '<div class="cg-modes" role="group" aria-label="Answer mode">' +
      '<button type="button" data-mode="rag">Site data (RAG)</button>' +
      '<button type="button" data-mode="api">Gemini (API)</button>' +
    '</div>' +
    '<div class="cg-body" aria-live="polite"></div>' +
    '<form class="cg-form" autocomplete="off">' +
      '<input class="cg-input" type="text" maxlength="2000" aria-label="Your question" placeholder="Type your question..." required>' +
      '<button class="cg-send" type="submit">Send</button>' +
    '</form>';

  var body = panel.querySelector('.cg-body');
  var form = panel.querySelector('.cg-form');
  var input = panel.querySelector('.cg-input');
  var send = panel.querySelector('.cg-send');
  var modeButtons = panel.querySelectorAll('[data-mode]');
  var busy = false;
  var session = 0; /* bumps on "Clear" so late replies are discarded */

  /* ---------- rendering (text nodes only, so replies can't inject HTML) ---------- */
  function writeText(target, text) {
    String(text).replace(/^\s*\* /gm, '- ').split(/\*\*([^*\n]+)\*\*/).forEach(function (piece, i) {
      target.appendChild(i % 2 ? el('strong', '', piece) : document.createTextNode(piece));
    });
  }

  function bubble(msg) {
    var m = el('div', 'cg-msg cg-' + msg.role);
    if (msg.role === 'user') m.textContent = msg.text;
    else writeText(m, msg.text);
    if (msg.sources && msg.sources.length) {
      var box = el('div', 'cg-sources', 'From: ');
      msg.sources.forEach(function (s) {
        var a = el('a', '', s.title);
        a.href = new URL(s.url, SITE).href;
        box.appendChild(a);
      });
      m.appendChild(box);
    }
    if (msg.note) m.appendChild(el('div', 'cg-note', msg.note));
    return m;
  }

  function render() {
    body.textContent = '';
    body.appendChild(bubble({
      role: 'model',
      text: 'Hello! Ask me about aptitude, interview prep, resumes, company sets or quizzes.'
    }));
    if (!state.messages.length) {
      var chips = el('div', 'cg-chips');
      SUGGESTIONS.forEach(function (s) {
        var b = el('button', '', s);
        b.type = 'button';
        b.addEventListener('click', function () { ask(s); });
        chips.appendChild(b);
      });
      body.appendChild(chips);
    }
    state.messages.forEach(function (m) { body.appendChild(bubble(m)); });
    if (busy) body.appendChild(el('div', 'cg-msg cg-model cg-typing', 'Thinking...'));
    body.scrollTop = body.scrollHeight;
  }

  function setMode(mode) {
    state.mode = mode === 'api' ? 'api' : 'rag';
    modeButtons.forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === state.mode));
    });
    input.placeholder = state.mode === 'rag' ? 'Ask about this portal’s content...' : 'Ask Gemini anything career-related...';
    save();
  }

  /* ---------- answering ---------- */
  var indexPromise;
  function loadScript(name) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = ASSETS + name;
      s.onload = resolve;
      s.onerror = function () { s.remove(); reject(new Error('Could not load ' + name)); };
      document.head.appendChild(s);
    });
  }
  function localIndex() {
    if (!indexPromise) {
      indexPromise = Promise.all([loadScript('rag.js'), loadScript('knowledge.js')])
        .then(function () { return window.CareerRAG.createIndex(window.CAREER_KB); })
        .catch(function (e) { indexPromise = null; throw e; });
    }
    return indexPromise;
  }

  function callServer(payload) {
    var unavailable = 'Gemini needs the server: run "npm start" or deploy to Netlify.';
    if (location.protocol === 'file:') return Promise.reject(new Error(unavailable));
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 45000);
    return fetch(SITE + 'api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    }).then(function (res) {
      return res.json().then(function (data) {
        if (res.ok && data.reply) return data;
        throw new Error(data.message || unavailable);
      }, function () { throw new Error(unavailable); });
    }, function () {
      throw new Error('Could not reach the chat server.');
    }).finally(function () { clearTimeout(timer); });
  }

  function answer(question, history, mode) {
    return callServer({ message: question, history: history, mode: mode }).then(function (data) {
      return { role: 'model', text: data.reply, sources: data.sources };
    }).catch(function (err) {
      if (mode === 'api') return { role: 'error', text: err.message };
      return localIndex().then(function (index) {
        var rag = window.CareerRAG;
        var local = rag.localAnswer(question, index.search(rag.buildQuery(question, history), 6));
        return {
          role: 'model',
          text: local.reply,
          sources: local.sources,
          note: 'Answered from site data without Gemini. ' + err.message
        };
      }, function () {
        return { role: 'error', text: 'Could not load the site data. Please refresh and try again.' };
      });
    });
  }

  function ask(question) {
    if (busy) return;
    var history = state.messages
      .filter(function (m) { return m.role !== 'error'; })
      .slice(-8)
      .map(function (m) { return { role: m.role, text: m.text }; });
    var current = session;
    state.messages.push({ role: 'user', text: question });
    busy = true;
    send.disabled = true;
    render();
    save();
    answer(question, history, state.mode).then(function (msg) {
      if (current !== session) return;
      state.messages.push(msg);
      state.messages = state.messages.slice(-30);
      busy = false;
      send.disabled = false;
      render();
      /* Show the start of a long reply rather than its end. */
      var last = body.lastElementChild;
      if (last && last.offsetHeight > body.clientHeight) body.scrollTop = last.offsetTop - 8;
      save();
    });
  }

  /* ---------- events ---------- */
  function open(focus) {
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    state.open = true;
    render();
    save();
    if (focus) input.focus();
  }
  function close() {
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    state.open = false;
    save();
    toggle.focus();
  }

  toggle.addEventListener('click', function () { if (panel.hidden) open(true); else close(); });
  panel.querySelector('.cg-close').addEventListener('click', close);
  panel.querySelector('.cg-clear').addEventListener('click', function () {
    session++;
    busy = false;
    send.disabled = false;
    state.messages = [];
    render();
    save();
    input.focus();
  });
  modeButtons.forEach(function (b) {
    b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); input.focus(); });
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var value = input.value.trim();
    if (!value || busy) return;
    input.value = '';
    ask(value);
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) close(); });

  /* Show the widget only once its styles are ready, to avoid a flash of unstyled HTML. */
  css.onload = function () {
    document.body.appendChild(toggle);
    document.body.appendChild(panel);
    /* A reply that was in flight when the page changed will never arrive. */
    var last = state.messages[state.messages.length - 1];
    if (last && last.role === 'user') state.messages.push({ role: 'error', text: 'The reply was interrupted. Please ask again.' });
    setMode(state.mode);
    /* Reopen after following a source link, except on small screens where it would hide the page. */
    if (state.open && window.matchMedia('(min-width: 720px)').matches) open(false);
  };
  document.head.appendChild(css);
})();
