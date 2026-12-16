import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const C = window.SB_CONFIG;
const CONFIGURED = C && !C.SUPABASE_URL.includes("YOUR-PROJECT");
const sb = CONFIGURED ? createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY) : null;

const CATEGORIES = ["Дизайн", "Программирование", "Маркетинг", "Контент", "Другое"];
const app = document.getElementById("app");
const state = { session: null, profile: null, isAdmin: false, unread: 0 };
let timers = [];

// ---------- utils ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fdate = (d) => (d ? new Date(d).toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "numeric" }) : "");
const ftime = (d) => {
  const x = new Date(d), now = new Date();
  return x.toDateString() === now.toDateString()
    ? x.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })
    : x.toLocaleDateString("ru-RU", { day: "numeric", month: "short" }) + ", " + x.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
};
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 10 || h >= 20) ? b : c; };
const go = (h) => (location.hash = h);
const formData = (f) => Object.fromEntries(new FormData(f).entries());
const qs = () => new URLSearchParams(location.hash.split("?")[1] || "");
function toast(msg, err = false) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.className = "toast show" + (err ? " err" : "");
  clearTimeout(t._h); t._h = setTimeout(() => (t.className = "toast"), 3200);
}
function fail(error) { console.error(error); toast(error?.message || "Что-то пошло не так. Попробуйте ещё раз.", true); }

const APP_STATUS = {
  pending: ["На рассмотрении", "warn"], accepted: ["Выбран(а)", "ok"],
  rejected: ["Отклонён", "grey"], completed: ["Выполнено", "sun"],
  submitted: ["Работа сдана", ""], revision: ["Нужны правки", "warn"],
};
const normPhone = (v) => { let d = String(v || "").replace(/\D/g, ""); if (d.length === 11 && d[0] === "8") d = "7" + d.slice(1); if (d.length === 10 && d[0] === "7") d = "7" + d; return d.length === 11 && d[0] === "7" ? "+" + d : null; };
const fmtPhone = (p) => (p ? p.replace(/^\+7(\d{3})(\d{3})(\d{2})(\d{2})$/, "+7 $1 $2 $3 $4") : "");
const money = (n) => `${Number(n || 0).toLocaleString("ru-RU")} ₸`;
const guessAmount = (r) => { const m = String(r || "").replace(/\s/g, "").match(/\d{3,7}/); return m ? Number(m[0]) : ""; };
const linkLabel = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "ссылка"; } };
const tag = ([t, c]) => `<span class="tag ${c}">${esc(t)}</span>`;
const AV_COLORS = ["#4C8DFF", "#FFD84D", "#8FB8FF", "#FFE58A", "#BFD4FF"];
function avatar(name, id, size = 44) {
  const ini = String(name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
  const h = [...String(id || name)].reduce((a, c) => a + c.charCodeAt(0), 0);
  return `<span class="av" style="width:${size}px;height:${size}px;font-size:${Math.round(size / 2.6)}px;background:${AV_COLORS[h % AV_COLORS.length]}" aria-hidden="true">${esc(ini)}</span>`;
}
function stars(r, withNum = true) {
  if (r == null) return `<span class="muted small">нет оценок</span>`;
  const n = Math.round(Number(r));
  return `<span class="stars" aria-label="Оценка ${r} из 5">${"★".repeat(n)}<span class="off">${"★".repeat(5 - n)}</span></span>${withNum ? ` <b>${Number(r).toFixed(1)}</b>` : ""}`;
}
const skillChips = (s) => (s ? `<div class="chips">${s.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 8).map((x) => `<span class="skill">${esc(x)}</span>`).join("")}</div>` : "");

// ---------- auth & nav ----------
async function loadSession() {
  if (!sb) return;
  const { data } = await sb.auth.getSession();
  state.session = data.session;
  state.profile = null; state.isAdmin = false; state.unread = 0;
  if (state.session) {
    const uid = state.session.user.id;
    const [{ data: p }, { data: a }, { data: u }] = await Promise.all([
      sb.from("profiles").select("*").eq("id", uid).maybeSingle(),
      sb.from("admins").select("email").limit(1),
      sb.rpc("my_unread"),
    ]);
    state.profile = p; state.isAdmin = !!a?.length; state.unread = u || 0;
  }
  renderNav();
}
async function refreshUnread() {
  if (!state.profile) return;
  const { data } = await sb.rpc("my_unread");
  if (typeof data === "number" && data !== state.unread) { state.unread = data; renderNav(); }
}

function renderNav() {
  const p = state.profile;
  const here = location.hash.split("?")[0].split("/")[1] || "";
  const L = (h, t, extra = "") => `<a href="#/${h}" class="${here === h.split("/")[0] ? "on" : ""} ${extra}">${t}</a>`;
  let html = L("tasks", "Задачи") + L("students", "Студенты") + L("companies", "Компании");
  if (!p) html += L("login", "Войти") + `<a class="cta" href="#/signup/student">Регистрация</a>`;
  else {
    if (p.role === "company") html += L("new-task", "Разместить задачу");
    html += L("messages", `Сообщения${state.unread ? `<span class="dot">${state.unread}</span>` : ""}`);
    html += L("me", "Кабинет");
    if (state.isAdmin) html += L("admin", "Админ");
    html += `<a href="#" id="logout">Выйти</a>`;
  }
  const nav = document.getElementById("navLinks");
  nav.innerHTML = html;
  nav.querySelector("#logout")?.addEventListener("click", async (e) => { e.preventDefault(); await sb.auth.signOut(); await loadSession(); go("#/"); });
}

// ---------- landing ----------
function setupNeeded() {
  app.innerHTML = `<div class="panel mid"><h2>Нужно подключить базу данных</h2>
  <p>Откройте <code>config.js</code> и вставьте <code>SUPABASE_URL</code> и <code>SUPABASE_ANON_KEY</code> из Supabase → Project Settings → API.</p></div>`;
}

const EXAMPLE_TASKS = [
  { title: "Сделать 3 баннера для Instagram", category: "Дизайн", company_name: "Например, кофейня" },
  { title: "Контент-план на месяц для TikTok", category: "Маркетинг", company_name: "Например, онлайн-школа" },
  { title: "Лендинг для мобильного приложения", category: "Программирование", company_name: "Например, стартап" },
];

async function viewHome() {
  app.classList.add("flush");
  const [{ data: stats }, { data: tasks }, { data: studs }, { data: revs }, { data: cos }] = await Promise.all([
    sb.rpc("public_stats"),
    sb.from("tasks").select("*").eq("status", "open").order("created_at", { ascending: false }).limit(6),
    sb.rpc("public_students"),
    sb.rpc("latest_reviews"),
    sb.rpc("public_companies"),
  ]);
  const s = stats || {};
  const hero = [...(tasks || []).slice(0, 3)];
  while (hero.length < 3) hero.push({ ...EXAMPLE_TASKS[hero.length], example: true });
  const topStudents = (studs || []).filter((x) => x.reviews > 0 || x.skills).slice(0, 4);

  const pulseParts = [];
  if (s.students || s.companies) pulseParts.push(`На платформе уже <b>${s.students} ${plural(s.students, "студент", "студента", "студентов")}</b> и <b>${s.companies} ${plural(s.companies, "компания", "компании", "компаний")}</b>.`);
  if (s.tasks) pulseParts.push(`Опубликовано <b>${s.tasks} ${plural(s.tasks, "задача", "задачи", "задач")}</b>${s.completed ? `, выполнено <b>${s.completed}</b>` : ""}.`);
  if (s.avg_rating) pulseParts.push(`Средняя оценка работы студентов — <b>${s.avg_rating} из 5</b>.`);
  if (!pulseParts.length) pulseParts.push(`Мы только запустились. <b>Станьте первым студентом</b> или <b>первой компанией</b> на платформе.`);

  app.innerHTML = `
  <section class="hero">
    <div class="wrap hero-in">
      <div>
        <h1>Мост между учёбой и первой работой</h1>
        <p class="lead">Компании Алматы публикуют небольшие практические задачи. Студенты выполняют их, получают отзыв и собирают портфолио, с которым берут на стажировку.</p>
        <div class="who">
          <a class="btn sun" href="#/signup/student">Я студент, хочу опыт</a>
          <a class="btn on-dark" href="#/signup/company">Я компания, есть задача</a>
        </div>
        <svg class="bridge" viewBox="0 0 560 150" role="img" aria-label="Мост от студента к компании">
          <path class="arc" d="M40 118 C 150 10, 410 10, 520 118"/>
          ${[110, 170, 230, 280, 330, 390, 450].map((x) => { const t = (x - 40) / 480; const y = (1 - t) ** 3 * 118 + 3 * (1 - t) ** 2 * t * 10 + 3 * (1 - t) * t * t * 10 + t ** 3 * 118; return `<line class="cable" x1="${x}" y1="${y.toFixed(1)}" x2="${x}" y2="118"/>`; }).join("")}
          <line class="deck" x1="20" y1="118" x2="540" y2="118"/>
          <text class="end" x="20" y="144">Студент</text>
          <text class="end" x="540" y="144" text-anchor="end">Компания</text>
        </svg>
      </div>
      <div class="tickets" aria-label="Примеры задач">
        ${hero.map((t, i) => `
          <a class="ticket" href="${t.example ? "#/signup/company" : `#/task/${t.id}`}">
            <span class="tag">${esc(t.category)}</span>
            <h3>${esc(t.title)}</h3>
            <div class="cut"></div>
            <div class="co">${esc(t.company_name || "")}</div>
            ${i === 0 ? `<span class="stamp">${t.example ? "Пример" : "Открыта"}</span>` : ""}
          </a>`).join("")}
      </div>
    </div>
  </section>

  <section class="pulse"><div class="wrap"><p>${pulseParts.join(" ")}</p></div></section>

  <section class="band paper">
    <div class="wrap">
      <div class="band-head"><h2>Как это работает</h2><p>От задачи до отзыва в портфолио — четыре шага.</p></div>
      <div class="path">
        <div class="step"><div class="n">1</div><div><h3>Компания публикует задачу</h3><p>Небольшой проект на 1–2 недели. ИИ-помощник поможет описать его понятно.</p></div></div>
        <div class="step"><div class="n">2</div><div><h3>Студенты откликаются</h3><p>Компания смотрит профили, навыки и рейтинг и выбирает исполнителя.</p></div></div>
        <div class="step"><div class="n">3</div><div><h3>Обсуждают в чате</h3><p>Детали, правки и сдачу работы — прямо на платформе.</p></div></div>
        <div class="step"><div class="n">★</div><div><h3>Отзыв и рейтинг</h3><p>Компания оценивает работу. Оценка остаётся в профиле студента.</p></div></div>
      </div>
    </div>
  </section>

  <section class="band">
    <div class="wrap">
      <div class="row between" style="margin-bottom:28px;align-items:flex-end">
        <div class="band-head" style="margin:0"><h2>Открытые задачи</h2><p>Выберите задачу и откликнитесь за минуту.</p></div>
        <a class="btn line" href="#/tasks">Все задачи</a>
      </div>
      ${taskBoard(tasks)}
    </div>
  </section>

  ${topStudents.length ? `
  <section class="band paper">
    <div class="wrap">
      <div class="row between" style="margin-bottom:28px;align-items:flex-end">
        <div class="band-head" style="margin:0"><h2>Студенты на платформе</h2><p>Профили с навыками, выполненными задачами и отзывами компаний.</p></div>
        <a class="btn line" href="#/students">Все студенты</a>
      </div>
      ${peopleGrid(topStudents)}
    </div>
  </section>` : ""}

  ${cos?.filter((c) => c.total_tasks).length ? `
  <section class="band">
    <div class="wrap">
      <div class="row between" style="margin-bottom:28px;align-items:flex-end">
        <div class="band-head" style="margin:0"><h2>Компании на платформе</h2><p>Кто даёт студентам реальные задачи.</p></div>
        <a class="btn line" href="#/companies">Все компании</a>
      </div>
      ${companyGrid(cos.filter((c) => c.total_tasks).slice(0, 6))}
    </div>
  </section>` : ""}

  ${revs?.length ? `
  <section class="band ink">
    <div class="wrap">
      <div class="band-head"><h2>Что говорят компании</h2><p>Отзывы о выполненных задачах.</p></div>
      <div class="quotes">${revs.map((r) => `
        <figure class="quote" style="margin:0">
          ${stars(r.rating, false)}
          <p>${esc(r.body)}</p>
          <figcaption class="by"><b style="color:#fff">${esc(r.company_name)}</b> о работе <a href="#/u/${r.student_id}" style="color:var(--sun)">${esc(r.student_name)}</a> над задачей «${esc(r.task_title)}»</figcaption>
        </figure>`).join("")}</div>
    </div>
  </section>` : ""}

  <section class="band paper">
    <div class="wrap">
      <div class="duo">
        <div class="st">
          <h2>Студентам</h2>
          <ul><li>Реальные задачи вместо учебных кейсов</li><li>Отзывы компаний и рейтинг в профиле</li><li>Публичное портфолио по ссылке для резюме</li><li>Бесплатно</li></ul>
          <a class="btn sun" href="#/signup/student">Создать профиль</a>
        </div>
        <div class="co">
          <h2>Компаниям</h2>
          <ul><li>ИИ-помощник составит задачу за вас</li><li>Проверка навыков до найма</li><li>Свежий взгляд на небольшие задачи</li><li>Каталог студентов с рейтингом</li><li>Бесплатно</li></ul>
          <a class="btn ink" href="#/signup/company">Разместить задачу</a>
        </div>
      </div>
    </div>
  </section>

  <section class="band" id="faq">
    <div class="wrap">
      <div class="band-head"><h2>Частые вопросы</h2></div>
      <div class="faq">
        <details><summary>Это правда бесплатно?</summary><p>Да. Регистрация, размещение задач, отклики и чат бесплатны для студентов и компаний.</p></details>
        <details><summary>Какие задачи можно размещать?</summary><p>Небольшие практические проекты на 1–2 недели: дизайн, SMM и контент, программирование, аналитика, тексты. Вознаграждение компания указывает сама — деньги, рекомендательное письмо или стажировка.</p></details>
        <details><summary>Что умеет ИИ-помощник?</summary><p>Компания описывает задачу своими словами, а помощник на основе нейросети Gemini превращает это в понятное задание: название, категория, что сделать, результат, нужные навыки и срок. Компания проверяет черновик и публикует сама. Текст запроса обрабатывает Google, поэтому не пишите в нём конфиденциальные данные.</p></details>
        <details><summary>Кто видит мои данные?</summary><p>Почта и контакты не публикуются. Компания видит профиль студента, только когда он откликнулся на её задачу. Публичный профиль показывает имя, навыки, портфолио и отзывы — его можно скрыть в кабинете.</p></details>
        <details><summary>Как работает рейтинг?</summary><p>Когда задача выполнена, компания ставит оценку от 1 до 5 и пишет отзыв. Средняя оценка и все отзывы появляются в профиле студента.</p></details>
        <details><summary>Как связаться с компанией или студентом?</summary><p>После отклика у компании и студента появляется общий чат по этой задаче. Он находится в разделе «Сообщения».</p></details>
      </div>
    </div>
  </section>

  <section class="band sun">
    <div class="wrap final">
      <h2>Первый опыт начинается с первой задачи</h2>
      <div class="row"><a class="btn ink" href="#/signup/student">Зарегистрироваться</a><a class="btn line" href="#/tasks" style="box-shadow:inset 0 0 0 1.5px var(--ink)">Смотреть задачи</a></div>
    </div>
  </section>`;
  if (qs().get("faq")) document.getElementById("faq")?.scrollIntoView();
}

function taskBoard(tasks, emptyText) {
  if (!tasks?.length) return `<div class="empty">${emptyText || "Открытых задач пока нет."} ${!state.profile || state.profile.role === "company" ? `<a href="#/${state.profile ? "new-task" : "signup/company"}">Разместите первую задачу</a>` : ""}</div>`;
  return `<div class="board">${tasks.map((t) => `
    <a class="tk${t.status === "closed" ? " closed" : ""}" href="#/task/${t.id}">
      <div class="row"><span class="tag">${esc(t.category)}</span>${t.status === "closed" ? tag(["Закрыта", "grey"]) : ""}</div>
      <h3>${esc(t.title)}</h3>
      <p class="desc">${esc((t.description || "").slice(0, 130))}${(t.description || "").length > 130 ? "…" : ""}</p>
      <div class="tk-foot"><span>${esc(t.company_name || "")}</span><span>${t.deadline ? `до ${fdate(t.deadline)}` : fdate(t.created_at)}</span></div>
      ${t.reward ? `<div class="small" style="font-weight:700">Вознаграждение: ${esc(t.reward)}</div>` : ""}
    </a>`).join("")}</div>`;
}

function coAvatar(name, id, size = 52) {
  return avatar(name, id, size).replace('class="av"', 'class="av co-av"');
}
function companyGrid(list) {
  return `<div class="people">${list.map((c) => `
    <a class="person" href="#/c/${c.id}">
      <div class="top">${coAvatar(c.company_name, c.id)}<div><b>${esc(c.company_name || "Компания")}</b> <span class="badge-v" title="Компания проверена администратором">✓</span><div class="muted small">${esc(c.industry || "Сфера не указана")}</div></div></div>
      ${c.about ? `<p class="small" style="margin:0">${esc(c.about.slice(0, 120))}${c.about.length > 120 ? "…" : ""}</p>` : ""}
      <div class="row small" style="font-weight:700;margin-top:auto">
        ${c.open_tasks ? `<span class="tag ok">${c.open_tasks} ${plural(c.open_tasks, "открытая задача", "открытые задачи", "открытых задач")}</span>` : `<span class="tag grey">Нет открытых задач</span>`}
        ${c.completed ? `<span class="tag sun">Выполнено: ${c.completed}</span>` : ""}
      </div>
    </a>`).join("")}</div>`;
}

function peopleGrid(list) {
  return `<div class="people">${list.map((s) => `
    <a class="person" href="#/u/${s.id}">
      <div class="top">${avatar(s.full_name, s.id, 52)}<div><b>${esc(s.full_name || "Студент")}</b><div class="muted small">${esc(s.university || "")}</div></div></div>
      <div>${stars(s.avg_rating)} ${s.reviews ? `<span class="muted small">(${s.reviews} ${plural(s.reviews, "отзыв", "отзыва", "отзывов")})</span>` : ""}</div>
      ${skillChips(s.skills)}
      ${s.completed ? `<div class="small" style="font-weight:700">Выполнено задач: ${s.completed}</div>` : ""}
    </a>`).join("")}</div>`;
}

// ---------- tasks ----------
async function viewTasks() {
  const cat = qs().get("c") || "";
  let q = sb.from("tasks").select("*").order("created_at", { ascending: false });
  if (cat) q = q.eq("category", cat);
  const { data: raw, error } = await q;
  const data = [...(raw || []).filter((t) => t.status === "open"), ...(raw || []).filter((t) => t.status !== "open")];
  if (error) return fail(error);
  app.innerHTML = `<div class="page-head"><h1>Задачи</h1><p class="muted">Задачи от компаний. На открытые задачи может откликнуться любой зарегистрированный студент, закрытые показаны для примера.</p></div>
    <div class="toolbar">
      <label class="sr" for="q">Поиск по задачам</label><input id="q" type="search" placeholder="Поиск: баннер, Python, SMM…">
      <div class="chips"><button class="chip ${!cat ? "on" : ""}" data-c="">Все</button>${CATEGORIES.map((c) => `<button class="chip ${cat === c ? "on" : ""}" data-c="${c}">${c}</button>`).join("")}</div>
    </div><div id="board">${taskBoard(data)}</div>`;
  app.querySelectorAll(".chip").forEach((b) => b.onclick = () => go("#/tasks" + (b.dataset.c ? "?c=" + encodeURIComponent(b.dataset.c) : "")));
  app.querySelector("#q").oninput = (e) => {
    const v = e.target.value.toLowerCase().trim();
    const f = !v ? data : data.filter((t) => [t.title, t.description, t.company_name, t.category].join(" ").toLowerCase().includes(v));
    app.querySelector("#board").innerHTML = taskBoard(f, "Ничего не найдено. Попробуйте другое слово.");
  };
}

async function viewTask(id) {
  const { data: t, error } = await sb.from("tasks").select("*").eq("id", id).maybeSingle();
  if (error || !t) { app.innerHTML = `<div class="empty">Задача не найдена. <a href="#/tasks">Все задачи</a></div>`; return; }
  const p = state.profile;
  const isOwner = p && p.id === t.company_id;
  let side = "";

  if (!p && t.status !== "open") {
    side = `<div class="notice" style="background:#ECEFF5">Задача закрыта: компания больше не принимает отклики. <a href="#/tasks">Посмотреть открытые задачи</a></div>`;
  } else if (!p) {
    side = `<div class="panel"><h3>Хотите выполнить эту задачу?</h3><p class="muted">Зарегистрируйтесь как студент — это бесплатно и займёт минуту.</p><div class="row"><a class="btn" href="#/signup/student">Зарегистрироваться</a><a class="btn line" href="#/login">Войти</a></div></div>`;
  } else if (p.role === "student") {
    const { data: mine } = await sb.from("applications").select("*").eq("task_id", id).eq("student_id", p.id).maybeSingle();
    if (mine) {
      const [{ data: rv }, { data: myPayout }] = await Promise.all([
        sb.from("reviews").select("*").eq("application_id", mine.id).maybeSingle(),
        sb.from("payout_details").select("user_id").eq("user_id", p.id).maybeSingle(),
      ]);
      side = `<div class="panel stack"><div class="row between"><h3 style="margin:0">Ваш отклик</h3>${tag(APP_STATUS[mine.status])}</div>
        <p class="muted" style="white-space:pre-wrap">${esc(mine.message)}</p>
        ${mine.status === "accepted" ? `<div class="notice">Компания выбрала вас. Обсудите детали в чате, а когда работа будет готова, сдайте её ниже.</div>` : ""}
        ${mine.status === "revision" ? `<div class="notice">Компания просит правки:<br><b style="white-space:pre-wrap">${esc(mine.feedback || "")}</b><br>Исправьте работу и сдайте её снова.</div>` : ""}
        ${mine.submission_url && ["submitted", "completed"].includes(mine.status) ? `<div class="work-box"><div class="small muted">${mine.status === "completed" ? "Сданная работа" : `Работа сдана ${fdate(mine.submitted_at)}, ждём ответа компании`}</div>
          <a class="btn sm" href="${esc(safeUrl(mine.submission_url))}" target="_blank" rel="noopener">Открыть работу (${esc(linkLabel(mine.submission_url))})</a>
          ${mine.submission_note ? `<p class="small" style="margin:8px 0 0;white-space:pre-wrap">${esc(mine.submission_note)}</p>` : ""}</div>` : ""}
        ${["accepted", "revision", "submitted"].includes(mine.status) ? `
        <form id="submitF" class="work-form" ${mine.status === "submitted" ? "hidden" : ""}>
          <h3 style="margin:0">${mine.status === "revision" ? "Сдать исправленную работу" : mine.status === "submitted" ? "Обновить сданную работу" : "Сдать работу"}</h3>
          <label for="wu">Ссылка на готовую работу</label>
          <input id="wu" name="url" type="url" required placeholder="https://drive.google.com/… или Figma, Behance, Canva, GitHub" value="${esc(mine.status === "submitted" ? mine.submission_url || "" : "")}">
          <p class="small muted" style="margin:6px 0 0">Проверьте, что доступ по ссылке открыт: в Google Drive — «Все, у кого есть ссылка».</p>
          <label for="wn">Комментарий для компании (необязательно)</label>
          <textarea id="wn" name="note" maxlength="1000" placeholder="Что сделано, на что обратить внимание">${esc(mine.status === "submitted" ? mine.submission_note || "" : "")}</textarea>
          <div style="height:12px"></div><button class="btn sun">${mine.status === "revision" ? "Сдать исправленную работу" : "Сдать работу"}</button>
        </form>
        ${mine.status === "submitted" ? `<button class="btn sm line" id="editSub">Изменить ссылку или комментарий</button>` : ""}` : ""}
        ${rv ? `<div class="review"><div>${stars(rv.rating)}</div><p>${esc(rv.body || "")}</p><span class="muted small">Отзыв компании</span></div>` : ""}
        ${mine.status === "completed" && mine.received_at ? `<div class="pay-box ok">✅ Вознаграждение получено: <b>${money(mine.payout_amount)}</b></div>` : ""}
        ${mine.status === "completed" && mine.paid_at && !mine.received_at ? `<div class="pay-box"><div>💸 Компания отметила перевод <b>${money(mine.payout_amount)}</b>. Проверьте Kaspi: в сообщении к переводу может быть код задачи <b>SB-${mine.id}</b>.</div>
          <div class="row" style="margin-top:10px"><button class="btn ok" id="gotPay">Деньги получены</button><a class="btn line" href="#/messages/${mine.id}">Не пришли? Написать компании</a></div></div>` : ""}
        ${mine.status === "completed" && !mine.paid_at && !myPayout && t.reward ? `<div class="pay-box">Если за задачу платят деньгами, укажите <a href="#/me?t=profile">Kaspi для выплат в профиле</a>. Номер увидит только эта компания.</div>` : ""}
        <div><a class="btn line" href="#/messages/${mine.id}">Открыть чат с компанией</a></div></div>`;
    } else if (t.status !== "open") {
      side = `<div class="notice" style="background:#ECEFF5">Задача закрыта: компания больше не принимает отклики. <a href="#/tasks">Посмотреть открытые задачи</a></div>`;
    } else if (t.status === "open") {
      side = `<form class="panel" id="applyF"><h3>Откликнуться</h3>
        <label for="msg">Почему вы подходите? Добавьте ссылку на похожие работы</label>
        <textarea id="msg" name="message" required placeholder="Коротко о себе, опыт, ссылка на портфолио"></textarea>
        <div style="height:14px"></div><button class="btn">Отправить отклик</button></form>`;
    }
  }

  let applicants = "";
  if (isOwner || state.isAdmin) {
    const [{ data: apps }, { data: revs }] = await Promise.all([
      sb.from("applications").select("*, student:profiles!applications_student_id_fkey(*)").eq("task_id", id).order("created_at"),
      sb.from("reviews").select("*").eq("task_id", id),
    ]);
    const rmap = Object.fromEntries((revs || []).map((r) => [r.application_id, r]));
    const pmap = {};
    if (isOwner) await Promise.all((apps || []).filter((a) => a.status === "completed").map(async (a) => { const { data } = await sb.rpc("payout_info", { app_id: a.id }); pmap[a.id] = data; }));
    applicants = `<div class="panel"><div class="row between"><h3 style="margin:0">Отклики (${apps?.length || 0})</h3>
      ${isOwner || state.isAdmin ? `<div class="row"><button class="btn sm line" id="toggleT">${t.status === "open" ? "Закрыть задачу" : "Открыть снова"}</button></div>` : ""}</div>
      <div style="height:14px"></div>
      ${!apps?.length ? `<div class="empty">Откликов пока нет. Поделитесь ссылкой на задачу в чатах студентов.</div>` : `<div class="list">${apps.map((a) => applicantCard(a, rmap[a.id], isOwner, pmap[a.id], t)).join("")}</div>`}</div>`;
  }

  app.innerHTML = `<div class="mid stack">
    <a href="#/tasks" class="small">Все задачи</a>
    ${isOwner && !p.verified ? `<div class="notice pending">Эту задачу пока видите только вы. Компания на проверке. Ваши задачи увидят студенты после того, как администратор Student Bridge подтвердит компанию — обычно в течение дня.</div>` : ""}
    <article class="panel">
      <div class="row"><span class="tag">${esc(t.category)}</span>${t.status === "closed" ? tag(["Закрыта", "grey"]) : tag(["Открыта", "ok"])}</div>
      <h1 style="font-size:clamp(26px,3.4vw,38px);margin-top:14px">${esc(t.title)}</h1>
      <div class="meta" style="margin-bottom:18px">${t.company_name ? `<a href="#/c/${t.company_id}">${esc(t.company_name)}</a>` : ""}${t.deadline ? `<span>Срок: до ${fdate(t.deadline)}</span>` : ""}${t.reward ? `<span>Вознаграждение: ${esc(t.reward)}</span>` : ""}<span>Опубликовано ${fdate(t.created_at)}</span></div>
      <p style="white-space:pre-wrap">${esc(t.description)}</p>
      <div class="row"><button class="btn sm line" id="shareT">Скопировать ссылку на задачу</button>${state.isAdmin ? `<a class="btn sm" href="#/edit-task/${t.id}">Редактировать задачу</a>` : ""}</div>
      ${isOwner && !state.isAdmin ? `<p class="small muted" style="margin:12px 0 0">Нужно изменить условия задачи? <a href="${esc(C?.SUPPORT_LINK || "#")}" target="_blank" rel="noopener">Напишите администратору</a> — мы проверим и внесём правки.</p>` : ""}
    </article>
    ${side}${applicants}</div>`;

  app.querySelector("#shareT").onclick = () => { navigator.clipboard?.writeText(location.href); toast("Ссылка скопирована"); };
  app.querySelector("#applyF")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const { error } = await sb.from("applications").insert({ task_id: t.id, student_id: p.id, message: formData(e.target).message });
    if (error) return fail(error);
    toast("Отклик отправлен"); viewTask(id);
  });
  app.querySelector("#gotPay")?.addEventListener("click", async () => {
    if (!confirm("Подтвердить, что деньги пришли на ваш Kaspi?")) return;
    const { data: mineNow } = await sb.from("applications").select("id").eq("task_id", t.id).eq("student_id", p.id).maybeSingle();
    const { error } = await sb.rpc("confirm_received", { app_id: mineNow.id });
    if (error) return fail(error);
    toast("Спасибо! Получение подтверждено"); viewTask(id);
  });
  app.querySelectorAll("[data-copy]").forEach((b) => b.onclick = () => { navigator.clipboard?.writeText(b.dataset.copy); toast("Скопировано"); });
  app.querySelectorAll("[data-payopen]").forEach((b) => b.onclick = () => { app.querySelector(`#pay-${b.dataset.payopen}`).hidden = false; b.hidden = true; });
  app.querySelectorAll("form[data-payform]").forEach((f) => f.onsubmit = async (e) => {
    e.preventDefault();
    const amount = Number(String(formData(f).amount).replace(/\D/g, ""));
    if (!amount) return toast("Укажите сумму перевода", true);
    if (!confirm(`Вы перевели студенту ${money(amount)}? Студент получит уведомление и подтвердит получение.`)) return;
    const { error } = await sb.rpc("mark_paid", { app_id: Number(f.dataset.payform), amount });
    if (error) return fail(error);
    toast("Перевод отмечен. Ждём подтверждения студента"); viewTask(id);
  });
  app.querySelector("#editSub")?.addEventListener("click", (e) => { app.querySelector("#submitF").hidden = false; e.target.hidden = true; });
  app.querySelector("#submitF")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    const btn = e.target.querySelector("button.btn"); btn.disabled = true;
    const { data: mineNow } = await sb.from("applications").select("id").eq("task_id", t.id).eq("student_id", p.id).maybeSingle();
    const { error } = await sb.rpc("submit_work", { app_id: mineNow.id, url: d.url.trim(), note: d.note || null });
    btn.disabled = false;
    if (error) return fail(error);
    toast("Работа сдана. Компания получила сообщение в чате"); viewTask(id);
  });
  app.querySelectorAll("[data-revise]").forEach((b) => b.onclick = () => {
    app.querySelector(`#rq-${b.dataset.revise}`).hidden = false; b.hidden = true;
  });
  app.querySelectorAll("form[data-rqform]").forEach((f) => f.onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await sb.rpc("request_revision", { app_id: Number(f.dataset.rqform), comment: formData(f).comment });
    if (error) return fail(error);
    toast("Студент получил запрос на правки в чате"); viewTask(id);
  });
  app.querySelector("#toggleT")?.addEventListener("click", async () => {
    const { error } = await sb.from("tasks").update({ status: t.status === "open" ? "closed" : "open" }).eq("id", t.id);
    if (error) return fail(error); viewTask(id);
  });
  app.querySelectorAll("[data-accept]").forEach((b) => b.onclick = async () => {
    if (!confirm("Выбрать этого студента исполнителем?")) return;
    const { error } = await sb.from("applications").update({ status: "accepted" }).eq("id", b.dataset.accept);
    if (error) return fail(error); toast("Студент выбран. Напишите ему в чате"); viewTask(id);
  });
  app.querySelectorAll("[data-reject]").forEach((b) => b.onclick = async () => {
    const { error } = await sb.from("applications").update({ status: "rejected" }).eq("id", b.dataset.reject);
    if (error) return fail(error); viewTask(id);
  });
  app.querySelectorAll("[data-review]").forEach((b) => b.onclick = () => {
    const box = app.querySelector(`#rv-${b.dataset.review}`);
    box.hidden = !box.hidden; b.hidden = true;
  });
  app.querySelectorAll("form[data-rvform]").forEach((f) => f.onsubmit = async (e) => {
    e.preventDefault();
    const d = formData(f);
    if (!d.rating) return toast("Поставьте оценку от 1 до 5", true);
    const { error } = await sb.from("reviews").insert({
      application_id: Number(f.dataset.rvform), task_id: t.id, company_id: p.id, student_id: f.dataset.student,
      rating: Number(d.rating), body: d.body || null,
    });
    if (error) return fail(error);
    await sb.from("applications").update({ status: "completed" }).eq("id", f.dataset.rvform);
    toast("Отзыв опубликован"); viewTask(id);
  });
}

function payoutCard(a, pi, t) {
  if (!pi) return "";
  if (pi.received_at) return `<div class="pay-box ok" style="width:100%">✅ Студент подтвердил получение <b>${money(pi.payout_amount)}</b></div>`;
  if (pi.paid_at) return `<div class="pay-box" style="width:100%">💸 Вы отметили перевод <b>${money(pi.payout_amount)}</b>. Ждём, когда студент подтвердит получение.</div>`;
  const hasMoney = /\d/.test(t.reward || "");
  const body = !pi.kaspi_phone
    ? `<p class="small" style="margin:0">Студент ещё не указал Kaspi для выплат. <a href="#/messages/${a.id}">Попросите в чате</a> добавить номер в профиль: Кабинет → Профиль → «Kaspi для выплат».</p>`
    : `<div class="pay-grid">
        <div class="pay-row"><span>Вознаграждение в задаче</span><b>${esc(t.reward || "не указано")}</b></div>
        <div class="pay-row"><span>Получатель</span><b>${esc(pi.recipient_name)}</b></div>
        <div class="pay-row"><span>Kaspi по номеру</span><b>${esc(fmtPhone(pi.kaspi_phone))}</b><button type="button" class="linkbtn small" data-copy="${esc(pi.kaspi_phone)}">Копировать</button></div>
        <div class="pay-row"><span>Код задачи, по желанию<br><small class="muted">впишите в сообщение к переводу, чтобы студент понял, за что деньги</small></span><b>${esc(pi.code)}</b><button type="button" class="linkbtn small" data-copy="${esc(pi.code)}">Копировать</button></div>
      </div>
      <form data-payform="${a.id}" class="row" style="margin-top:12px;align-items:flex-end">
        <div><label for="am-${a.id}" style="margin-top:0">Сумма перевода, ₸</label><input id="am-${a.id}" name="amount" inputmode="numeric" value="${guessAmount(t.reward)}" style="max-width:180px"></div>
        <button class="btn ok">Я перевёл(а)</button>
      </form>
      <p class="small muted" style="margin:8px 0 0">Переведите в своём Kaspi по номеру и нажмите «Я перевёл(а)». Студент подтвердит получение. Платформа деньги не хранит.</p>`;
  return `${hasMoney ? "" : `<button type="button" class="linkbtn small" data-payopen="${a.id}">Есть денежное вознаграждение? Выплатить</button>`}
    <div class="pay-box" id="pay-${a.id}" style="width:100%" ${hasMoney ? "" : "hidden"}><b style="display:block;margin-bottom:10px">Выплатить вознаграждение</b>${body}</div>`;
}

function applicantCard(a, review, isOwner, payout, task) {
  const s = a.student || {};
  const url = safeUrl(s.portfolio_url);
  const canReview = isOwner && ["accepted", "submitted"].includes(a.status) && !review;
  const work = safeUrl(a.submission_url);
  return `<div class="item" style="align-items:flex-start;flex-direction:column">
    <div class="row between" style="width:100%;align-items:flex-start">
      <div class="row" style="align-items:flex-start;flex:1;min-width:240px">
        ${avatar(s.full_name, s.id)}
        <div style="flex:1">
          <a href="#/u/${s.id}"><b>${esc(s.full_name || "Студент")}</b></a> ${tag(APP_STATUS[a.status])}
          <div class="muted small">${esc(s.university || "")}</div>
          ${skillChips(s.skills)}
          ${url ? `<div class="small" style="margin-top:6px"><a href="${esc(url)}" target="_blank" rel="noopener">Портфолио</a></div>` : ""}
          <p class="small" style="margin:8px 0 0;white-space:pre-wrap">${esc(a.message)}</p>
          ${a.status !== "pending" && s.email ? `<div class="small muted" style="margin-top:6px">Почта: ${esc(s.email)}</div>` : ""}
        </div>
      </div>
      ${isOwner ? `<div class="row">
        <a class="btn sm line" href="#/messages/${a.id}">Чат</a>
        ${a.status === "pending" ? `<button class="btn sm ok" data-accept="${a.id}">Выбрать</button><button class="btn sm bad" data-reject="${a.id}">Отклонить</button>` : ""}
        ${canReview && a.status === "submitted" ? `<button class="btn sm sun" data-review="${a.id}">Принять и оценить</button><button class="btn sm line" data-revise="${a.id}">Нужны правки</button>` : ""}
      </div>` : ""}
    </div>
    ${a.status === "accepted" && isOwner ? `<div class="work-box" style="width:100%"><span class="small muted">Студент ещё не сдал работу. Когда сдаст, здесь появится ссылка, а вам придёт сообщение в чат.</span>
      ${canReview ? ` <button class="linkbtn small" data-review="${a.id}">Работу передали в чате? Завершить и оценить</button>` : ""}</div>` : ""}
    ${a.status === "revision" ? `<div class="work-box" style="width:100%"><span class="small muted">Отправлено на доработку. Ваш комментарий:</span><p class="small" style="margin:4px 0 0;white-space:pre-wrap">${esc(a.feedback || "")}</p></div>` : ""}
    ${work && ["submitted", "completed"].includes(a.status) ? `<div class="work-box" style="width:100%">
      <div class="small muted">${a.status === "submitted" ? `Работа сдана ${fdate(a.submitted_at)}${a.revisions ? `, после правок: ${a.revisions}` : ""}` : "Сданная работа"}</div>
      <a class="btn sm" href="${esc(work)}" target="_blank" rel="noopener">Открыть работу (${esc(linkLabel(work))})</a>
      ${a.submission_note ? `<p class="small" style="margin:8px 0 0;white-space:pre-wrap">${esc(a.submission_note)}</p>` : ""}
    </div>` : ""}
    ${isOwner && a.status === "submitted" ? `<form data-rqform="${a.id}" id="rq-${a.id}" hidden style="width:100%;border-top:2px dashed var(--line);padding-top:14px;margin-top:6px">
      <label for="rqt-${a.id}" style="margin-top:0">Что нужно исправить?</label>
      <textarea id="rqt-${a.id}" name="comment" required minlength="3" maxlength="1000" placeholder="Например: сделайте логотип крупнее и добавьте адрес на второй баннер"></textarea>
      <div style="height:12px"></div><button class="btn">Отправить на доработку</button>
    </form>` : ""}
    ${review ? `<div class="review" style="margin-top:4px">${stars(review.rating)}<p>${esc(review.body || "")}</p></div>` : ""}
    ${isOwner && a.status === "completed" ? payoutCard(a, payout, task) : ""}
    ${canReview ? `<form data-rvform="${a.id}" data-student="${s.id}" id="rv-${a.id}" hidden style="width:100%;border-top:2px dashed var(--line);padding-top:14px;margin-top:6px">
      <b>Как студент справился с задачей?</b>
      <div class="rate" role="radiogroup" aria-label="Оценка">${[5, 4, 3, 2, 1].map((n) => `<input type="radio" id="r${a.id}-${n}" name="rating" value="${n}"><label for="r${a.id}-${n}" title="${n}">★</label>`).join("")}</div>
      <label for="rb-${a.id}">Отзыв (его увидят в профиле студента)</label>
      <textarea id="rb-${a.id}" name="body" maxlength="1000" placeholder="Что получилось хорошо, что можно улучшить"></textarea>
      <div style="height:12px"></div><button class="btn sun">Опубликовать отзыв</button>
    </form>` : ""}
  </div>`;
}

// ---------- students ----------
async function viewStudents() {
  const { data, error } = await sb.rpc("public_students");
  if (error) return fail(error);
  app.innerHTML = `<div class="page-head"><h1>Студенты</h1><p class="muted">Публичные профили студентов: навыки, выполненные задачи и отзывы компаний.</p></div>
    <div class="toolbar"><label class="sr" for="q">Поиск по навыкам</label><input id="q" type="search" placeholder="Навык или университет: Figma, Narxoz…"></div>
    <div id="grid">${data?.length ? peopleGrid(data) : `<div class="empty">Здесь появятся студенты, которые создадут профиль.</div>`}</div>`;
  app.querySelector("#q").oninput = (e) => {
    const v = e.target.value.toLowerCase().trim();
    const f = !v ? data : data.filter((s) => [s.full_name, s.skills, s.university, s.about].join(" ").toLowerCase().includes(v));
    app.querySelector("#grid").innerHTML = f.length ? peopleGrid(f) : `<div class="empty">Никого не нашли. Попробуйте другой навык.</div>`;
  };
}

async function viewProfile(uid) {
  const { data: s, error } = await sb.rpc("public_profile", { uid });
  if (error) return fail(error);
  if (!s) { app.innerHTML = `<div class="empty">Профиль скрыт или не найден. <a href="#/students">Все студенты</a></div>`; return; }
  const url = safeUrl(s.portfolio_url);
  const mine = state.profile?.id === s.id;
  app.innerHTML = `<div class="mid stack">
    ${mine && !s.is_public ? `<div class="notice">Ваш профиль скрыт — его видите только вы. Включить можно в кабинете.</div>` : ""}
    <section class="panel">
      <div class="prof-head">${avatar(s.full_name, s.id, 96)}
        <div style="flex:1;min-width:220px"><h1 style="font-size:clamp(26px,3.4vw,38px)">${esc(s.full_name)}</h1>
          <div class="muted">${esc(s.university || "")}</div>
          <div style="margin-top:8px">${stars(s.avg_rating)}</div>
        </div>
        <div class="row">${url ? `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">Открыть портфолио</a>` : ""}
          <button class="btn line" id="shareP">Скопировать ссылку</button></div>
      </div>
      <div class="bigstat">
        <div><b>${s.completed}</b><span>${plural(s.completed, "задача выполнена", "задачи выполнено", "задач выполнено")}</span></div>
        <div><b>${s.reviews.length}</b><span>${plural(s.reviews.length, "отзыв", "отзыва", "отзывов")}</span></div>
        <div><b>${fdate(s.created_at)}</b><span>на платформе с</span></div>
      </div>
    </section>
    ${s.skills || s.about ? `<section class="panel">${s.skills ? `<h3>Навыки</h3>${skillChips(s.skills)}` : ""}${s.about ? `<h3 style="margin-top:20px">О себе</h3><p style="white-space:pre-wrap">${esc(s.about)}</p>` : ""}</section>` : ""}
    <section class="panel"><h3>Выполненные задачи и отзывы компаний</h3>
      ${s.reviews.length ? `<div class="stack">${s.reviews.map((r) => `<div class="review">${stars(r.rating, false)}<p>${esc(r.body || "Без текста")}</p><div class="muted small"><b>${esc(r.company_name)}</b>, задача «${esc(r.task_title)}», ${fdate(r.created_at)}</div>${safeUrl(r.work_url) ? `<a class="btn sm line" style="margin-top:8px" href="${esc(safeUrl(r.work_url))}" target="_blank" rel="noopener">Смотреть работу</a>` : ""}</div>`).join("")}</div>`
        : `<p class="muted">Отзывов пока нет. Они появятся после выполненных задач.</p>`}
    </section>
    ${mine ? `<a class="btn line" href="#/me?t=profile">Редактировать профиль</a>` : ""}
  </div>`;
  app.querySelector("#shareP").onclick = () => { navigator.clipboard?.writeText(location.href); toast("Ссылка на профиль скопирована"); };
}

// ---------- companies ----------
async function viewCompanies() {
  const { data, error } = await sb.rpc("public_companies");
  if (error) return fail(error);
  app.innerHTML = `<div class="page-head"><h1>Компании</h1><p class="muted">Компании, которые дают студентам реальные задачи. Откройте страницу компании, чтобы узнать, чем она занимается и какие задачи предлагает.</p></div>
    <div class="toolbar"><label class="sr" for="q">Поиск по компаниям</label><input id="q" type="search" placeholder="Название или сфера: кофейня, IT, образование…">
      ${!state.profile ? `<a class="btn sm sun" href="#/signup/company">Добавить свою компанию</a>` : ""}</div>
    <div id="grid">${data?.length ? companyGrid(data) : `<div class="empty">Здесь появятся компании после регистрации. <a href="#/signup/company">Зарегистрировать компанию</a></div>`}</div>`;
  app.querySelector("#q").oninput = (e) => {
    const v = e.target.value.toLowerCase().trim();
    const f = !v ? data : data.filter((c) => [c.company_name, c.industry, c.about].join(" ").toLowerCase().includes(v));
    app.querySelector("#grid").innerHTML = f.length ? companyGrid(f) : `<div class="empty">Ничего не найдено. Попробуйте другое слово.</div>`;
  };
}

async function viewCompany(uid) {
  const { data: c, error } = await sb.rpc("public_company", { uid });
  if (error) return fail(error);
  if (!c) { app.innerHTML = `<div class="empty">Компания не найдена. <a href="#/companies">Все компании</a></div>`; return; }
  const site = safeUrl(c.website);
  const open = c.tasks.filter((t) => t.status === "open");
  const closed = c.tasks.filter((t) => t.status !== "open");
  const mine = state.profile?.id === c.id;
  app.innerHTML = `<div class="mid stack">
    <a href="#/companies" class="small">Все компании</a>
    <section class="panel">
      <div class="prof-head">${coAvatar(c.company_name, c.id, 96)}
        <div style="flex:1;min-width:220px"><h1 style="font-size:clamp(26px,3.4vw,38px)">${esc(c.company_name)}</h1>
          <div class="muted">${esc(c.industry || "Сфера не указана")}</div>
          ${c.verified ? `<div style="margin-top:8px"><span class="badge-v">✓ Проверенная компания</span></div>` : `<div style="margin-top:8px"><span class="tag warn">На проверке</span></div>`}</div>
        <div class="row">${site ? `<a class="btn" href="${esc(site)}" target="_blank" rel="noopener">Сайт компании</a>` : ""}
          <button class="btn line" id="shareC">Скопировать ссылку</button></div>
      </div>
      <div class="bigstat">
        <div><b>${open.length}</b><span>${plural(open.length, "открытая задача", "открытые задачи", "открытых задач")}</span></div>
        <div><b>${c.completed}</b><span>${plural(c.completed, "задача выполнена", "задачи выполнено", "задач выполнено")}</span></div>
        <div><b>${c.students}</b><span>${plural(c.students, "студент поработал", "студента поработали", "студентов поработали")}</span></div>
        <div><b>${fdate(c.created_at)}</b><span>на платформе с</span></div>
      </div>
    </section>
    <section class="panel"><h3>О компании</h3>
      ${c.about ? `<p style="white-space:pre-wrap;margin:0">${esc(c.about)}</p>` : `<p class="muted" style="margin:0">Компания пока не добавила описание.${mine ? ` <a href="#/me?t=profile">Добавить описание</a>` : ""}</p>`}
    </section>
    <section><h2 style="font-size:24px;margin:8px 0 16px">Открытые задачи</h2>
      ${open.length ? taskBoard(open) : `<div class="empty">Сейчас открытых задач нет.${mine ? ` <a href="#/new-task">Разместить задачу</a>` : ""}</div>`}
    </section>
    ${closed.length ? `<section class="panel"><h3>Завершённые задачи</h3><div class="list">${closed.map((t) => `<a class="item" href="#/task/${t.id}"><div><b>${esc(t.title)}</b><div class="muted small">${esc(t.category)}, ${fdate(t.created_at)}</div></div>${tag(["Закрыта", "grey"])}</a>`).join("")}</div></section>` : ""}
    <section class="panel"><h3>Отзывы компании о студентах</h3>
      ${c.reviews.length ? `<div class="stack">${c.reviews.map((r) => `<div class="review">${stars(r.rating, false)}<p>${esc(r.body || "Без текста")}</p><div class="muted small">О работе ${r.student_id ? `<a href="#/u/${r.student_id}">${esc(r.student_name)}</a>` : esc(r.student_name)} над задачей «${esc(r.task_title)}», ${fdate(r.created_at)}</div></div>`).join("")}</div>`
        : `<p class="muted" style="margin:0">Отзывов пока нет. Они появятся, когда студенты выполнят задачи компании.</p>`}
    </section>
    ${mine ? `<a class="btn line" href="#/me?t=profile">Редактировать страницу компании</a>` : ""}
  </div>`;
  app.querySelector("#shareC").onclick = () => { navigator.clipboard?.writeText(location.href); toast("Ссылка на компанию скопирована"); };
}

// ---------- messages ----------
async function viewMessages(appId) {
  if (!state.profile) return go("#/login");
  const { data: convs, error } = await sb.rpc("my_conversations");
  if (error) return fail(error);
  const list = (convs || []).map((c) => `
    <a class="conv ${Number(appId) === c.application_id ? "on" : ""}" href="#/messages/${c.application_id}">
      ${avatar(c.other_name, c.other_id, 42)}
      <div class="txt"><b>${esc(c.other_name || "Собеседник")}</b><span>${esc(c.task_title)}</span><span>${c.last_body === "" ? "<i>Сообщение удалено</i>" : esc(c.last_body || "Нет сообщений")}</span></div>
      ${c.unread ? `<span class="dot">${c.unread}</span>` : ""}
    </a>`).join("");

  app.innerHTML = `<div class="page-head"><h1>Сообщения</h1></div>
    <div class="chat ${appId ? "has-thread" : ""}">
      <div class="convs">${list || `<div class="chat-empty"><div>Диалогов пока нет.<br>${state.profile.role === "student" ? `Откликнитесь на <a href="#/tasks">задачу</a>, и здесь появится чат с компанией.` : `Когда студенты откликнутся на ваши задачи, здесь появятся чаты.`}</div></div>`}</div>
      <div class="thread" id="thread">${appId ? "" : `<div class="chat-empty">Выберите диалог слева</div>`}</div>
    </div>`;
  if (appId) await openThread(Number(appId));
}

async function openThread(appId) {
  const box = app.querySelector("#thread");
  const { data: h } = await sb.rpc("chat_header", { app_id: appId });
  if (!h) { box.innerHTML = `<div class="chat-empty">Диалог недоступен</div>`; return; }
  const me = state.profile.id;
  const isStudent = h.student_id === me;
  const otherName = isStudent ? h.company_name : h.student_name;
  box.innerHTML = `
    <div class="thread-head">
      <div><a href="#/messages" class="small" style="display:none" id="backL">Все диалоги</a>
        <b>${isStudent ? esc(otherName) : `<a href="#/u/${h.student_id}">${esc(otherName)}</a>`}</b>
        <div class="small muted">Задача: <a href="#/task/${h.task_id}">${esc(h.task_title)}</a></div></div>
      ${tag(APP_STATUS[h.status])}
    </div>
    <div class="msgs" id="msgs" aria-live="polite"></div>
    <form class="composer" id="sendF"><label class="sr" for="body">Сообщение</label>
      <textarea id="body" name="body" maxlength="2000" placeholder="Напишите сообщение…" required></textarea>
      <button class="btn">Отправить</button></form>`;
  if (window.innerWidth <= 820) box.querySelector("#backL").style.display = "inline";

  const msgsEl = box.querySelector("#msgs");
  const SYS = /^(📎 Работа сдана:|✏️ Нужны правки:|💸 Компания отметила перевод|✅ Вознаграждение получено)/;
  let sig = "", lastId = 0;
  const bubble = (m) => {
    const mine = m.sender_id === me;
    if (m.deleted_at) return `<div class="bubble deleted ${mine ? "me" : ""}">Сообщение удалено<time>${ftime(m.created_at)}</time></div>`;
    const canDel = mine && !SYS.test(m.body || "");
    return `<div class="bubble ${mine ? "me" : ""}${SYS.test(m.body || "") ? " sys" : ""}">${esc(m.body)}<time>${ftime(m.created_at)}${canDel ? ` <button type="button" class="del-msg" data-del="${m.id}" aria-label="Удалить сообщение">· Удалить</button>` : ""}</time></div>`;
  };
  const load = async () => {
    const { data } = await sb.from("messages").select("*").eq("application_id", appId).order("id");
    const rows = data || [];
    const newSig = rows.map((m) => m.id + (m.deleted_at ? "d" : "")).join(",");
    if (newSig === sig) return;
    const atBottom = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 60;
    const gotNew = rows.length && rows[rows.length - 1].id > lastId;
    sig = newSig;
    msgsEl.innerHTML = rows.length ? rows.map(bubble).join("") : `<div class="chat-empty">Начните диалог: поздоровайтесь и уточните детали задачи.</div>`;
    if (gotNew || atBottom) msgsEl.scrollTop = msgsEl.scrollHeight;
    if (gotNew && lastId && rows.some((m) => m.id > lastId && m.sender_id !== me)) { await sb.rpc("mark_read", { app_id: appId }); refreshUnread(); }
    lastId = rows.length ? rows[rows.length - 1].id : 0;
  };
  msgsEl.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-del]"); if (!b) return;
    if (!confirm("Удалить сообщение? Собеседник увидит надпись «Сообщение удалено».")) return;
    const { error } = await sb.rpc("delete_message", { msg_id: Number(b.dataset.del) });
    if (error) return fail(error);
    toast("Сообщение удалено"); await load();
  });
  await load();
  await sb.rpc("mark_read", { app_id: appId }); refreshUnread();
  timers.push(setInterval(load, 4000));

  const f = box.querySelector("#sendF"), ta = f.querySelector("textarea");
  ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); f.requestSubmit(); } });
  f.onsubmit = async (e) => {
    e.preventDefault();
    const body = ta.value.trim(); if (!body) return;
    ta.value = "";
    const { error } = await sb.from("messages").insert({ application_id: appId, sender_id: me, body });
    if (error) { ta.value = body; return fail(error); }
    await load();
  };
}

// ---------- auth pages ----------
function viewSignup(role) {
  if (state.profile) return go("#/me");
  role = role === "company" ? "company" : "student";
  app.innerHTML = `<div class="narrow"><form class="panel" id="f">
    <div class="tabs"><button type="button" class="${role === "student" ? "on" : ""}" data-r="student">Я студент</button><button type="button" class="${role === "company" ? "on" : ""}" data-r="company">Я компания</button></div>
    <h2>${role === "student" ? "Регистрация студента" : "Регистрация компании"}</h2>
    <p class="muted">${role === "student" ? "Выполняйте реальные задачи, получайте отзывы и собирайте портфолио." : "Публикуйте задачи и проверяйте студентов на практике."}</p>
    ${role === "company" ? `<label for="cn">Название компании</label><input id="cn" name="company_name" required>` : ""}
    <label for="fn">${role === "company" ? "Ваше имя" : "Имя и фамилия"}</label><input id="fn" name="full_name" required autocomplete="name">
    <label for="em">Почта</label><input id="em" name="email" type="email" required autocomplete="email">
    <label for="pw">Пароль, минимум 6 символов</label><input id="pw" name="password" type="password" minlength="6" required autocomplete="new-password">
    <div style="height:20px"></div><button class="btn" style="width:100%">Создать аккаунт</button>
    <p class="small muted" style="margin-top:14px;text-align:center">Уже есть аккаунт? <a href="#/login">Войти</a></p>
  </form></div>`;
  app.querySelectorAll("[data-r]").forEach((b) => b.onclick = () => go("#/signup/" + b.dataset.r));
  app.querySelector("#f").onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button.btn"); btn.disabled = true;
    const d = formData(e.target);
    const { data, error } = await sb.auth.signUp({
      email: d.email.trim(), password: d.password,
      options: { data: { role, full_name: d.full_name, company_name: d.company_name || null }, emailRedirectTo: location.origin + location.pathname + "#/me" },
    });
    btn.disabled = false;
    if (error) return fail(error);
    if (!data.session) { app.innerHTML = `<div class="narrow panel"><h2>Проверьте почту</h2><p>Мы отправили письмо на <b>${esc(d.email)}</b>. Нажмите на ссылку в письме, чтобы подтвердить аккаунт.</p></div>`; return; }
    await loadSession(); toast("Аккаунт создан"); go("#/me?welcome=1");
  };
}

function viewLogin() {
  if (state.profile) return go("#/me");
  app.innerHTML = `<div class="narrow"><form class="panel" id="f">
    <h2>Вход</h2>
    <label for="em">Почта</label><input id="em" name="email" type="email" required autocomplete="email">
    <label for="pw">Пароль</label><input id="pw" name="password" type="password" required autocomplete="current-password">
    <div style="height:20px"></div><button class="btn" style="width:100%">Войти</button>
    <p class="small muted" style="margin-top:14px;text-align:center">Нет аккаунта? <a href="#/signup/student">Регистрация</a>. <a href="#" id="reset">Забыли пароль?</a></p>
  </form></div>`;
  app.querySelector("#f").onsubmit = async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    const { error } = await sb.auth.signInWithPassword({ email: d.email.trim(), password: d.password });
    if (error) return fail(error.message.includes("Invalid") ? { message: "Неверная почта или пароль" } : error);
    await loadSession(); go("#/me");
  };
  app.querySelector("#reset").onclick = async (e) => {
    e.preventDefault();
    const email = app.querySelector("[name=email]").value.trim();
    if (!email) return toast("Введите почту в поле выше", true);
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname + "#/me" });
    if (error) return fail(error); toast("Письмо для сброса пароля отправлено");
  };
}

// ---------- cabinet ----------
async function viewMe() {
  const p = state.profile;
  if (!p) return go("#/login");
  const tab = qs().get("t") || (p.role === "company" ? "tasks" : "apps");
  const welcome = qs().get("welcome");
  const tabs = p.role === "company" ? [["tasks", "Мои задачи"], ["profile", "Профиль"]] : [["apps", "Мои отклики"], ["profile", "Профиль"]];

  let body = "";
  if (tab === "profile") {
    if (p.role === "student") { const { data: pd } = await sb.from("payout_details").select("*").eq("user_id", p.id).maybeSingle(); state.payout = pd; }
    body = profileForm(p);
  }
  else if (tab === "tasks") {
    const { data } = await sb.from("tasks").select("*, applications(count)").eq("company_id", p.id).order("created_at", { ascending: false });
    body = `<div class="row between" style="margin-bottom:14px"><span class="muted">${data?.length || 0} ${plural(data?.length || 0, "задача", "задачи", "задач")}</span><a class="btn sm" href="#/new-task">Разместить задачу</a></div>
      ${!data?.length ? `<div class="empty">У вас пока нет задач. <a href="#/new-task">Разместите первую</a> — это бесплатно.</div>` :
      `<div class="list">${data.map((t) => `<div class="item"><div><a href="#/task/${t.id}"><b>${esc(t.title)}</b></a><div class="muted small">${esc(t.category)}, ${fdate(t.created_at)}</div></div><div class="row"><span class="tag">${t.applications?.[0]?.count || 0} ${plural(t.applications?.[0]?.count || 0, "отклик", "отклика", "откликов")}</span>${t.status === "open" ? tag(["Открыта", "ok"]) : tag(["Закрыта", "grey"])}${state.isAdmin ? `<a class="btn sm line" href="#/edit-task/${t.id}">Редактировать</a>` : ""}</div></div>`).join("")}</div>`}`;
  } else {
    const { data } = await sb.from("applications").select("*, task:tasks(*)").eq("student_id", p.id).order("created_at", { ascending: false });
    body = !data?.length ? `<div class="empty">Вы ещё не откликались. <a href="#/tasks">Посмотрите открытые задачи</a></div>` :
      `<div class="list">${data.map((a) => `<div class="item"><div><a href="#/task/${a.task_id}"><b>${esc(a.task?.title)}</b></a><div class="muted small">${esc(a.task?.company_name || "")}, ${fdate(a.created_at)}</div></div><div class="row">${tag(APP_STATUS[a.status])}${a.paid_at && !a.received_at ? `<a class="btn sm ok" href="#/task/${a.task_id}">💸 Подтвердить получение</a>` : ""}${["accepted", "revision"].includes(a.status) ? `<a class="btn sm sun" href="#/task/${a.task_id}">${a.status === "revision" ? "Сдать исправления" : "Сдать работу"}</a>` : ""}<a class="btn sm line" href="#/messages/${a.id}">Чат</a></div></div>`).join("")}</div>`;
  }

  const needsProfile = p.role === "student" ? !p.skills : !p.contact || !p.about || !p.industry;
  app.innerHTML = `<div class="mid">
    ${welcome ? `<div class="notice" style="margin-bottom:18px">Аккаунт создан. ${p.role === "student" ? "Заполните профиль — компании смотрят навыки и портфолио." : "Заполните профиль компании и разместите первую задачу. Мы проверим компанию, и задача станет видна студентам."}</div>` : ""}
    ${p.role === "company" && !p.verified ? `<div class="notice pending" style="margin-bottom:18px">Компания на проверке. Ваши задачи увидят студенты после того, как администратор Student Bridge подтвердит компанию — обычно в течение дня. Чтобы проверка прошла быстрее, заполните в профиле сферу, сайт и описание.</div>` : ""}
    <div class="prof-head" style="margin-bottom:20px">${avatar(p.role === "company" ? p.company_name : p.full_name, p.id, 64)}
      <div style="flex:1"><h1 style="font-size:clamp(24px,3vw,34px)">${esc(p.role === "company" ? p.company_name || p.full_name : p.full_name)}</h1>
      <div class="muted">${p.role === "company" ? "Кабинет компании" : "Кабинет студента"}, ${esc(p.email)}</div></div>
      ${p.role === "student" ? `<a class="btn line" href="#/u/${p.id}">Мой публичный профиль</a>` : `<a class="btn line" href="#/c/${p.id}">Страница компании</a>`}
    </div>
    ${needsProfile && tab !== "profile" ? `<div class="notice" style="margin-bottom:16px">Профиль заполнен не полностью. <a href="#/me?t=profile">Заполнить профиль</a></div>` : ""}
    <div class="tabs">${tabs.map(([k, l]) => `<button data-t="${k}" class="${k === tab ? "on" : ""}">${l}</button>`).join("")}</div>
    ${body}</div>`;
  app.querySelectorAll("[data-t]").forEach((b) => b.onclick = () => go("#/me?t=" + b.dataset.t));
  app.querySelector("#profileF")?.addEventListener("submit", saveProfile);
}

function profileForm(p) {
  if (p.role === "company") return `<form class="panel" id="profileF">
    <label for="a1">Название компании</label><input id="a1" name="company_name" value="${esc(p.company_name)}" required>
    <div class="grid2"><div><label for="a5">Сфера деятельности</label><input id="a5" name="industry" value="${esc(p.industry)}" placeholder="Кофейня, IT, образование, ритейл…"></div>
    <div><label for="a6">Сайт или Instagram</label><input id="a6" name="website" type="url" value="${esc(p.website)}" placeholder="https://"></div></div>
    <label for="a2">Контактное лицо</label><input id="a2" name="full_name" value="${esc(p.full_name)}">
    <label for="a3">Контакт для студентов: Telegram, телефон или сайт</label><input id="a3" name="contact" value="${esc(p.contact)}">
    <label for="a4">О компании: чем занимаетесь, для кого, почему студентам интересно с вами работать</label><textarea id="a4" name="about">${esc(p.about)}</textarea>
    <p class="small muted" style="margin:8px 0 0">Название, сфера, сайт и описание видны всем на странице компании. Контакт для студентов виден только выбранным исполнителям.</p>
    <div style="height:18px"></div><button class="btn">Сохранить профиль</button></form>`;
  return `<form class="panel" id="profileF">
    <div class="grid2"><div><label for="b1">Имя и фамилия</label><input id="b1" name="full_name" value="${esc(p.full_name)}" required></div>
    <div><label for="b2">Университет и курс</label><input id="b2" name="university" value="${esc(p.university)}" placeholder="Narxoz, 3 курс"></div></div>
    <label for="b3">Навыки через запятую</label><input id="b3" name="skills" value="${esc(p.skills)}" placeholder="Figma, SMM, Python, монтаж">
    <label for="b4">Ссылка на портфолио: Behance, GitHub, Google Drive</label><input id="b4" name="portfolio_url" type="url" value="${esc(p.portfolio_url)}" placeholder="https://">
    <label for="b5">О себе</label><textarea id="b5" name="about" placeholder="Чем хотите заниматься, какой опыт есть">${esc(p.about)}</textarea>
    <label class="check"><input type="checkbox" name="is_public" ${p.is_public !== false ? "checked" : ""}> <span>Показывать мой профиль в каталоге студентов. Почта и контакты не публикуются.</span></label>
    <fieldset class="payout-fs">
      <legend>Kaspi для выплат</legend>
      <p class="small muted" style="margin:0">Нужен, если за задачу платят деньгами. Номер увидит только компания, которая приняла вашу работу. Номер карты не нужен.</p>
      <div class="grid2"><div><label for="k1">Номер телефона в Kaspi</label><input id="k1" name="kaspi_phone" inputmode="tel" placeholder="+7 701 123 45 67" value="${esc(fmtPhone(state.payout?.kaspi_phone))}"></div>
      <div><label for="k2">Имя получателя, как в Kaspi</label><input id="k2" name="recipient_name" maxlength="60" placeholder="Аружан С." value="${esc(state.payout?.recipient_name || "")}"></div></div>
    </fieldset>
    <div style="height:18px"></div><button class="btn">Сохранить профиль</button></form>`;
}

async function saveProfile(e) {
  e.preventDefault();
  const d = formData(e.target);
  let payout = null;
  if (state.profile.role === "student") {
    d.is_public = !!e.target.querySelector("[name=is_public]").checked;
    const rawPhone = (d.kaspi_phone || "").trim(), rname = (d.recipient_name || "").trim();
    delete d.kaspi_phone; delete d.recipient_name;
    if (rawPhone || rname) {
      const ph = normPhone(rawPhone);
      if (!ph) return toast("Проверьте номер Kaspi: нужен казахстанский номер, например +7 701 123 45 67", true);
      if (rname.length < 2) return toast("Укажите имя получателя, как оно показано в Kaspi", true);
      payout = { user_id: state.profile.id, kaspi_phone: ph, recipient_name: rname, updated_at: new Date().toISOString() };
    } else payout = "delete";
  }
  const { error } = await sb.from("profiles").update(d).eq("id", state.profile.id);
  if (error) return fail(error);
  if (payout === "delete") await sb.from("payout_details").delete().eq("user_id", state.profile.id);
  else if (payout) { const { error: e2 } = await sb.from("payout_details").upsert(payout); if (e2) return fail(e2); }
  await loadSession(); toast("Профиль сохранён"); viewMe();
}

function viewNewTask() {
  const p = state.profile;
  if (!p) return go("#/signup/company");
  if (p.role !== "company") { app.innerHTML = `<div class="empty">Размещать задачи могут только компании. <a href="#/tasks">Смотреть задачи</a></div>`; return; }
  app.innerHTML = `<div class="mid stack">
    <section class="ai-box" aria-labelledby="aiH">
      <div class="ai-head"><span class="ai-badge" aria-hidden="true">ИИ</span><div><h3 id="aiH" style="margin:0">ИИ-помощник</h3><p class="small" style="margin:2px 0 0">Опишите своими словами, что нужно. Помощник составит задачу, а вы её проверите и опубликуете.</p></div></div>
      <label class="sr" for="aiP">Что нужно сделать</label>
      <textarea id="aiP" maxlength="2000" placeholder="Например: у нас кофейня в Алматы, открываем вторую точку в январе. Нужны посты в Instagram про открытие, штук 5, в нашем стиле. Можем дать рекомендательное письмо."></textarea>
      <div class="row" style="margin-top:12px"><button type="button" class="btn sun" id="aiGo">Составить задачу</button><span class="small" id="aiState" aria-live="polite"></span></div>
      <p class="small" style="margin:10px 0 0;color:#8A9BC0">Текст обрабатывает нейросеть Google Gemini. Не указывайте конфиденциальные данные.</p>
      <div id="aiTips" class="ai-tips" hidden></div>
    </section>
    <form class="panel" id="f">
    ${!p.verified ? `<div class="notice pending" style="margin-bottom:16px">Компания на проверке. Ваши задачи увидят студенты после того, как администратор Student Bridge подтвердит компанию — обычно в течение дня. Задачу можно разместить уже сейчас.</div>` : ""}
    <h2>Новая задача</h2><p class="muted">Небольшой практический проект на 1–2 недели. Размещение бесплатное. Проверьте условия перед публикацией: после неё изменить их сможет только администратор, чтобы условия для студентов оставались честными.</p>
    <label for="t1">Название</label><input id="t1" name="title" required placeholder="Например: дизайн 3 баннеров для Instagram">
    <div class="grid2"><div><label for="t2">Категория</label><select id="t2" name="category">${CATEGORIES.map((c) => `<option>${c}</option>`).join("")}</select></div>
    <div><label for="t3">Срок</label><input id="t3" name="deadline" type="date"></div></div>
    <label for="t4">Что нужно сделать и какой результат ожидаете</label><textarea id="t4" name="description" required style="min-height:170px"></textarea>
    <label for="t5">Вознаграждение, если есть</label><input id="t5" name="reward" placeholder="Оплата, рекомендательное письмо, стажировка">
    <div style="height:20px"></div><button class="btn">Опубликовать задачу</button></form></div>`;
  app.querySelector("#f").onsubmit = async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    if (!d.deadline) delete d.deadline;
    const { data, error } = await sb.from("tasks").insert({ ...d, company_id: p.id, company_name: p.company_name || p.full_name }).select().single();
    if (error) return fail(error);
    toast("Задача опубликована"); go(`#/task/${data.id}`);
  };
  const aiBtn = app.querySelector("#aiGo"), aiState = app.querySelector("#aiState"), aiTips = app.querySelector("#aiTips");
  aiBtn.onclick = async () => {
    const prompt = app.querySelector("#aiP").value.trim();
    if (prompt.length < 10) return toast("Опишите задачу хотя бы одним предложением", true);
    aiBtn.disabled = true; aiState.textContent = "Составляю задачу…"; aiTips.hidden = true;
    const { data, error } = await sb.functions.invoke("ai-task", { body: { prompt } });
    aiBtn.disabled = false; aiState.textContent = "";
    let msg = data?.error;
    if (error && !msg) { try { msg = (await error.context?.json())?.error; } catch { /* ignore */ } }
    if (error || msg) return toast(msg || "ИИ-помощник сейчас недоступен. Заполните задачу вручную.", true);
    const F = (n) => app.querySelector(`#f [name="${n}"]`);
    F("title").value = data.title; F("category").value = data.category; F("description").value = data.description;
    if (data.reward && !F("reward").value) F("reward").value = data.reward;
    const d = new Date(); d.setDate(d.getDate() + data.deadline_days); F("deadline").value = d.toISOString().slice(0, 10);
    if (data.tips) { aiTips.innerHTML = `<b>Совет помощника:</b> ${esc(data.tips)}`; aiTips.hidden = false; }
    aiBtn.textContent = "Составить заново";
    toast("Черновик готов. Проверьте поля и опубликуйте");
    F("title").focus();
  };
}

async function viewEditTask(id) {
  const p = state.profile;
  if (!p) return go("#/login");
  const { data: t } = await sb.from("tasks").select("*").eq("id", id).maybeSingle();
  if (!t) { app.innerHTML = `<div class="empty">Задача не найдена. <a href="#/me">В кабинет</a></div>`; return; }
  if (!state.isAdmin) { app.innerHTML = `<div class="empty">Условия задачи может изменить только администратор Student Bridge. <a href="${esc(C?.SUPPORT_LINK || "#")}" target="_blank" rel="noopener">Написать администратору</a></div>`; return; }
  const { count } = await sb.from("applications").select("id", { count: "exact", head: true }).eq("task_id", id);
  app.innerHTML = `<div class="mid stack">
    <a href="#/task/${t.id}" class="small">Вернуться к задаче</a>
    ${count ? `<div class="notice">На задачу уже ${count} ${plural(count, "отклик", "отклика", "откликов")}. Если меняете суть задачи, предупредите студентов в чате.</div>` : ""}
    <form class="panel" id="f">
    <h2>Редактировать задачу</h2><p class="muted">Вы редактируете как администратор. Компания «${esc(t.company_name || "")}» увидит изменения на странице задачи.</p>
    <label for="t1">Название</label><input id="t1" name="title" required value="${esc(t.title)}">
    <div class="grid2"><div><label for="t2">Категория</label><select id="t2" name="category">${CATEGORIES.map((c) => `<option ${c === t.category ? "selected" : ""}>${c}</option>`).join("")}</select></div>
    <div><label for="t3">Срок</label><input id="t3" name="deadline" type="date" value="${esc(t.deadline || "")}"></div></div>
    <label for="t4">Что нужно сделать и какой результат ожидаете</label><textarea id="t4" name="description" required style="min-height:200px">${esc(t.description)}</textarea>
    <label for="t5">Вознаграждение, если есть</label><input id="t5" name="reward" value="${esc(t.reward || "")}" placeholder="Оплата, рекомендательное письмо, стажировка">
    <label class="check"><input type="checkbox" name="open" ${t.status === "open" ? "checked" : ""}> <span>Задача открыта для откликов</span></label>
    <div class="row" style="margin-top:20px"><button class="btn">Сохранить изменения</button><a class="btn line" href="#/task/${t.id}">Отмена</a></div>
    </form></div>`;
  app.querySelector("#f").onsubmit = async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    const upd = { title: d.title.trim(), category: d.category, description: d.description, reward: d.reward || null,
      deadline: d.deadline || null, status: e.target.querySelector("[name=open]").checked ? "open" : "closed" };
    const { error } = await sb.from("tasks").update(upd).eq("id", t.id);
    if (error) return fail(error);
    toast("Изменения сохранены"); go(`#/task/${t.id}`);
  };
}

// ---------- admin ----------
async function viewAdmin() {
  if (!state.isAdmin) { app.innerHTML = `<div class="empty">Нет доступа. Добавьте свою почту в таблицу <code>admins</code> в Supabase.</div>`; return; }
  const tab = qs().get("t") || "users";
  const { count: pendingCos } = await sb.from("profiles").select("id", { count: "exact", head: true }).eq("role", "company").eq("verified", false);
  const { data: s, error } = await sb.rpc("admin_stats");
  if (error) return fail(error);

  const days = s.signups_by_day || [];
  const max = Math.max(1, ...days.map((d) => d.students + d.companies));
  const chart = days.length ? `<div class="bars">${days.slice(-30).map((d) => `<div class="b" title="${d.day}: ${d.students} студ., ${d.companies} комп.">
      <span>${d.students + d.companies}</span>
      <div style="width:100%;display:flex;flex-direction:column;justify-content:flex-end;height:110px">
        <i class="c" style="height:${(d.companies / max) * 110}px"></i><i style="height:${(d.students / max) * 110}px;border-radius:${d.companies ? 0 : "5px 5px 0 0"}"></i></div>
      <span>${d.day.slice(8)}.${d.day.slice(5, 7)}</span></div>`).join("")}</div>
      <div class="legend"><span><i style="background:var(--blue)"></i>студенты</span><span><i style="background:var(--ink)"></i>компании</span></div>` : `<div class="empty">Регистраций пока нет</div>`;

  let body = "";
  if (tab === "cos") {
    const { data } = await sb.from("profiles").select("*, tasks(count)").eq("role", "company").order("verified").order("created_at", { ascending: false });
    body = `<p class="muted small" style="margin-top:0">Задачи компании видны студентам только после подтверждения. Проверьте, что это реальный бизнес: название, сайт или Instagram, описание.</p>
      <div class="tablewrap"><table><tr><th>Дата</th><th>Компания</th><th>Почта</th><th>Сайт</th><th>Задач</th><th>Статус</th><th></th></tr>
      ${(data || []).map((c) => { const site = safeUrl(c.website); return `<tr><td>${fdate(c.created_at)}</td>
        <td><a href="#/c/${c.id}"><b>${esc(c.company_name || c.full_name)}</b></a><div class="muted small">${esc(c.industry || "сфера не указана")}</div>${c.about ? `<div class="small" style="max-width:300px">${esc(c.about.slice(0, 140))}${c.about.length > 140 ? "…" : ""}</div>` : `<div class="small muted">описания нет</div>`}</td>
        <td class="small">${esc(c.email)}</td>
        <td class="small">${site ? `<a href="${esc(site)}" target="_blank" rel="noopener">открыть</a>` : "—"}</td>
        <td>${c.tasks?.[0]?.count || 0}</td>
        <td>${c.verified ? tag(["Проверена", "ok"]) : tag(["Ждёт проверки", "warn"])}</td>
        <td>${c.verified ? `<button class="btn sm line" data-verify="${c.id}" data-v="0">Снять</button>` : `<button class="btn sm ok" data-verify="${c.id}" data-v="1">Подтвердить</button>`}</td></tr>`; }).join("")}</table></div>
      ${!data?.length ? `<div class="empty">Компаний пока нет</div>` : ""}`;
  } else if (tab === "apps") {
    const { data } = await sb.from("applications").select("*, student:profiles!applications_student_id_fkey(full_name,email), task:tasks(title,company_name)").order("created_at", { ascending: false });
    body = `<div class="tablewrap"><table><tr><th>Дата</th><th>Студент</th><th>Задача</th><th>Компания</th><th>Статус</th></tr>
      ${(data || []).map((a) => `<tr><td>${fdate(a.created_at)}</td><td>${esc(a.student?.full_name)}<div class="muted small">${esc(a.student?.email)}</div></td><td><a href="#/task/${a.task_id}">${esc(a.task?.title)}</a></td><td>${esc(a.task?.company_name)}</td><td>${tag(APP_STATUS[a.status])}${safeUrl(a.submission_url) ? `<div class="small" style="margin-top:4px"><a href="${esc(safeUrl(a.submission_url))}" target="_blank" rel="noopener">работа</a></div>` : ""}</td></tr>`).join("")}</table></div>
      ${!data?.length ? `<div class="empty">Откликов пока нет</div>` : ""}`;
  } else if (tab === "users") {
    const [{ data }, { data: adm }] = await Promise.all([
      sb.from("profiles").select("*").order("created_at", { ascending: false }),
      sb.from("admins").select("email"),
    ]);
    const admSet = new Set((adm || []).map((a) => a.email.toLowerCase()));
    const isAdm = (u) => admSet.has(String(u.email || "").toLowerCase());
    const rows = [...(data || []).filter(isAdm), ...(data || []).filter((u) => !isAdm(u))];
    const admCount = rows.filter(isAdm).length;
    body = `<p class="muted small" style="margin-top:0">Всего аккаунтов: ${rows.length}. Из них админов: ${admCount} — они не учитываются в статистике.</p>
      <div class="tablewrap"><table><tr><th>Дата</th><th>Имя или компания</th><th>Почта</th><th>Роль</th><th>Навыки или контакт</th></tr>
      ${rows.map((u) => `<tr${isAdm(u) ? ' class="adm-row"' : ""}><td>${fdate(u.created_at)}</td><td>${u.role === "student" ? `<a href="#/u/${u.id}">${esc(u.full_name)}</a>` : esc(u.company_name || u.full_name)}</td><td>${esc(u.email)}</td><td><div class="row" style="gap:6px">${isAdm(u) ? tag(["Админ", "sun"]) : ""}${u.role === "company" ? tag(["Компания", "grey"]) : tag(["Студент", ""])}</div></td><td class="small">${esc(u.skills || u.contact || u.university || "")}</td></tr>`).join("")}</table></div>`;
  } else if (tab === "reviews") {
    const { data } = await sb.from("reviews").select("*, task:tasks(title,company_name), student:profiles!reviews_student_id_fkey(full_name)").order("created_at", { ascending: false });
    body = `<div class="tablewrap"><table><tr><th>Дата</th><th>Студент</th><th>Компания и задача</th><th>Оценка</th><th>Отзыв</th></tr>
      ${(data || []).map((r) => `<tr><td>${fdate(r.created_at)}</td><td><a href="#/u/${r.student_id}">${esc(r.student?.full_name)}</a></td><td>${esc(r.task?.company_name)}<div class="muted small">${esc(r.task?.title)}</div></td><td>${stars(r.rating, false)}</td><td class="small">${esc(r.body || "")}</td></tr>`).join("")}</table></div>
      ${!data?.length ? `<div class="empty">Отзывов пока нет</div>` : ""}`;
  } else {
    const { data } = await sb.from("tasks").select("*, applications(count)").order("created_at", { ascending: false });
    const today = new Date().toISOString().slice(0, 10);
    const isOverdue = (t) => t.status === "open" && t.deadline && t.deadline < today;
    const filter = qs().get("f") || "all";
    const overdue = (data || []).filter(isOverdue);
    const rows = (data || []).filter((t) => filter === "open" ? t.status === "open" : filter === "closed" ? t.status !== "open" : filter === "overdue" ? isOverdue(t) : true);
    body = `<div class="row between" style="margin-bottom:14px">
        <div class="chips">${[["all", "Все"], ["open", "Открытые"], ["overdue", `Срок прошёл (${overdue.length})`], ["closed", "Закрытые"]].map(([k, l]) => `<button class="chip ${filter === k ? "on" : ""}" data-f="${k}">${l}</button>`).join("")}</div>
        ${overdue.length ? `<button class="btn sm bad" id="closeOverdue">Закрыть все просроченные (${overdue.length})</button>` : ""}
      </div>
      <div class="tablewrap"><table><tr><th>Дата</th><th>Задача</th><th>Компания</th><th>Срок</th><th>Отклики</th><th>Статус</th><th></th></tr>
      ${rows.map((t) => `<tr><td>${fdate(t.created_at)}</td><td><a href="#/task/${t.id}">${esc(t.title)}</a><div class="muted small">${esc(t.category)}</div></td><td>${esc(t.company_name)}</td>
        <td>${t.deadline ? fdate(t.deadline) : "—"}${isOverdue(t) ? `<div>${tag(["Срок прошёл", "warn"])}</div>` : ""}</td>
        <td>${t.applications?.[0]?.count || 0}</td>
        <td>${t.status === "open" ? tag(["Открыта", "ok"]) : tag(["Закрыта", "grey"])}</td>
        <td><div class="row" style="flex-wrap:nowrap"><button class="btn sm ${t.status === "open" ? "bad" : "line"}" data-toggle="${t.id}" data-st="${t.status}">${t.status === "open" ? "Закрыть" : "Открыть"}</button><a class="btn sm line" href="#/edit-task/${t.id}">Изменить</a></div></td></tr>`).join("")}</table></div>
      ${!rows.length ? `<div class="empty">Задач в этом списке нет</div>` : ""}`;
  }

  app.innerHTML = `
    <div class="row between" style="align-items:flex-end;margin-bottom:18px">
      <div><h1 style="font-size:clamp(26px,3.4vw,38px);margin:0">Статистика</h1><p class="muted" style="margin:6px 0 0">Данные на ${new Date().toLocaleString("ru-RU")}. Аккаунты админов не учитываются.</p></div>
      <div class="row"><button class="btn sm line" data-csv="profiles">CSV: пользователи</button><button class="btn sm line" data-csv="applications">CSV: отклики</button><button class="btn sm line" data-csv="reviews">CSV: отзывы</button></div>
    </div>
    ${pendingCos && tab !== "cos" ? `<div class="notice pending" style="margin-bottom:16px">${pendingCos} ${plural(pendingCos, "компания ждёт", "компании ждут", "компаний ждут")} проверки. <a href="#/admin?t=cos">Проверить</a></div>` : ""}
    <div class="kpis">
      <div class="kpi hl"><span>Пользователей</span><b>${s.users}</b></div>
      <div class="kpi"><span>Студентов</span><b>${s.students}</b></div>
      <div class="kpi"><span>Компаний</span><b>${s.companies}</b></div>
      <div class="kpi"><span>Задач</span><b>${s.tasks}</b></div>
      <div class="kpi"><span>Откликов</span><b>${s.applications}</b></div>
      <div class="kpi hl"><span>Успешных подборов</span><b>${s.accepted}</b></div>
      <div class="kpi"><span>Работ сдано</span><b>${s.submitted ?? 0}</b></div>
      ${s.payouts != null ? `<div class="kpi hl"><span>Выплачено студентам</span><b>${money(s.payouts_sum)}</b></div><div class="kpi"><span>Выплат подтверждено</span><b>${s.payouts}${s.payouts_pending ? ` <small style="font-size:13px;color:var(--warn)">+${s.payouts_pending} ждут</small>` : ""}</b></div>` : ""}
      <div class="kpi"><span>Выполнено задач</span><b>${s.completed}</b></div>
      <div class="kpi"><span>Средняя оценка</span><b>${s.avg_rating ?? "—"}</b></div>
      <div class="kpi"><span>Отзывов</span><b>${s.reviews}</b></div>
      <div class="kpi"><span>Сообщений в чатах</span><b>${s.messages}</b></div>
      <div class="kpi"><span>Компаний с задачами</span><b>${s.active_companies}</b></div>
      <div class="kpi"><span>Студентов с откликами</span><b>${s.active_students}</b></div>
      ${s.ai_uses != null ? `<div class="kpi hl"><span>Задач составлено с ИИ</span><b>${s.ai_uses}</b></div><div class="kpi"><span>Компаний пользовались ИИ</span><b>${s.ai_companies}</b></div>` : ""}
    </div>
    <div class="panel" style="margin-bottom:18px"><h3>Регистрации по дням</h3>${chart}</div>
    <div class="tabs">${[["users", "Пользователи"], ["cos", `Компании${pendingCos ? ` <span class="dot">${pendingCos}</span>` : ""}`], ["apps", "Отклики"], ["tasks", "Задачи"], ["reviews", "Отзывы"]].map(([k, l]) => `<button data-t="${k}" class="${k === tab ? "on" : ""}">${l}</button>`).join("")}</div>
    <div class="panel">${body}</div>`;
  app.querySelectorAll("[data-t]").forEach((b) => b.onclick = () => go("#/admin?t=" + b.dataset.t));
  app.querySelectorAll("[data-csv]").forEach((b) => b.onclick = () => exportCsv(b.dataset.csv));
  app.querySelectorAll("[data-verify]").forEach((b) => b.onclick = async () => {
    const on = b.dataset.v === "1";
    if (!on && !confirm("Снять подтверждение? Задачи компании пропадут из ленты для студентов.")) return;
    b.disabled = true;
    const { error } = await sb.from("profiles").update({ verified: on }).eq("id", b.dataset.verify);
    if (error) { b.disabled = false; return fail(error); }
    toast(on ? "Компания подтверждена, её задачи видны студентам" : "Подтверждение снято"); viewAdmin();
  });
  app.querySelectorAll("[data-f]").forEach((b) => b.onclick = () => go("#/admin?t=tasks" + (b.dataset.f !== "all" ? "&f=" + b.dataset.f : "")));
  app.querySelectorAll("[data-toggle]").forEach((b) => b.onclick = async () => {
    const closing = b.dataset.st === "open";
    if (closing && !confirm("Закрыть задачу? Студенты больше не смогут на неё откликаться. Открыть снова можно в любой момент.")) return;
    b.disabled = true;
    const { error } = await sb.from("tasks").update({ status: closing ? "closed" : "open" }).eq("id", b.dataset.toggle);
    if (error) { b.disabled = false; return fail(error); }
    toast(closing ? "Задача закрыта" : "Задача снова открыта"); viewAdmin();
  });
  app.querySelector("#closeOverdue")?.addEventListener("click", async (e) => {
    const today = new Date().toISOString().slice(0, 10);
    if (!confirm("Закрыть все открытые задачи, у которых прошёл срок?")) return;
    e.target.disabled = true;
    const { data, error } = await sb.from("tasks").update({ status: "closed" }).eq("status", "open").lt("deadline", today).select("id");
    if (error) { e.target.disabled = false; return fail(error); }
    toast(`Закрыто задач: ${data?.length || 0}`); viewAdmin();
  });
}

async function exportCsv(table) {
  const { data, error } = await sb.from(table).select("*").order("created_at");
  if (error) return fail(error);
  if (!data.length) return toast("Нет данных для выгрузки", true);
  const cols = Object.keys(data[0]);
  const csv = "﻿" + [cols.join(";"), ...data.map((r) => cols.map((c) => `"${String(r[c] ?? "").replace(/"/g, '""')}"`).join(";"))].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `student-bridge-${table}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
}

// ---------- router ----------
async function route() {
  timers.forEach(clearInterval); timers = [];
  app.classList.remove("flush");
  if (!CONFIGURED) return setupNeeded();
  const h = location.hash.replace(/^#/, "").split("?")[0] || "/";
  const parts = h.split("/").filter(Boolean);
  renderNav();
  window.scrollTo(0, 0);
  try {
    switch (parts[0]) {
      case undefined: return await viewHome();
      case "tasks": return await viewTasks();
      case "task": return await viewTask(Number(parts[1]));
      case "students": return await viewStudents();
      case "u": return await viewProfile(parts[1]);
      case "companies": return await viewCompanies();
      case "c": return await viewCompany(parts[1]);
      case "messages": return await viewMessages(parts[1]);
      case "signup": return viewSignup(parts[1]);
      case "login": return viewLogin();
      case "me": return await viewMe();
      case "new-task": return viewNewTask();
      case "edit-task": return await viewEditTask(Number(parts[1]));
      case "admin": return await viewAdmin();
      default: return await viewHome();
    }
  } catch (e) { fail(e); }
}

document.getElementById("supportLink").href = C?.SUPPORT_LINK || "#";
document.querySelector("[data-faq]")?.addEventListener("click", (e) => { e.preventDefault(); location.hash = "#/?faq=1"; });
window.addEventListener("hashchange", route);
if (sb) sb.auth.onAuthStateChange((evt) => { if (evt === "SIGNED_IN" || evt === "SIGNED_OUT") loadSession(); });
setInterval(refreshUnread, 30000);
await loadSession();
route();
