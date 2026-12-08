/* ==========================================================================
   Цифровой помощник — Общая логика для всех 7 страниц сайта
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_KEY = 'digital_assistant_prefs_v2';
  const DATA = window.DIGITAL_ASSISTANT_DATA || {};

  const state = {
    fontSize: 'normal',
    contrast: 'default',
    spacing: 'normal',
    completedGuides: [],
    simIndex: 0,
    simResults: {},
    sosScenario: 'code',
    quizIndex: 0,
    quizScore: 0,
    quizAnswered: false,
    memoContacts: {
      familyName: '',
      familyPhone: '',
      bankPhone: ''
    }
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved.fontSize) state.fontSize = saved.fontSize;
      if (saved.contrast) state.contrast = saved.contrast;
      if (saved.spacing) state.spacing = saved.spacing;
      if (Array.isArray(saved.completedGuides)) state.completedGuides = saved.completedGuides;
      if (saved.memoContacts) {
        state.memoContacts = Object.assign(state.memoContacts, saved.memoContacts);
      }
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

  function resetListenButtons() {
    document.querySelectorAll('.listen-btn, #tts-global-btn').forEach((btn) => {
      btn.setAttribute('data-speaking', 'false');
      if (btn.id === 'tts-global-btn') {
        btn.setAttribute('aria-pressed', 'false');
        const lbl = btn.querySelector('.tts-label');
        if (lbl) lbl.textContent = 'Озвучить страницу';
      } else {
        const lbl = btn.querySelector('.listen-label');
        if (lbl) lbl.textContent = 'Прослушать раздел';
      }
    });
    activeListenBtn = null;
  }

  function stopSpeech() {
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

    utterance.onend = () => {
      resetListenButtons();
      if (status) status.textContent = '';
    };
    utterance.onerror = () => {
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
  }

  /* --------------------------------------------------------------------------
     4. Фильтрация схем обмана (schemes.html)
     -------------------------------------------------------------------------- */
  function initSchemeFilters() {
    const buttons = document.querySelectorAll('[data-scheme-filter]');
    const cards = document.querySelectorAll('[data-scheme-category]');
    if (!buttons.length || !cards.length) return;

    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const filter = btn.getAttribute('data-scheme-filter');
        buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        cards.forEach((card) => {
          const cat = card.getAttribute('data-scheme-category');
          card.hidden = filter !== 'all' && cat !== filter;
        });
      });
    });
  }

  /* --------------------------------------------------------------------------
     5. Уроки защиты (guides.html)
     -------------------------------------------------------------------------- */
  function updateGuideProgressUI() {
    const tabs = document.querySelectorAll('.guide-tab');
    if (!tabs.length) return;

    const total = tabs.length;
    const doneCount = state.completedGuides.length;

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

    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => {
        const target = tab.getAttribute('data-guide');
        tabs.forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
        panels.forEach((p) => {
          p.hidden = p.getAttribute('data-guide-panel') !== target;
        });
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
     6. Тренажёр «Распознай обман» (simulator.html)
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
      if (state.simResults[sc.id] === true) btn.classList.add('is-solved');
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
    const solved = Object.values(state.simResults).filter(Boolean).length;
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
      renderSimulatorDots();
      updateSimulatorScore();

      btnScam.disabled = true;
      btnSafe.disabled = true;

      feedbackEl.hidden = false;
      feedbackEl.className = 'sim-feedback ' + (isCorrect ? 'sim-feedback--correct' : 'sim-feedback--wrong');

      const heading = isCorrect ? 'Отлично! Вы всё определили верно.' : 'Обратите внимание — здесь есть подвох.';
      const flagsHtml = sc.flags.map((f) => `<li>${f}</li>`).join('');
      const hasNext = state.simIndex < DATA.simulatorScenarios.length - 1;

      feedbackEl.innerHTML = `
        <strong>${heading}</strong>
        <p style="margin: 8px 0;"><strong>${sc.verdictTitle}.</strong> ${sc.explanation}</p>
        <ul style="margin: 10px 0 0 0; padding-left: 20px;">${flagsHtml}</ul>
        <p style="margin: 12px 0 16px;"><strong>Как поступить:</strong> ${sc.safeAction}</p>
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
     7. Тест «Проверьте себя» (simulator.html)
     -------------------------------------------------------------------------- */
  function renderQuiz() {
    const questions = DATA.quizQuestions;
    const card = document.getElementById('quiz-card');
    const resultBox = document.getElementById('quiz-result');
    if (!card || !resultBox || !questions) return;

    if (state.quizIndex >= questions.length) {
      card.hidden = true;
      resultBox.hidden = false;
      const ratio = state.quizScore / questions.length;
      const praise = ratio >= 0.7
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
    const isLast = state.quizIndex === DATA.quizQuestions.length - 1;
    feedbackEl.innerHTML = `
      <p style="margin: 0 0 14px 0;">${q.explanation}</p>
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
     8. Словарь терминов с поиском (glossary.html)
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
          <span class="tag">${item.tag}</span>
        </div>
        <h3 style="margin-bottom: 4px;">${item.term}</h3>
        <p style="margin: 0; color: var(--text-secondary);">${item.plain}</p>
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
     9. Экстренная помощь и Памятка (emergency.html)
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
          <span><strong>Шаг ${idx + 1}.</strong> ${stepText}</span>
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
      renderSosPlan('code');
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
     10. Проверка подозрительного сообщения (about.html)
     -------------------------------------------------------------------------- */
  function initPhraseChecker() {
    const form = document.getElementById('phrase-check-form');
    const input = document.getElementById('phrase-input');
    const result = document.getElementById('phrase-result');
    if (!form || !input || !result) return;

    const redSignals = [
      { words: ['безопасный счёт', 'безопасный счет', 'резервный счёт', 'резервный счет'], msg: 'Упоминается «безопасный» или «резервный» счёт — это самая частая легенда мошенников.' },
      { words: ['код из смс', 'код', 'смс', 'цифры'], msg: 'Просят цифры или код из СМС — называть его нельзя никому и никогда.' },
      { words: ['центробанк', 'цб рф', 'следователь', 'прокуратура', 'фсб', 'мвд'], msg: 'Пугают звонком из Центробанка или правоохранительных органов — положите трубку.' },
      { words: ['срочно', 'прямо сейчас', 'заблокируют', 'никому не говорите', 'тайна'], msg: 'На вас давят спешкой и просят никому не рассказывать — верный признак обмана.' },
      { words: ['продление', 'сим-карт', 'договор связи', 'полис омс'], msg: 'Легенда о «продлении договора» сим-карты или полиса используется для кражи доступа к Госуслугам.' },
      { words: ['проголосуй', 'конкурс', '.apk', 'anydesk', 'teamviewer'], msg: 'Подозрительная ссылка, голосование или просьба установить программу — не нажимайте.' }
    ];

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value.trim().toLowerCase();
      if (!text) {
        result.hidden = false;
        result.className = 'sim-feedback';
        result.innerHTML = '<strong>Введите текст сообщения или перескажите, что сказал звонящий.</strong>';
        return;
      }

      const matches = redSignals.filter((rule) => rule.words.some((w) => text.includes(w)));
      result.hidden = false;

      if (matches.length) {
        result.className = 'sim-feedback sim-feedback--wrong';
        const items = matches.map((m) => `<li>${m.msg}</li>`).join('');
        result.innerHTML = `
          <strong>Обнаружены признаки мошенничества (${matches.length})!</strong>
          <ul style="margin: 10px 0; padding-left: 20px;">${items}</ul>
          <p style="margin: 0;"><strong>Совет:</strong> прервите общение, ничего не переводите и при сомнениях перезвоните родным или в банк по номеру на обороте карты.</p>
        `;
      } else {
        result.className = 'sim-feedback sim-feedback--correct';
        result.innerHTML = `
          <strong>Явных шаблонных слов не найдено, но сохраняйте бдительность.</strong>
          <p style="margin: 8px 0 0 0;">Если от вас всё же ждут деньги, пароль, СМС-код или переход по неизвестной ссылке — обязательно проверьте информацию через близких или официальный номер организации.</p>
        `;
      }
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
    initSchemeFilters();
    initGuides();
    initSimulator();
    initQuiz();
    initGlossary();
    initSosAndMemo();
    initPhraseChecker();
  });
})();
