(() => {
  "use strict";

  // -------------------------------------------------------------------
  // State
  // -------------------------------------------------------------------
  const state = {
    difficulty: "medium",
    duration: 60,
    timeLeft: 60,
    passage: "",
    typed: [],          // array of {char, correct}
    cursor: 0,
    startedAt: null,
    timerId: null,
    finished: false,
  };

  // -------------------------------------------------------------------
  // DOM references
  // -------------------------------------------------------------------
  const el = {
    passage: document.getElementById("passage"),
    hiddenInput: document.getElementById("hiddenInput"),
    hint: document.getElementById("hint"),
    ribbonFill: document.getElementById("ribbonFill"),
    statTime: document.getElementById("statTime"),
    statWpm: document.getElementById("statWpm"),
    statAccuracy: document.getElementById("statAccuracy"),
    statErrors: document.getElementById("statErrors"),
    difficultyPills: document.getElementById("difficultyPills"),
    durationPills: document.getElementById("durationPills"),
    restartBtn: document.getElementById("restartBtn"),
    saveDeck: document.getElementById("saveDeck"),
    saveForm: document.getElementById("saveForm"),
    playerName: document.getElementById("playerName"),
    saveStatus: document.getElementById("saveStatus"),
    ledgerBody: document.getElementById("ledgerBody"),
    leaderboardFilter: document.getElementById("leaderboardFilter"),
  };

  // -------------------------------------------------------------------
  // Passage loading & rendering
  // -------------------------------------------------------------------
  async function loadPassage() {
    const res = await fetch(`/api/text?difficulty=${state.difficulty}`);
    const data = await res.json();
    state.passage = data.text;
    resetRun();
  }

  function resetRun() {
    clearInterval(state.timerId);
    state.typed = [];
    state.cursor = 0;
    state.startedAt = null;
    state.finished = false;
    state.timeLeft = state.duration;
    el.hiddenInput.value = "";
    el.hint.textContent = "Click the page and start typing to begin the clock.";
    el.saveDeck.hidden = true;
    el.saveStatus.textContent = "";
    updateRibbon();
    updateStats();
    renderPassage();
  }

  function renderPassage() {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < state.passage.length; i++) {
      const span = document.createElement("span");
      span.className = "char";
      span.textContent = state.passage[i];

      if (i < state.cursor) {
        const entry = state.typed[i];
        span.classList.add(entry && entry.correct ? "char--correct" : "char--incorrect");
      } else if (i === state.cursor) {
        span.classList.add("char--current");
      } else {
        span.classList.add("char--pending");
      }
      frag.appendChild(span);
    }
    el.passage.innerHTML = "";
    el.passage.appendChild(frag);
  }

  // -------------------------------------------------------------------
  // Timer
  // -------------------------------------------------------------------
  function startTimerIfNeeded() {
    if (state.startedAt !== null || state.finished) return;
    state.startedAt = Date.now();
    el.hint.textContent = "Clock is running — finish the passage before time runs out.";
    state.timerId = setInterval(() => {
      state.timeLeft -= 1;
      updateRibbon();
      updateStats();
      if (state.timeLeft <= 0) {
        finishRun();
      }
    }, 1000);
  }

  function updateRibbon() {
    const pct = Math.max(0, (state.timeLeft / state.duration) * 100);
    el.ribbonFill.style.width = `${pct}%`;
  }

  // -------------------------------------------------------------------
  // Stats
  // -------------------------------------------------------------------
  function computeStats() {
    const correct = state.typed.filter(t => t.correct).length;
    const incorrect = state.typed.length - correct;
    const elapsedMinutes = state.startedAt
      ? Math.max((Date.now() - state.startedAt) / 60000, 1 / 60)
      : 1 / 60;
    const wpm = Math.round((correct / 5) / elapsedMinutes);
    const accuracy = state.typed.length
      ? Math.round((correct / state.typed.length) * 100)
      : 100;
    return { correct, incorrect, wpm, accuracy };
  }

  function updateStats() {
    const { wpm, accuracy, incorrect } = computeStats();
    el.statTime.textContent = state.timeLeft;
    el.statWpm.textContent = wpm;
    el.statAccuracy.textContent = `${accuracy}%`;
    el.statErrors.textContent = incorrect;
  }

  // -------------------------------------------------------------------
  // Finish
  // -------------------------------------------------------------------
  function finishRun() {
    if (state.finished) return;
    state.finished = true;
    clearInterval(state.timerId);
    updateStats();
    el.hint.textContent = "Passage complete. Save your score below.";
    el.saveDeck.hidden = false;
    el.playerName.focus();
  }

  // -------------------------------------------------------------------
  // Input handling
  // -------------------------------------------------------------------
  el.passage.addEventListener("click", () => el.hiddenInput.focus());
  document.body.addEventListener("click", () => el.hiddenInput.focus());

  el.hiddenInput.addEventListener("keydown", (e) => {
    if (state.finished) return;

    if (e.key === "Backspace") {
      e.preventDefault();
      if (state.cursor > 0) {
        state.cursor -= 1;
        state.typed.pop();
        renderPassage();
        updateStats();
      }
      return;
    }

    // Ignore control/navigation keys; only accept printable characters.
    if (e.key.length !== 1) return;
    e.preventDefault();

    startTimerIfNeeded();

    const expected = state.passage[state.cursor];
    const correct = e.key === expected;
    state.typed.push({ char: e.key, correct });
    state.cursor += 1;

    renderPassage();
    updateStats();

    if (state.cursor >= state.passage.length) {
      finishRun();
    }
  });

  // -------------------------------------------------------------------
  // Controls
  // -------------------------------------------------------------------
  function setActivePill(container, attr, value) {
    [...container.querySelectorAll(".pill")].forEach((btn) => {
      const isActive = btn.dataset[attr] === String(value);
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-checked", String(isActive));
    });
  }

  el.difficultyPills.addEventListener("click", (e) => {
    const btn = e.target.closest(".pill");
    if (!btn) return;
    state.difficulty = btn.dataset.difficulty;
    setActivePill(el.difficultyPills, "difficulty", state.difficulty);
    loadPassage();
  });

  el.durationPills.addEventListener("click", (e) => {
    const btn = e.target.closest(".pill");
    if (!btn) return;
    state.duration = parseInt(btn.dataset.duration, 10);
    setActivePill(el.durationPills, "duration", state.duration);
    resetRun();
  });

  el.restartBtn.addEventListener("click", loadPassage);

  // -------------------------------------------------------------------
  // Save result
  // -------------------------------------------------------------------
  el.saveForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const { correct, incorrect, wpm, accuracy } = computeStats();
    const payload = {
      player_name: el.playerName.value.trim() || "Anonymous",
      wpm,
      accuracy,
      difficulty: state.difficulty,
      duration_seconds: state.duration,
      correct_chars: correct,
      incorrect_chars: incorrect,
    };

    el.saveStatus.textContent = "Saving…";
    try {
      const res = await fetch("/api/results", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("Save failed");
      el.saveStatus.textContent = "Saved to the ledger.";
      await loadLeaderboard();
    } catch (err) {
      el.saveStatus.textContent = "Could not save — check the server is running.";
    }
  });

  // -------------------------------------------------------------------
  // Leaderboard
  // -------------------------------------------------------------------
  let leaderboardFilter = "all";

  async function loadLeaderboard() {
    const query = leaderboardFilter === "all" ? "" : `?difficulty=${leaderboardFilter}`;
    const res = await fetch(`/api/leaderboard${query}`);
    const rows = await res.json();

    if (!rows.length) {
      el.ledgerBody.innerHTML =
        '<tr class="ledger__empty"><td colspan="5">No entries yet — be the first to finish a test.</td></tr>';
      return;
    }

    el.ledgerBody.innerHTML = rows.map((r) => `
      <tr>
        <td>${escapeHtml(r.player_name)}</td>
        <td>${r.wpm}</td>
        <td>${r.accuracy}%</td>
        <td>${escapeHtml(r.difficulty)}</td>
        <td>${new Date(r.created_at).toLocaleDateString()}</td>
      </tr>
    `).join("");
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  el.leaderboardFilter.addEventListener("click", (e) => {
    const btn = e.target.closest(".pill");
    if (!btn) return;
    leaderboardFilter = btn.dataset.filter;
    setActivePill(el.leaderboardFilter, "filter", leaderboardFilter);
    loadLeaderboard();
  });

  // -------------------------------------------------------------------
  // Init
  // -------------------------------------------------------------------
  loadPassage();
  loadLeaderboard();
})();