/* ==========================================================================
   Цифровой помощник — Обновлённая интерактивная логика портала
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_KEY = 'digital_assistant_prefs_v3';
  const LEGACY_STORAGE_KEY = 'digital_assistant_prefs_v2';
  const DATA = window.DIGITAL_ASSISTANT_DATA || {};

  const state = {
    fontSize: 'normal',
    contrast: 'default',
    spacing: 'normal',
    completedGuides: [],
    simSolvedIds: [],
    simIndex: 0,
    simResults: {},
    sosScenario: 'code',
    quizIndex: 0,
    quizScore: 0,
    quizBestScore: 0,
    quizAnswered: false,
    familyChecklist: [],
    memoContacts: {
      familyName: '',
      familyPhone: '',
      bankPhone: ''
    }
  };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;
      const strings = (v) => [...new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [])];
      if (['normal', 'large', 'xlarge'].includes(saved.fontSize)) state.fontSize = saved.fontSize;
      if (['default', 'high'].includes(saved.contrast)) state.contrast = saved.contrast;
      if (['normal', 'wide'].includes(saved.spacing)) state.spacing = saved.spacing;
      state.completedGuides = strings(saved.completedGuides);
      state.simSolvedIds = strings(saved.simSolvedIds);
      state.simSolvedIds.forEach((id) => {
        state.simResults[id] = true;
      });
      if (Number.isFinite(saved.quizBestScore)) state.quizBestScore = Math.max(0, saved.quizBestScore);
      state.familyChecklist = strings(saved.familyChecklist);
      Object.keys(state.memoContacts).forEach((key) => {
        const value = saved.memoContacts && saved.memoContacts[key];
        if (typeof value === 'string') state.memoContacts[key] = value.slice(0, 80);
      });
    } catch (_) {
      // Игнорируем ограничения localStorage
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        fontSize: state.fontSize,
        contrast: state.contrast,
        spacing: state.spacing,
        completedGuides: state.completedGuides,
        simSolvedIds: state.simSolvedIds,
        quizBestScore: state.quizBestScore,
        familyChecklist: state.familyChecklist,
        memoContacts: state.memoContacts
      }));
    } catch (_) {
      // Игнорируем ограничения localStorage
    }
  }

  /* --------------------------------------------------------------------------
     1. Панель доступности
     -------------------------------------------------------------------------- */
  function applyAccessibilityPrefs() {
    const root = document.documentElement;
    root.setAttribute('data-font-size', state.fontSize);
    root.setAttribute('data-contrast', state.contrast);
    root.setAttribute('data-spacing', state.spacing);

    document.querySelectorAll('[data-font-btn]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.getAttribute('data-font-btn') === state.fontSize));
    });

    const contrastBtn = document.getElementById('contrast-toggle');
    if (contrastBtn) {
      contrastBtn.setAttribute('aria-pressed', String(state.contrast === 'high'));
    }

    const spacingBtn = document.getElementById('spacing-toggle');
    if (spacingBtn) {
      spacingBtn.setAttribute('aria-pressed', String(state.spacing === 'wide'));
    }
  }

  function initAccessibilityBar() {
    document.querySelectorAll('[data-font-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.fontSize = btn.getAttribute('data-font-btn');
        applyAccessibilityPrefs();
        saveState();
      });
    });

    const contrastBtn = document.getElementById('contrast-toggle');
    if (contrastBtn) {
      contrastBtn.addEventListener('click', () => {
        state.contrast = state.contrast === 'high' ? 'default' : 'high';
        applyAccessibilityPrefs();
        saveState();
      });
    }

    const spacingBtn = document.getElementById('spacing-toggle');
    if (spacingBtn) {
      spacingBtn.addEventListener('click', () => {
        state.spacing = state.spacing === 'wide' ? 'normal' : 'wide';
        applyAccessibilityPrefs();
        saveState();
      });
    }
  }

  /* --------------------------------------------------------------------------
     2. Озвучка текста (Web Speech API, ru-RU)
     -------------------------------------------------------------------------- */
  let activeListenBtn = null;
  let activeUtterance = null;

  function resetListenButtons() {
    document.querySelectorAll('.listen-btn, #tts-global-btn').forEach((btn) => {
      btn.setAttribute('data-speaking', 'false');
      if (btn.id === 'tts-global-btn') {
        btn.setAttribute('aria-pressed', 'false');
        const lbl = btn.querySelector('.tts-label');
        if (lbl) lbl.textContent = 'Озвучить';
      } else {
        const lbl = btn.querySelector('.listen-label');
        if (lbl) lbl.textContent = 'Прослушать раздел';
      }
    });
    activeListenBtn = null;
  }

  function stopSpeech() {
    activeUtterance = null;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    resetListenButtons();
    const status = document.getElementById('tts-status');
    if (status) status.textContent = '';
  }

  function pickRussianVoice() {
    const voices = window.speechSynthesis.getVoices();
    return voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('ru')) || null;
  }

  function extractReadableText(element) {
    const clone = element.cloneNode(true);
    clone.querySelectorAll('button, svg, .no-print, [hidden]').forEach((el) => el.remove());
    return clone.textContent.replace(/\s+/g, ' ').trim();
  }

  function speakElement(element, triggerBtn) {
    const status = document.getElementById('tts-status');
    if (!('speechSynthesis' in window)) {
      if (status) status.textContent = 'Браузер не поддерживает озвучку.';
      return;
    }

    const wasSame = activeListenBtn === triggerBtn && window.speechSynthesis.speaking;
    stopSpeech();
    if (wasSame) return;

    const text = extractReadableText(element);
    if (!text) return;

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ru-RU';
    utterance.rate = 0.94;

    const ruVoice = pickRussianVoice();
    if (ruVoice) utterance.voice = ruVoice;

    activeListenBtn = triggerBtn;
    triggerBtn.setAttribute('data-speaking', 'true');
    if (triggerBtn.id === 'tts-global-btn') {
      triggerBtn.setAttribute('aria-pressed', 'true');
      const lbl = triggerBtn.querySelector('.tts-label');
      if (lbl) lbl.textContent = 'Остановить';
    } else {
      const lbl = triggerBtn.querySelector('.listen-label');
      if (lbl) lbl.textContent = 'Остановить';
    }

    if (status) status.textContent = 'Идёт озвучивание…';

    activeUtterance = utterance;
    utterance.onend = () => {
      if (activeUtterance !== utterance) return;
      resetListenButtons();
      if (status) status.textContent = '';
    };
    utterance.onerror = () => {
      if (activeUtterance !== utterance) return;
      resetListenButtons();
      if (status) status.textContent = 'Не удалось запустить озвучку.';
    };

    window.speechSynthesis.speak(utterance);
  }

  function initSpeech() {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }

    const globalBtn = document.getElementById('tts-global-btn');
    if (globalBtn) {
      globalBtn.addEventListener('click', () => {
        const mainEl = document.getElementById('main-content');
        if (mainEl) speakElement(mainEl, globalBtn);
      });
    }

    document.querySelectorAll('.listen-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const selector = btn.getAttribute('data-listen-target');
        const target = selector ? document.querySelector(selector) : btn.closest('section');
        if (target) speakElement(target, btn);
      });
    });

    window.addEventListener('beforeunload', stopSpeech);
  }

  /* --------------------------------------------------------------------------
     3. Мобильное меню
     -------------------------------------------------------------------------- */
  function initMobileNav() {
    const toggle = document.getElementById('nav-toggle');
    const wrap = document.getElementById('site-nav-wrap');
    if (!toggle || !wrap) return;

    toggle.addEventListener('click', () => {
      const isOpen = wrap.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', String(isOpen));
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !wrap.classList.contains('is-open')) return;
      wrap.classList.remove('is-open');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.focus();
    });
  }

  /* --------------------------------------------------------------------------
     4. Интерактивный мастер-помощник «Что сейчас случилось?» (index.html)
     -------------------------------------------------------------------------- */
  function initAssistantWizard() {
    const root = document.getElementById('assistant-wizard');
    const tree = DATA.assistantTree;
    if (!root || !tree) return;

    const categoryMeta = [
      {
        key: 'call',
        title: 'Мне звонит незнакомец',
        desc: 'Якобы банк, полиция, оператор, поликлиника или служба доставки',
        icon: 'phone',
        danger: false
      },
      {
        key: 'message',
        title: 'Пришло СМС или сообщение в чате',
        desc: 'От Госуслуг, банка, незнакомого номера или от знакомого в мессенджере',
        icon: 'chat',
        danger: false
      },
      {
        key: 'link',
        title: 'Прислали ссылку, выплату или файл',
        desc: 'Конкурс голосования, «компенсация», файл .apk или ввод карты',
        icon: 'link',
        danger: false
      },
      {
        key: 'happened',
        title: 'Я уже назвал код или перевёл деньги',
        desc: 'Нужен срочный пошаговый план спасения на первые 15 минут',
        icon: 'alert',
        danger: true
      }
    ];

    function getIconSvg(name) {
      if (name === 'phone') {
        return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
      }
      if (name === 'chat') {
        return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
      }
      if (name === 'link') {
        return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
      }
      return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
    }

    function renderStep1() {
      root.innerHTML = `
        <span class="assistant-step-label">Шаг 1 из 2 • Выберите ситуацию</span>
        <h3>Что произошло прямо сейчас?</h3>
        <p class="lead">Нажмите на подходящий вариант — помощник сразу подскажет, есть ли риск обмана и что делать.</p>
        <div class="assistant-choices">
          ${categoryMeta.map((item) => `
            <button type="button" class="assistant-choice" data-wizard-cat="${item.key}">
              <span class="assistant-choice__icon ${item.danger ? 'assistant-choice__icon--danger' : ''}">
                ${getIconSvg(item.icon)}
              </span>
              <span>
                <span class="assistant-choice__title">${item.title}</span>
                <span class="assistant-choice__desc">${item.desc}</span>
              </span>
            </button>
          `).join('')}
        </div>
      `;

      root.querySelectorAll('[data-wizard-cat]').forEach((btn) => {
        btn.addEventListener('click', () => renderStep2(btn.getAttribute('data-wizard-cat')));
      });
    }

    function renderStep2(catKey) {
      const branch = tree[catKey];
      if (!branch) return;

      root.innerHTML = `
        <span class="assistant-step-label">Шаг 2 из 2 • Уточнение</span>
        <h3>${escapeHtml(branch.title)}</h3>
        <div class="assistant-choices">
          ${branch.options.map((opt) => `
            <button type="button" class="assistant-choice" data-wizard-opt="${opt.id}">
              <span>
                <span class="assistant-choice__title">${escapeHtml(opt.title)}</span>
                <span class="assistant-choice__desc">${escapeHtml(opt.desc)}</span>
              </span>
            </button>
          `).join('')}
        </div>
        <div style="margin-top: 16px;">
          <button type="button" class="btn btn-secondary btn-sm" id="wizard-back-btn">← Назад к выбору ситуации</button>
        </div>
      `;

      document.getElementById('wizard-back-btn').addEventListener('click', renderStep1);
      root.querySelectorAll('[data-wizard-opt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const optId = btn.getAttribute('data-wizard-opt');
          const opt = branch.options.find((o) => o.id === optId);
          if (opt) renderVerdict(catKey, opt);
        });
      });
    }

    function renderVerdict(catKey, opt) {
      const levelClass = opt.level === 'safe'
        ? 'assistant-verdict--safe'
        : opt.level === 'warn'
          ? 'assistant-verdict--warn'
          : 'assistant-verdict--danger';

      const tagClass = opt.level === 'safe'
        ? 'tag--teal'
        : opt.level === 'warn'
          ? 'tag--gold'
          : 'tag--danger';

      const tagLabel = opt.level === 'safe'
        ? 'Риск низкий'
        : opt.level === 'warn'
          ? 'Требует проверки'
          : 'Опасность обмана';

      root.innerHTML = `
        <span class="tag ${tagClass}">${tagLabel}</span>
        <div class="assistant-verdict ${levelClass}">
          <h3 style="margin-bottom: 8px;">${escapeHtml(opt.verdictTitle)}</h3>
          <p style="margin: 0 0 12px 0;">${escapeHtml(opt.summary)}</p>
          <strong>Что сделать прямо сейчас:</strong>
          <ol style="margin: 8px 0 0 0; padding-left: 20px; display: flex; flex-direction: column; gap: 6px;">
            ${opt.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
          </ol>
          <div class="assistant-verdict__actions">
            <a href="${opt.primaryLink.href}" class="btn ${opt.level === 'danger' ? 'btn-danger' : 'btn-primary'} btn-sm">${escapeHtml(opt.primaryLink.label)}</a>
            <a href="${opt.secondaryLink.href}" class="btn btn-secondary btn-sm">${escapeHtml(opt.secondaryLink.label)}</a>
          </div>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:10px; margin-top: 16px;">
          <button type="button" class="btn btn-secondary btn-sm" id="wizard-prev-btn">← Другой вариант ответа</button>
          <button type="button" class="btn btn-secondary btn-sm" id="wizard-reset-btn">Проверить новую ситуацию</button>
        </div>
      `;

      document.getElementById('wizard-prev-btn').addEventListener('click', () => renderStep2(catKey));
      document.getElementById('wizard-reset-btn').addEventListener('click', renderStep1);
    }

    renderStep1();
  }

  /* --------------------------------------------------------------------------
     5. Панель «Индекс защиты семьи» (index.html)
     -------------------------------------------------------------------------- */
  function updateProtectionIndexUI() {
    const percentEl = document.getElementById('protection-percent');
    if (!percentEl) return;

    const totalGuides = 5;
    const totalSims = (DATA.simulatorScenarios && DATA.simulatorScenarios.length) || 8;
    const totalQuiz = (DATA.quizQuestions && DATA.quizQuestions.length) || 8;
    const totalFamily = 4;

    const guidesDone = Math.min(state.completedGuides.length, totalGuides);
    const simsDone = Math.min(state.simSolvedIds.length, totalSims);
    const quizBest = Math.min(state.quizBestScore, totalQuiz);
    const familyDone = Math.min(state.familyChecklist.length, totalFamily);

    const score = Math.round(
      (familyDone / totalFamily) * 60 +
      (guidesDone / totalGuides) * 20 +
      (simsDone / totalSims) * 10 +
      (quizBest / totalQuiz) * 10
    );

    percentEl.textContent = `${score}%`;

    const fillEl = document.getElementById('protection-fill');
    if (fillEl) fillEl.style.width = `${score}%`;

    const badgeEl = document.getElementById('protection-level-badge');
    if (badgeEl) {
      if (score >= 80) badgeEl.textContent = 'Надёжная семейная защита';
      else if (score >= 45) badgeEl.textContent = 'Базовая защита настроена';
      else badgeEl.textContent = 'Начальный уровень защиты';
    }

    const statGuides = document.getElementById('stat-guides');
    const statSim = document.getElementById('stat-sim');
    const statQuiz = document.getElementById('stat-quiz');
    if (statGuides) statGuides.textContent = `${guidesDone} из ${totalGuides}`;
    if (statSim) statSim.textContent = `${simsDone} из ${totalSims}`;
    if (statQuiz) statQuiz.textContent = `${quizBest} из ${totalQuiz}`;

    document.querySelectorAll('[data-family-check]').forEach((cb) => {
      const id = cb.getAttribute('data-family-check');
      cb.checked = state.familyChecklist.includes(id);
    });
  }

  function initProtectionIndex() {
    const checkboxes = document.querySelectorAll('[data-family-check]');
    if (!checkboxes.length && !document.getElementById('protection-percent')) return;

    checkboxes.forEach((cb) => {
      cb.addEventListener('change', () => {
        const id = cb.getAttribute('data-family-check');
        const idx = state.familyChecklist.indexOf(id);
        if (cb.checked && idx === -1) state.familyChecklist.push(id);
        else if (!cb.checked && idx !== -1) state.familyChecklist.splice(idx, 1);
        saveState();
        updateProtectionIndexUI();
      });
    });

    updateProtectionIndexUI();
  }

  /* --------------------------------------------------------------------------
     6. Фильтрация схем обмана (schemes.html) — поддержка мульти-категорий
     -------------------------------------------------------------------------- */
  function initSchemeFilters() {
    const buttons = document.querySelectorAll('[data-scheme-filter]');
    const cards = document.querySelectorAll('[data-scheme-category]');
    if (!buttons.length || !cards.length) return;

    function matchesCategory(card, filter) {
      if (filter === 'all') return true;
      const cats = (card.getAttribute('data-scheme-category') || '').trim().split(/\s+/);
      return cats.includes(filter);
    }

    const countEl = document.getElementById('schemes-visible-count');

    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const filter = btn.getAttribute('data-scheme-filter');
        buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        let shown = 0;
        cards.forEach((card) => {
          const visible = matchesCategory(card, filter);
          card.hidden = !visible;
          if (visible) shown += 1;
        });
        if (countEl) countEl.textContent = `Показано схем: ${shown} из ${cards.length}`;
      });
    });
  }

  /* --------------------------------------------------------------------------
     7. Уроки защиты (guides.html)
     -------------------------------------------------------------------------- */
  function updateGuideProgressUI() {
    const tabs = document.querySelectorAll('.guide-tab');
    if (!tabs.length) return;

    const total = tabs.length;
    const doneCount = Array.from(tabs).filter((t) => state.completedGuides.includes(t.getAttribute('data-guide'))).length;

    const textEl = document.getElementById('guides-progress-text');
    const fillEl = document.getElementById('guides-progress-fill');
    if (textEl) textEl.textContent = `Изучено уроков: ${doneCount} из ${total}`;
    if (fillEl && total > 0) fillEl.style.width = `${Math.round((doneCount / total) * 100)}%`;

    tabs.forEach((tab) => {
      const id = tab.getAttribute('data-guide');
      const badge = tab.querySelector('.guide-tab__done');
      if (badge) badge.hidden = !state.completedGuides.includes(id);
    });

    document.querySelectorAll('.mark-guide-done').forEach((btn) => {
      const id = btn.getAttribute('data-guide-id');
      const isDone = state.completedGuides.includes(id);
      btn.setAttribute('aria-pressed', String(isDone));
      btn.textContent = isDone ? '✓ Урок изучен (нажмите, чтобы снять)' : 'Отметить урок как изученный';
      btn.classList.toggle('btn-primary', !isDone);
      btn.classList.toggle('btn-secondary', isDone);
    });
  }

  function initGuides() {
    const tabs = document.querySelectorAll('.guide-tab');
    const panels = document.querySelectorAll('.guide-panel');
    if (!tabs.length) return;

    function activateTab(target) {
      tabs.forEach((t) => {
        const selected = t.getAttribute('data-guide') === target;
        t.setAttribute('aria-selected', String(selected));
        t.tabIndex = selected ? 0 : -1;
      });
      panels.forEach((p) => {
        p.hidden = p.getAttribute('data-guide-panel') !== target;
      });
    }

    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => {
        activateTab(tab.getAttribute('data-guide'));
      });

      tab.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const nextIdx = e.key === 'ArrowRight'
          ? (idx + 1) % tabs.length
          : (idx - 1 + tabs.length) % tabs.length;
        tabs[nextIdx].focus();
        tabs[nextIdx].click();
      });
    });

    const params = new URLSearchParams(window.location.search);
    const requestedTab = params.get('tab');
    const knownTab = Array.from(tabs).some((t) => t.getAttribute('data-guide') === requestedTab);
    activateTab(knownTab ? requestedTab : tabs[0].getAttribute('data-guide'));

    document.querySelectorAll('.mark-guide-done').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-guide-id');
        const idx = state.completedGuides.indexOf(id);
        if (idx === -1) state.completedGuides.push(id);
        else state.completedGuides.splice(idx, 1);
        updateGuideProgressUI();
        saveState();
      });
    });

    updateGuideProgressUI();
  }

  /* --------------------------------------------------------------------------
     8. Тренажёр «Распознай обман» (simulator.html)
     -------------------------------------------------------------------------- */
  function renderSimulatorDots() {
    const container = document.getElementById('sim-dots');
    if (!container || !DATA.simulatorScenarios) return;
    container.innerHTML = '';

    DATA.simulatorScenarios.forEach((sc, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sim-dot';
      btn.textContent = String(idx + 1);
      btn.setAttribute('aria-label', `Ситуация ${idx + 1}: ${sc.channel}`);
      if (idx === state.simIndex) btn.setAttribute('aria-current', 'true');
      if (state.simResults[sc.id] === true || state.simSolvedIds.includes(sc.id)) {
        btn.classList.add('is-solved');
      }
      btn.addEventListener('click', () => {
        state.simIndex = idx;
        renderSimulator(false, null);
      });
      container.appendChild(btn);
    });
  }

  function buildMessageFragment(parts, revealFlags) {
    const frag = document.createDocumentFragment();
    parts.forEach((part) => {
      if (typeof part === 'string') {
        frag.appendChild(document.createTextNode(part));
      } else if (part && part.text) {
        if (revealFlags) {
          const span = document.createElement('span');
          span.className = 'red-flag-highlight';
          span.title = part.flag || '';
          span.textContent = part.text;
          frag.appendChild(span);
        } else {
          frag.appendChild(document.createTextNode(part.text));
        }
      }
    });
    return frag;
  }

  function updateSimulatorScore() {
    const badge = document.getElementById('sim-score-badge');
    if (!badge || !DATA.simulatorScenarios) return;
    const total = DATA.simulatorScenarios.length;
    const solved = state.simSolvedIds.length;
    badge.textContent = `Распознано верно: ${solved} из ${total}`;
  }

  function renderSimulator(revealFlags = false, userGuessedScam = null) {
    if (!DATA.simulatorScenarios) return;
    const sc = DATA.simulatorScenarios[state.simIndex];
    if (!sc) return;

    renderSimulatorDots();
    updateSimulatorScore();

    document.getElementById('sim-channel').textContent = sc.channel;
    document.getElementById('sim-sender').textContent = sc.sender;

    const bubble = document.getElementById('sim-bubble');
    bubble.className = 'message-bubble' + (sc.isCall ? ' message-bubble--call' : '');
    const msgEl = document.getElementById('sim-message');
    msgEl.innerHTML = '';
    msgEl.appendChild(buildMessageFragment(sc.messageParts, revealFlags));

    const feedbackEl = document.getElementById('sim-feedback');
    const btnScam = document.getElementById('sim-btn-scam');
    const btnSafe = document.getElementById('sim-btn-safe');

    if (userGuessedScam === null) {
      feedbackEl.hidden = true;
      feedbackEl.innerHTML = '';
      btnScam.disabled = false;
      btnSafe.disabled = false;
    } else {
      const isCorrect = userGuessedScam === sc.isScam;
      state.simResults[sc.id] = isCorrect;
      if (isCorrect && !state.simSolvedIds.includes(sc.id)) {
        state.simSolvedIds.push(sc.id);
        saveState();
      }
      renderSimulatorDots();
      updateSimulatorScore();

      btnScam.disabled = true;
      btnSafe.disabled = true;

      feedbackEl.hidden = false;
      feedbackEl.className = 'sim-feedback ' + (isCorrect ? 'sim-feedback--correct' : 'sim-feedback--wrong');

      const heading = isCorrect
        ? '✓ Отлично! Вы всё определили верно.'
        : sc.isScam
          ? '✕ Будьте внимательны — это уловка мошенников.'
          : '✕ Здесь подвоха нет — это безопасное обращение.';

      const flagsHtml = sc.flags.map((f) => `<li>${escapeHtml(f)}</li>`).join('');
      const hasNext = state.simIndex < DATA.simulatorScenarios.length - 1;

      feedbackEl.innerHTML = `
        <strong>${heading}</strong>
        <p style="margin: 8px 0;"><strong>${escapeHtml(sc.verdictTitle)}.</strong> ${escapeHtml(sc.explanation)}</p>
        <ul style="margin: 10px 0 0 0; padding-left: 20px;">${flagsHtml}</ul>
        <p style="margin: 12px 0 16px;"><strong>Как поступить:</strong> ${escapeHtml(sc.safeAction)}</p>
        <button type="button" class="btn btn-primary btn-sm" id="sim-next-btn">
          ${hasNext ? 'Следующая ситуация →' : 'Пройти тренажёр с начала'}
        </button>
      `;

      document.getElementById('sim-next-btn').addEventListener('click', () => {
        state.simIndex = hasNext ? state.simIndex + 1 : 0;
        renderSimulator(false, null);
      });
    }
  }

  function initSimulator() {
    const btnScam = document.getElementById('sim-btn-scam');
    const btnSafe = document.getElementById('sim-btn-safe');
    if (!btnScam || !btnSafe) return;

    btnScam.addEventListener('click', () => renderSimulator(true, true));
    btnSafe.addEventListener('click', () => renderSimulator(true, false));
    renderSimulator(false, null);
  }

  /* --------------------------------------------------------------------------
     9. Тест «Проверьте себя» (simulator.html) — исправленный фидбек при ошибке
     -------------------------------------------------------------------------- */
  function renderQuiz() {
    const questions = DATA.quizQuestions;
    const card = document.getElementById('quiz-card');
    const resultBox = document.getElementById('quiz-result');
    if (!card || !resultBox || !questions) return;

    if (state.quizIndex >= questions.length) {
      card.hidden = true;
      resultBox.hidden = false;
      if (state.quizScore > state.quizBestScore) {
        state.quizBestScore = state.quizScore;
        saveState();
      }
      const ratio = state.quizScore / questions.length;
      const praise = ratio >= 0.75
        ? 'Отличный результат! Вы уверенно распознаёте уловки мошенников.'
        : 'Хорошее начало! Рекомендуем ещё раз заглянуть в раздел «Схемы обмана» и попробовать снова.';
      document.getElementById('quiz-score-text').textContent =
        `Вы ответили правильно на ${state.quizScore} из ${questions.length} вопросов. ${praise}`;
      return;
    }

    card.hidden = false;
    resultBox.hidden = true;
    state.quizAnswered = false;

    const q = questions[state.quizIndex];
    document.getElementById('quiz-progress').textContent =
      `Вопрос ${state.quizIndex + 1} из ${questions.length}`;
    document.getElementById('quiz-question-text').textContent = q.question;

    const optionsEl = document.getElementById('quiz-options');
    optionsEl.innerHTML = '';

    const feedbackEl = document.getElementById('quiz-feedback');
    feedbackEl.hidden = true;
    feedbackEl.innerHTML = '';

    q.options.forEach((optText, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quiz-option';
      btn.textContent = `${idx + 1}. ${optText}`;
      btn.addEventListener('click', () => handleQuizAnswer(idx, btn));
      optionsEl.appendChild(btn);
    });
  }

  function handleQuizAnswer(selectedIndex, clickedBtn) {
    if (state.quizAnswered) return;
    state.quizAnswered = true;

    const q = DATA.quizQuestions[state.quizIndex];
    const buttons = document.querySelectorAll('#quiz-options .quiz-option');
    buttons.forEach((b, idx) => {
      b.disabled = true;
      if (idx === q.correctIndex) b.classList.add('is-correct');
    });

    const isCorrect = selectedIndex === q.correctIndex;
    if (isCorrect) state.quizScore += 1;
    else clickedBtn.classList.add('is-wrong');

    const feedbackEl = document.getElementById('quiz-feedback');
    feedbackEl.hidden = false;
    feedbackEl.className = 'sim-feedback ' + (isCorrect ? 'sim-feedback--correct' : 'sim-feedback--wrong');
    const verdictPrefix = isCorrect
      ? '✓ Верно!'
      : `✕ Неверно — правильный вариант №${q.correctIndex + 1}.`;

    const isLast = state.quizIndex === DATA.quizQuestions.length - 1;
    feedbackEl.innerHTML = `
      <strong style="display:block; margin-bottom: 6px;">${verdictPrefix}</strong>
      <p style="margin: 0 0 14px 0;">${escapeHtml(q.explanation)}</p>
      <button type="button" class="btn btn-primary btn-sm" id="quiz-next-btn">
        ${isLast ? 'Посмотреть итог' : 'Следующий вопрос →'}
      </button>
    `;

    document.getElementById('quiz-next-btn').addEventListener('click', () => {
      state.quizIndex += 1;
      renderQuiz();
    });
  }

  function initQuiz() {
    const restartBtn = document.getElementById('quiz-restart-btn');
    if (!document.getElementById('quiz-card')) return;
    if (restartBtn) {
      restartBtn.addEventListener('click', () => {
        state.quizIndex = 0;
        state.quizScore = 0;
        renderQuiz();
      });
    }
    renderQuiz();
  }

  /* --------------------------------------------------------------------------
     10. Словарь терминов с поиском (glossary.html)
     -------------------------------------------------------------------------- */
  function renderGlossary(query = '') {
    const listEl = document.getElementById('glossary-list');
    if (!listEl || !DATA.glossaryTerms) return;

    const q = query.trim().toLowerCase();
    const filtered = DATA.glossaryTerms.filter((item) =>
      !q ||
      item.term.toLowerCase().includes(q) ||
      item.plain.toLowerCase().includes(q) ||
      item.tag.toLowerCase().includes(q)
    );

    if (!filtered.length) {
      listEl.innerHTML = '<div class="card"><p style="margin:0;">По вашему запросу ничего не найдено. Попробуйте очистить поиск.</p></div>';
      return;
    }

    listEl.innerHTML = filtered.map((item) => `
      <article class="card card--navy-top">
        <div class="card-meta">
          <span class="tag">${escapeHtml(item.tag)}</span>
        </div>
        <h3 style="margin-bottom: 4px;">${escapeHtml(item.term)}</h3>
        <p style="margin: 0; color: var(--text-secondary);">${escapeHtml(item.plain)}</p>
      </article>
    `).join('');
  }

  function initGlossary() {
    const searchInput = document.getElementById('glossary-search');
    const listEl = document.getElementById('glossary-list');
    if (!listEl) return;

    renderGlossary('');
    if (searchInput) {
      searchInput.addEventListener('input', () => renderGlossary(searchInput.value));
    }
  }

  /* --------------------------------------------------------------------------
     11. Экстренная помощь и Памятка (emergency.html)
     -------------------------------------------------------------------------- */
  function renderSosPlan(key) {
    state.sosScenario = key;
    const plan = DATA.emergencyPlans && DATA.emergencyPlans[key];
    if (!plan) return;

    document.querySelectorAll('.sos-scenario-btn').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.getAttribute('data-sos') === key));
    });

    document.getElementById('sos-title').textContent = plan.title;
    document.getElementById('sos-subtitle').textContent = plan.subtitle;

    const list = document.getElementById('sos-checklist');
    list.innerHTML = '';

    plan.steps.forEach((stepText, idx) => {
      const li = document.createElement('li');
      li.className = 'sos-item';
      const id = `sos-step-${key}-${idx}`;
      li.innerHTML = `
        <label for="${id}">
          <input type="checkbox" id="${id}">
          <span><strong>Шаг ${idx + 1}.</strong> ${escapeHtml(stepText)}</span>
        </label>
      `;
      list.appendChild(li);
    });
  }

  function initSosAndMemo() {
    const sosBtns = document.querySelectorAll('.sos-scenario-btn');
    if (sosBtns.length) {
      sosBtns.forEach((btn) => {
        btn.addEventListener('click', () => renderSosPlan(btn.getAttribute('data-sos')));
      });
      const params = new URLSearchParams(window.location.search);
      const requestedPlan = params.get('plan');
      const initialPlan = (requestedPlan && DATA.emergencyPlans && Object.prototype.hasOwnProperty.call(DATA.emergencyPlans, requestedPlan))
        ? requestedPlan
        : 'code';
      renderSosPlan(initialPlan);
    }

    const fields = [
      { id: 'memo-family-name', key: 'familyName' },
      { id: 'memo-family-phone', key: 'familyPhone' },
      { id: 'memo-bank-phone', key: 'bankPhone' }
    ];

    fields.forEach(({ id, key }) => {
      const input = document.getElementById(id);
      if (!input) return;
      input.value = state.memoContacts[key] || '';
      input.addEventListener('input', () => {
        state.memoContacts[key] = input.value;
        saveState();
      });
    });

    const printBtn = document.getElementById('print-memo-btn');
    if (printBtn) {
      printBtn.addEventListener('click', () => window.print());
    }
  }

  /* --------------------------------------------------------------------------
     12. Расширенный анализатор сообщений и ссылок (about.html)
     -------------------------------------------------------------------------- */
  function buildHighlightedTextHtml(originalText, patterns) {
    const matches = [];
    patterns.forEach((rx) => {
      const globalRx = new RegExp(rx.source, 'gi');
      let m;
      while ((m = globalRx.exec(originalText)) !== null) {
        if (m[0]) {
          matches.push({ start: m.index, end: m.index + m[0].length });
        }
        if (m[0].length === 0) globalRx.lastIndex += 1;
      }
    });

    if (!matches.length) return escapeHtml(originalText);

    matches.sort((a, b) => a.start - b.start || b.end - a.end);
    const merged = [];
    matches.forEach((curr) => {
      const prev = merged[merged.length - 1];
      if (!prev || curr.start > prev.end) {
        merged.push({ start: curr.start, end: curr.end });
      } else if (curr.end > prev.end) {
        prev.end = curr.end;
      }
    });

    let html = '';
    let cursor = 0;
    merged.forEach((range) => {
      html += escapeHtml(originalText.slice(cursor, range.start));
      html += `<span class="red-flag-highlight">${escapeHtml(originalText.slice(range.start, range.end))}</span>`;
      cursor = range.end;
    });
    html += escapeHtml(originalText.slice(cursor));
    return html;
  }

  function initPhraseChecker() {
    const form = document.getElementById('phrase-check-form');
    const input = document.getElementById('phrase-input');
    const result = document.getElementById('phrase-result');
    if (!form || !input || !result) return;

    const rules = [
      {
        regex: /безопасн[а-яё]*\s+сч[её]т|резервн[а-яё]*\s+сч[её]т|защищ[её]нн[а-яё]*\s+сч[её]т/i,
        msg: 'Упоминается «безопасный» или «резервный» счёт — таких счетов в банках не существует.'
      },
      {
        regex: /код\s+из\s+смс|продикту[а-яё]*\s+(?:\d+\s+)?(?:цифр|код)|продиктов[а-яё]*\s+(?:\d+\s+)?(?:цифр|код)|наз(?:ов[а-яё]*|вать)\s+(?:\d+\s+)?(?:цифр|код)|смс-?код|4\s+цифр|6\s+цифр/i,
        msg: 'Запрашивают цифры или код из СМС — называть его по телефону нельзя никогда.'
      },
      {
        regex: /центробанк|цб\s+рф|следовател|прокуратур|фсб|мвд|полици[а-яё]*|служб[а-яё]*\s+безопасност/i,
        msg: 'Ссылаются на Центробанк, службу безопасности или правоохранительные органы — положите трубку.'
      },
      {
        regex: /срочно|прямо\s+сейчас|немедленно|заблокир[а-яё]*|осталось\s+\d+\s+минут|никому\s+не\s+говор|тайна/i,
        msg: 'Используют спешку, угрозу блокировки или требуют никому не рассказывать — верный приём манипуляции.'
      },
      {
        regex: /продлен[а-яё]*\s+(?:договор|сим)|продлить\s+(?:договор|сим)|истека[а-яё]*\s+(?:срок|договор)|сим-?карт|договор\s+связи|полис\s+омс|замен[а-яё]*\s+(?:домофон|сч[её]тчик)|электронн[а-яё]*\s+очеред/i,
        msg: 'Предлог «продления сим-карты / полиса» или «замены домофона / счётчиков» часто используют для кражи доступа к Госуслугам.'
      },
      {
        regex: /\.apk\b|anydesk|teamviewer|rustdesk|удалённ[а-яё]*\s+доступ|удаленн[а-яё]*\s+доступ|установ[а-яё]*\s+(?:программ|приложен)/i,
        msg: 'Упоминается файл .apk или программа удалённого доступа — устанавливать их по просьбе звонящих нельзя.'
      },
      {
        regex: /\bcvc\b|\bcvv\b|(?:три|3)\s+цифр[а-яё]*\s+(?:с|на)\s+оборот|обратн[а-яё]*\s+сторон[а-яё]*\s+карт|срок\s+действи[а-яё]*\s+карт|пин-?код/i,
        msg: 'Просят три цифры с оборота карты (CVC), срок действия или ПИН-код — для получения перевода они не нужны.'
      },
      {
        regex: /проголосуй|конкурс[а-яё]*\s+рисунк|одолж[а-яё]*\s+до\s+завтра|разбил[а-яё]*\s+телефон|срочно\s+перевед|(?:скинь|кинь|одолжи)[а-яё]*\s+(?:мне\s+)?(?:денег|деньги)/i,
        msg: 'Типичная фраза со взломанного аккаунта знакомого в мессенджере — сначала позвоните человеку голосом.'
      },
      {
        regex: /компенсаци[а-яё]*\s+пенсионер|выплат[а-яё]*\s+каждому|выигрыш|вы\s+выиграли|приз\s+за\s+опрос/i,
        msg: 'Обещают лёгкую «компенсацию» или выигрыш — проверяйте льготы только на gosuslugi.ru или в МФЦ.'
      },
      {
        regex: /(?:https?:\/\/)?[a-z0-9.-]+\.(?:xyz|top|click|online|site|club|icu|vip|buzz)\b|(?:gosuslugi|sber|vtb)-[a-z0-9.-]+/i,
        msg: 'Обнаружена подозрительная ссылка или поддельный домен (.xyz, .top, .online и похожие).'
      },
      {
        regex: /(?:\+7|8)\s*\(?\s*9\d{2}\s*\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}/i,
        msg: 'В тексте указан обычный мобильный номер — официальные организации и Госуслуги не принимают звонки поддержки на мобильные номера.'
      }
    ];

    function runCheck() {
      const rawText = input.value.trim();
      if (!rawText) {
        result.hidden = false;
        result.className = 'sim-feedback';
        result.innerHTML = '<strong>Введите текст сообщения или перескажите, что сказал звонящий.</strong>';
        return;
      }

      const matchedRules = rules.filter((rule) => rule.regex.test(rawText));
      result.hidden = false;

      if (matchedRules.length) {
        const isHigh = matchedRules.length >= 2;
        result.className = 'sim-feedback ' + (isHigh ? 'sim-feedback--wrong' : 'sim-feedback--warn');
        const highlightedHtml = buildHighlightedTextHtml(
          rawText,
          matchedRules.map((r) => r.regex)
        );
        const itemsHtml = matchedRules.map((m) => `<li>${escapeHtml(m.msg)}</li>`).join('');
        result.innerHTML = `
          <strong>${isHigh ? 'Высокий риск мошенничества' : 'Обнаружен тревожный признак'} (совпадений: ${matchedRules.length})</strong>
          <div class="checker-preview" aria-label="Подсвеченные опасные фрагменты">${highlightedHtml}</div>
          <ul style="margin: 10px 0; padding-left: 20px;">${itemsHtml}</ul>
          <p style="margin: 0;"><strong>Что делать:</strong> не передавайте коды, не переходите по ссылкам и не переводите деньги. При сомнении позвоните родным или в банк по номеру с оборота карты.</p>
        `;
      } else {
        result.className = 'sim-feedback sim-feedback--correct';
        result.innerHTML = `
          <strong>Явных шаблонных слов не найдено, но сохраняйте бдительность.</strong>
          <p style="margin: 8px 0 0 0;">Если от вас всё же ждут деньги, пароль, СМС-код, три цифры с оборота карты или переход по неизвестной ссылке — обязательно проверьте информацию через близких или официальный номер организации.</p>
        `;
      }
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      runCheck();
    });

    document.querySelectorAll('[data-checker-sample]').forEach((btn) => {
      btn.addEventListener('click', () => {
        input.value = btn.getAttribute('data-checker-sample') || '';
        runCheck();
      });
    });
  }

  /* --------------------------------------------------------------------------
     Запуск
     -------------------------------------------------------------------------- */
  document.addEventListener('DOMContentLoaded', () => {
    loadState();
    applyAccessibilityPrefs();
    initAccessibilityBar();
    initSpeech();
    initMobileNav();
    initAssistantWizard();
    initProtectionIndex();
    initSchemeFilters();
    initGuides();
    initSimulator();
    initQuiz();
    initGlossary();
    initSosAndMemo();
    initPhraseChecker();
  });
})();
