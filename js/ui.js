/* ui.js —— 台词表 LP.LINES（严格取自 分镜脚本.md）、3D 跟随台词气泡与手账本（J 键） */
(function () {
  'use strict';
  const LP = (window.LP = window.LP || {});

  // 全部主线台词严格取自 ../分镜脚本.md，集中存放便于直接修改文本
  LP.LINES = {
    rose: [
      '你会为你付出的真心而感到',
      '也许世界上有 5,000 朵和你一模一样的花',
      '但只有你是我独一无二的玫瑰'
    ],
    fox: [
      '如果你下午四点钟来',
      '那么从三点钟起',
      '我就开始感到幸福',
      '想要和他人制造羁绊',
      '就要承担掉眼泪的风险'
    ],
    roseBloom: '但只有你是我独一无二的玫瑰',
    foxTamed: '想要和他人制造羁绊，就要承担掉眼泪的风险',
    ending: [
      '我们不怕掉眼泪',
      '但是要值得'
    ]
  };

  const LABELS = { rose: '玫瑰', fox: '狐狸' };

  LP.initUI = function () {
    const el = document.getElementById('bubble');
    const tagEl = document.getElementById('bubble-tag');
    const txtEl = document.getElementById('bubble-text');
    const journalEl = document.getElementById('journal');
    const journalBtn = document.getElementById('journal-btn');
    const journalNotesEl = document.getElementById('journal-notes');
    const journalCloseBtn = document.getElementById('journal-close');

    const cursors = { rose: 0, fox: 0 };
    const unlocked = [];
    const easterNotes = {};
    const state = { visible: false, actorKey: null, actor: null, text: '', index: -1, customLift: null, journalOpen: false };
    let hideTimer = null;
    const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Vector3();

    function hide() {
      state.visible = false;
      el.classList.remove('show');
      if (hideTimer) {
        clearTimeout(hideTimer);
        hideTimer = null;
      }
    }

    function openBubbleInternal(actorObj, actorKey, tagText, lineText, idx, liftOverride) {
      state.visible = true;
      state.actorKey = actorKey;
      state.actor = actorObj;
      state.text = lineText;
      state.index = idx;
      state.customLift = liftOverride || null;

      tagEl.textContent = tagText || '';
      tagEl.style.display = tagText ? 'block' : 'none';
      txtEl.textContent = lineText;

      el.classList.remove('show');
      void el.offsetWidth;
      update(LP.camera);
      el.classList.add('show');

      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(hide, 6000);
      return lineText;
    }

    // 弹出/切换主线交互物的下一句台词（6 秒后自动消失）
    function showBubble(actorKey, customLine) {
      const actor = LP.actors && LP.actors[actorKey];
      const pool = LP.LINES[actorKey] || [];
      if (!actor || (!customLine && !pool.length)) return null;

      let line = customLine;
      let idx = -1;
      if (!line) {
        idx = cursors[actorKey] % pool.length;
        line = pool[idx];
        cursors[actorKey] = (idx + 1) % pool.length;
      }
      if (unlocked.indexOf(line) === -1) {
        unlocked.push(line);
        renderJournal();
      }
      return openBubbleInternal(actor, actorKey, LABELS[actorKey] || '', line, idx, null);
    }

    // 任意 3D 目标气泡（供彩蛋等独立模块复用，同样 6 秒后自动消失）
    function showBubbleAt(targetObj, tagText, lineText, lift, key) {
      if (!targetObj) return null;
      return openBubbleInternal(targetObj, key || 'custom', tagText, lineText, -1, lift || 0.2);
    }

    // ---------- 手账本（按 J 打开/关闭） ----------
    function renderJournal() {
      if (!journalNotesEl) return;
      const items = [];
      for (let i = 0; i < unlocked.length; i++) {
        items.push('<li>「' + unlocked[i] + '」</li>');
      }
      const eKeys = Object.keys(easterNotes);
      for (let i = 0; i < eKeys.length; i++) {
        items.push('<li class="easter-note">· ' + easterNotes[eKeys[i]] + '</li>');
      }
      journalNotesEl.innerHTML = items.length
        ? items.join('')
        : '<li class="empty-note">漫步小星球，与玫瑰或狐狸聊聊吧…</li>';
    }

    function toggleJournal(force) {
      if (!journalEl) return false;
      state.journalOpen = typeof force === 'boolean' ? force : !state.journalOpen;
      journalEl.classList.toggle('open', state.journalOpen);
      renderJournal();
      return state.journalOpen;
    }

    function setEasterNote(key, text) {
      easterNotes[key] = text;
      renderJournal();
    }

    function removeEasterNote(key) {
      delete easterNotes[key];
      renderJournal();
    }

    window.addEventListener('keydown', function (e) {
      if (e.key === 'j' || e.key === 'J') {
        toggleJournal();
      } else if (e.key === 'Escape' && state.journalOpen) {
        toggleJournal(false);
      }
    });
    if (journalBtn) {
      journalBtn.addEventListener('click', function () { toggleJournal(); });
    }
    if (journalCloseBtn) {
      journalCloseBtn.addEventListener('click', function () { toggleJournal(false); });
    }
    renderJournal();

    function update(camera) {
      if (!state.visible || !state.actor || !camera) return;
      _n.copy(state.actor.position).normalize();
      const h = state.customLift || (state.actor.userData && state.actor.userData.bubbleHeight) || 0.36;
      _v.copy(state.actor.position).addScaledVector(LP.UP, h);

      _c.copy(camera.position).normalize();
      const behindPlanet = _n.dot(_c) < -0.15;
      _v.project(camera);
      if (behindPlanet || _v.z > 1) {
        el.style.opacity = '0';
        return;
      }
      el.style.opacity = '';
      const x = THREE.MathUtils.clamp((_v.x * 0.5 + 0.5) * window.innerWidth, 120, window.innerWidth - 120);
      const y = THREE.MathUtils.clamp((-_v.y * 0.5 + 0.5) * window.innerHeight, 72, window.innerHeight - 64);
      el.style.left = x.toFixed(1) + 'px';
      el.style.top = y.toFixed(1) + 'px';
    }

    LP.ui = {
      showBubble: showBubble,
      showBubbleAt: showBubbleAt,
      hideBubble: hide,
      toggleJournal: toggleJournal,
      setEasterNote: setEasterNote,
      removeEasterNote: removeEasterNote,
      getEasterNotes: function () { return Object.assign({}, easterNotes); },
      update: update,
      state: state
    };
    return LP.ui;
  };
})();
