"use strict";

/**
 * Mega Dashboard (no frameworks)
 * - Views
 * - Tasks board with drag/drop + localStorage
 * - Notes with lightweight formatting preview + localStorage
 * - Pomodoro timer
 * - Habits streaks (daily check-in)
 * - Import/Export/Wipe
 */

const STORAGE_KEY = "mega_dashboard_v1";

const DEFAULT_STATE = {
  theme: "dark",
  tasks: [
    {
      id: crypto.randomUUID(),
      title: "Drag me to Doing →",
      status: "todo",
      priority: "med",
      createdAt: Date.now(),
    },
    {
      id: crypto.randomUUID(),
      title: "Then to Done ✓",
      status: "doing",
      priority: "low",
      createdAt: Date.now(),
    },
  ],
  notes: {
    title: "Welcome",
    body: "Write **bold**, *italic*, and `code`.\n\nTry making a note for today.",
    updatedAt: Date.now(),
  },
  timer: {
    mode: "focus",
    secondsLeft: 25 * 60,
    running: false,
    lastTickAt: null,
  },
  habits: [
    { id: crypto.randomUUID(), name: "Walk 10 minutes", history: {} },
    { id: crypto.randomUUID(), name: "Read 5 pages", history: {} },
  ],
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    // Minimal migrations/guards:
    return {
      ...structuredClone(DEFAULT_STATE),
      ...parsed,
      tasks: Array.isArray(parsed.tasks)
        ? parsed.tasks
        : structuredClone(DEFAULT_STATE.tasks),
      habits: Array.isArray(parsed.habits)
        ? parsed.habits
        : structuredClone(DEFAULT_STATE.habits),
      notes: parsed.notes ? parsed.notes : structuredClone(DEFAULT_STATE.notes),
      timer: parsed.timer ? parsed.timer : structuredClone(DEFAULT_STATE.timer),
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

let state = loadState();

/* ----------------------------- DOM helpers ----------------------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function setTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute(
    "data-theme",
    theme === "light" ? "light" : "dark"
  );
  saveState();
}

function todayKey() {
  // Local date key (YYYY-MM-DD)
  const d = new Date();
  const yyyy = String(d.getFullYear());
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/* ------------------------------ Views/nav ------------------------------ */
const VIEW_META = {
  tasks: { title: "Tasks", hint: "Plan your day. Drag cards between columns." },
  notes: { title: "Notes", hint: "Write notes and see a simple preview." },
  timer: { title: "Pomodoro", hint: "Focus sprints with breaks." },
  habits: { title: "Habits", hint: "Daily check-ins and streaks." },
  settings: { title: "Settings", hint: "Backup, import, or wipe data." },
};

function setView(view) {
  $$(".nav-item").forEach((b) =>
    b.classList.toggle("is-active", b.dataset.view === view)
  );
  $$(".view").forEach((v) =>
    v.classList.toggle("is-active", v.dataset.view === view)
  );
  $("#viewTitle").textContent = VIEW_META[view]?.title ?? "Dashboard";
  $("#viewHint").textContent = VIEW_META[view]?.hint ?? "";
}

/* -------------------------------- Tasks -------------------------------- */
function matchesSearch(task, q) {
  if (!q) return true;
  return task.title.toLowerCase().includes(q);
}

function taskCounts(tasks) {
  const counts = { todo: 0, doing: 0, done: 0 };
  for (const t of tasks) counts[t.status] = (counts[t.status] ?? 0) + 1;
  return counts;
}

function renderTasks() {
  const q = ($("#globalSearch").value || "").trim().toLowerCase();

  const todo = $("#col-todo");
  const doing = $("#col-doing");
  const done = $("#col-done");
  [todo, doing, done].forEach((col) => (col.innerHTML = ""));

  const filtered = state.tasks.filter((t) => matchesSearch(t, q));

  for (const task of filtered) {
    const el = document.createElement("div");
    el.className = "task";
    el.draggable = true;
    el.dataset.id = task.id;

    el.innerHTML = `
      <div class="task-top">
        <div>
          <div class="task-title"></div>
          <div class="task-meta">
            <span class="badge ${
              task.priority
            }">${task.priority.toUpperCase()}</span>
            <span>•</span>
            <span>${new Date(task.createdAt).toLocaleDateString()}</span>
          </div>
        </div>
        <div style="display:flex; gap:8px;">
          <button class="icon-btn" data-action="edit">Edit</button>
          <button class="icon-btn" data-action="del">Del</button>
        </div>
      </div>
    `;
    $(".task-title", el).textContent = task.title;

    el.addEventListener("dragstart", (e) => {
      el.classList.add("dragging");
      e.dataTransfer.setData("text/plain", task.id);
      e.dataTransfer.effectAllowed = "move";
    });
    el.addEventListener("dragend", () => el.classList.remove("dragging"));

    el.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === "del") {
        state.tasks = state.tasks.filter((t) => t.id !== task.id);
        saveState();
        renderAll();
      } else if (action === "edit") {
        const newTitle = prompt("Edit task title:", task.title);
        if (newTitle === null) return;
        const title = newTitle.trim();
        if (!title) return;
        task.title = title;
        saveState();
        renderAll();
      }
    });

    const targetCol =
      task.status === "todo" ? todo : task.status === "doing" ? doing : done;

    targetCol.appendChild(el);
  }

  const counts = taskCounts(state.tasks);
  $("#count-todo").textContent = String(counts.todo);
  $("#count-doing").textContent = String(counts.doing);
  $("#count-done").textContent = String(counts.done);
}

function setupDragDrop() {
  $$(".droptarget").forEach((col) => {
    col.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
    });
    col.addEventListener("drop", (e) => {
      e.preventDefault();
      const id = e.dataTransfer.getData("text/plain");
      const task = state.tasks.find((t) => t.id === id);
      if (!task) return;
      const status = col.id.replace("col-", "");
      if (!["todo", "doing", "done"].includes(status)) return;
      task.status = status;
      saveState();
      renderAll();
    });
  });
}

/* -------------------------------- Notes -------------------------------- */
function formatNote(text) {
  // Minimal formatting: **bold**, *italic*, `code`, and newlines.
  const esc = text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

  const code = esc.replace(/`([^`]+)`/g, "<code>$1</code>");
  const bold = code.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  const italic = bold.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return italic.replace(/\n/g, "<br/>");
}

function renderNotes() {
  $("#noteTitle").value = state.notes.title ?? "";
  $("#noteBody").value = state.notes.body ?? "";
  $("#notePreview").innerHTML = formatNote($("#noteBody").value);
}

/* -------------------------------- Timer -------------------------------- */
const PRESETS = {
  focus: 25 * 60,
  short: 5 * 60,
  long: 15 * 60,
};

function fmtTime(seconds) {
  const s = Math.max(0, seconds | 0);
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function renderTimer() {
  $("#timerText").textContent = fmtTime(state.timer.secondsLeft);
  $("#timerMode").textContent =
    state.timer.mode === "focus"
      ? "Focus"
      : state.timer.mode === "short"
      ? "Short break"
      : "Long break";
}

function tickTimer() {
  if (!state.timer.running) return;

  const now = Date.now();
  const last = state.timer.lastTickAt ?? now;
  const elapsedSec = Math.floor((now - last) / 1000);

  if (elapsedSec <= 0) return;

  state.timer.secondsLeft -= elapsedSec;
  state.timer.lastTickAt = now;

  if (state.timer.secondsLeft <= 0) {
    state.timer.secondsLeft = 0;
    state.timer.running = false;
    state.timer.lastTickAt = null;
    // Simple built-in notification:
    try {
      alert("Timer done!");
    } catch {}
  }

  saveState();
  renderTimer();
}

/* -------------------------------- Habits ------------------------------- */
function habitStreak(habit) {
  // Streak ending today (or earlier). Counts consecutive checked days backwards from today.
  let streak = 0;
  let d = new Date();
  while (true) {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(d.getDate()).padStart(2, "0")}`;
    if (habit.history?.[key]) {
      streak += 1;
      d.setDate(d.getDate() - 1);
    } else break;
  }
  return streak;
}

function renderHabits() {
  const q = ($("#globalSearch").value || "").trim().toLowerCase();
  const wrap = $("#habitsList");
  wrap.innerHTML = "";

  const today = todayKey();

  for (const h of state.habits) {
    if (q && !h.name.toLowerCase().includes(q)) continue;

    const checked = !!(h.history && h.history[today]);
    const streak = habitStreak(h);

    const el = document.createElement("div");
    el.className = "habit";
    el.innerHTML = `
      <div>
        <div style="font-weight:800">${h.name}</div>
        <div class="muted">Streak: ${streak} day(s)</div>
      </div>
      <div style="display:flex; gap:10px; align-items:center;">
        <button class="btn ${checked ? "primary" : ""}" data-action="toggle">
          ${checked ? "Done today" : "Mark done"}
        </button>
        <button class="btn danger" data-action="del">Delete</button>
      </div>
    `;

    el.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === "del") {
        state.habits = state.habits.filter((x) => x.id !== h.id);
      } else if (action === "toggle") {
        h.history = h.history ?? {};
        h.history[today] = !h.history[today];
        if (!h.history[today]) delete h.history[today];
      }
      saveState();
      renderAll();
    });

    wrap.appendChild(el);
  }
}

/* ----------------------------- Import/Export ---------------------------- */
function exportData() {
  const blob = new Blob([JSON.stringify(state, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `mega-dashboard-backup-${todayKey()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function importData(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const next = JSON.parse(String(reader.result || ""));
      // Shallow validate:
      if (!next || typeof next !== "object") throw new Error("Bad file");
      state = {
        ...structuredClone(DEFAULT_STATE),
        ...next,
      };
      setTheme(state.theme || "dark");
      saveState();
      renderAll();
    } catch {
      alert("Import failed: invalid JSON format.");
    }
  };
  reader.readAsText(file);
}

/* -------------------------------- Render -------------------------------- */
function renderAll() {
  renderTasks();
  renderNotes();
  renderTimer();
  renderHabits();
}

/* ------------------------------- Bootstrap ------------------------------ */
function init() {
  setTheme(state.theme || "dark");

  // Nav
  $$(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.dataset.view));
  });

  // Theme
  $("#themeToggle").addEventListener("click", () => {
    setTheme(state.theme === "light" ? "dark" : "light");
  });

  // Search
  $("#globalSearch").addEventListener("input", () => renderAll());

  // Tasks add
  $("#addTaskBtn").addEventListener("click", () => {
    const title = ($("#taskTitle").value || "").trim();
    const priority = $("#taskPriority").value;
    if (!title) return;

    state.tasks.unshift({
      id: crypto.randomUUID(),
      title,
      status: "todo",
      priority,
      createdAt: Date.now(),
    });

    $("#taskTitle").value = "";
    saveState();
    renderAll();
  });

  setupDragDrop();

  // Notes
  $("#noteBody").addEventListener("input", () => {
    $("#notePreview").innerHTML = formatNote($("#noteBody").value);
  });

  $("#saveNoteBtn").addEventListener("click", () => {
    state.notes.title = ($("#noteTitle").value || "").trim() || "Untitled";
    state.notes.body = String($("#noteBody").value || "");
    state.notes.updatedAt = Date.now();
    saveState();
    renderAll();
  });

  // Timer
  $("#timerStart").addEventListener("click", () => {
    state.timer.running = true;
    state.timer.lastTickAt = Date.now();
    saveState();
    renderTimer();
  });

  $("#timerPause").addEventListener("click", () => {
    state.timer.running = false;
    state.timer.lastTickAt = null;
    saveState();
    renderTimer();
  });

  $("#timerReset").addEventListener("click", () => {
    state.timer.running = false;
    state.timer.lastTickAt = null;
    state.timer.secondsLeft = PRESETS[state.timer.mode] ?? PRESETS.focus;
    saveState();
    renderTimer();
  });

  $$("button[data-preset]").forEach((b) => {
    b.addEventListener("click", () => {
      const mode = b.dataset.preset;
      state.timer.mode = mode;
      state.timer.running = false;
      state.timer.lastTickAt = null;
      state.timer.secondsLeft = PRESETS[mode] ?? PRESETS.focus;
      saveState();
      renderTimer();
    });
  });

  // Habits
  $("#addHabitBtn").addEventListener("click", () => {
    const name = ($("#habitName").value || "").trim();
    if (!name) return;
    state.habits.unshift({ id: crypto.randomUUID(), name, history: {} });
    $("#habitName").value = "";
    saveState();
    renderAll();
  });

  // Export/Import
  $("#exportBtn").addEventListener("click", exportData);
  $("#importInput").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) importData(file);
    e.target.value = "";
  });

  // Wipe
  $("#wipeBtn").addEventListener("click", () => {
    const ok = confirm("Wipe all local data for this dashboard?");
    if (!ok) return;
    state = structuredClone(DEFAULT_STATE);
    saveState();
    setTheme(state.theme);
    renderAll();
  });

  // Timer tick loop
  setInterval(tickTimer, 250);

  // Initial view + render
  setView("tasks");
  renderAll();
}

init();
