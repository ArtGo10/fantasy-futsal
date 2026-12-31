const $ = selector => document.querySelector(selector);
const video = $("video");
const panel = $("#scene");
const caption = $("#caption");
const replay = $("#replay");
const volume = $("#volume");
const icon = name => `<svg aria-hidden="true"><use href="#${name}"/></svg>`;
const key = "filthy-animal:v1";
const names = /^(жора|жорик|жорка|жорж|жорочка|георгий|георгій|гоша|z[hj]ora|jora|george|georgiy|georgy|georgii|zhoryk|zhorik)$/i;

function restore() {
  try { return JSON.parse(localStorage.getItem(key)) || {}; }
  catch { return {}; }
}
const saved = restore();
// Continue an unfinished run with the updated choices.
if (saved.scene === "sayLove") saved.scene = "admit";
let current = Object.hasOwn(scenes, saved.scene) ? saved.scene : "welcome";
let muted = Boolean(saved.muted);
const savedGear = Array.isArray(saved.pack) ? saved.pack.map(id => id === "compass" ? "phone" : id) : [];
const packed = new Set(gear.filter(([id,,ok]) => ok && savedGear.includes(id)).map(([id]) => id));
let failures = 0;
let message = "";
let lastCues = [];
let draft = "";
let busy = false;
let stopClip;

function save() {
  try { localStorage.setItem(key, JSON.stringify({scene:current, muted, pack:[...packed]})); }
  catch { /* The quest also works without persistent storage. */ }
}

function renderSound() {
  video.muted = muted;
  volume.setAttribute("aria-pressed", String(!muted));
  volume.innerHTML = icon(muted ? "quiet" : "sound") + (muted ? "<span>Без звука</span>" : "<span>Звук вкл.</span>");
}
volume.onclick = () => { muted = !muted; renderSound(); save(); };

function replacePanel(html) {
  panel.innerHTML = html;
  panel.focus({preventScroll:true});
}
function label(text) { return `<div class="label">${text}</div>`; }
function primary(text, symbol = "arrow") {
  return `<button type="button" class="primary">${icon(symbol)}${text}</button>`;
}

// Keep the same video element across cues so mobile browsers retain playback permission.
function showClip(id) {
  return new Promise(resolve => {
    let settled = false;
    const started = performance.now();
    const limit = Math.max(1150, lines[id].length * 46);
    let timeout;
    function finish() {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      video.onended = video.onerror = video.onplaying = null;
      video.pause();
      stopClip = null;
      resolve();
    }
    function holdCaption() {
      if (settled) return;
      clearTimeout(timeout);
      timeout = setTimeout(finish, Math.max(0, limit - (performance.now() - started)));
    }
    function fallback() {
      if (settled) return;
      video.pause();
      video.removeAttribute("src");
      video.onerror = null;
      video.load();
      holdCaption();
    }
    stopClip = finish;
    caption.textContent = lines[id];
    video.onended = holdCaption;
    video.onerror = fallback;
    timeout = setTimeout(fallback, 5500);
    video.onplaying = () => {
      clearTimeout(timeout);
      timeout = setTimeout(finish, 8000);
    };
    video.src = "/filthy-animal/clips/" + id + ".mp4";
    video.play().catch(fallback);
  });
}

async function play(cues) {
  if (busy || !cues?.length) return;
  busy = true;
  setStage();
  lastCues = cues;
  replay.hidden = true;
  let skip = false;
  window.scrollTo(0,0);
  replacePanel(`<div class="cut">${label("На экране")}<h2 id="line" aria-live="polite"></h2>
    <button class="skip" type="button">${icon("skip")} Пропустить</button></div>`);
  $(".skip").onclick = () => { skip = true; stopClip?.(); };
  for (const cue of cues) {
    if (skip) break;
    $("#line").textContent = lines[cue];
    document.body.classList.add("playing");
    await showClip(cue);
    document.body.classList.remove("playing");
  }
  if (skip) caption.textContent = lines[cues[cues.length - 1]];
  busy = false;
  render();
}

function go(id) {
  if (busy) return;
  current = id;
  message = draft = "";
  failures = 0;
  if (id === "welcome" || id === "pack") packed.clear();
  if (id === "welcome") {
    caption.textContent = "";
    video.removeAttribute("src");
    video.load();
  }
  lastCues = scenes[id].cues || [];
  save();
  window.scrollTo(0,0);
  if (lastCues.length) play(lastCues);
  else render();
}

function answer(value) {
  if (busy) return;
  const text = value.trim().toLowerCase().replace(/[.,!?«»]/g,"").replace(/\s+/g," ");
  const scene = scenes[current];
  if (scene.step === 4) {
    const next = personalReply(current, value);
    if (next) return go(next);
  } else if (current === "name" && names.test(text.replace(/^(это я |это |я |меня зовут )/, ""))) {
    return go(scene.next);
  } else if (current === "price") {
    draft = value;
    return chooseReply(priceReply(value));
  }
  draft = value;
  failures++;
  const errors = {
    name:["halt","Пиздеть — не мешки ворочать. А теперь давай реальное имя."],
    admit:["better","Жор, там одно слово осталось. Не стесняйся."],
  };
  const [cue, hint] = errors[current] || ["better", "Жор, я всё ещё жду извинений."];
  message = hint;
  play([cue]);
}

function choose(id) {
  if (busy || packed.has(id)) return;
  const [,,ok,hint] = gear.find(item => item[0] === id);
  if (!ok) {
    message = hint;
    return play([id === "tv" ? "laugh" : "excuses"]);
  }
  packed.add(id);
  message = "";
  if (packed.size === 3) return go("falseEnd");
  save();
  play([packed.size === 1 ? "one" : "two"]);
}

function chooseReply({next, cue, hint}) {
  if (busy) return;
  if (next) return go(next);
  message = hint;
  play([cue]);
}

function setStage() {
  $("#stage").textContent = current === "welcome" ? "Закрытый показ"
    : current === "gift" ? "Конец фильма" : "Акт 0" + scenes[current].step + " / 05";
}

function render() {
  const s = scenes[current];
  const home = current === "welcome";
  replay.hidden = !lastCues.length;
  setStage();
  const heading = home ? "h1" : "h2";
  let html = label(s.tag) + `<${heading}>${s.title}</${heading}><p>${s.copy}</p>`;
  if (s.action) {
    html += `<div class="actions">${primary(s.action[0],s.action[2])}</div>`;
  } else if (s.input) {
    const numeric = current === "price";
    html += `<form><input id="answer" aria-label="${s.input}" aria-describedby="hint" placeholder="${s.input}"
      maxlength="100" ${numeric ? 'inputmode="numeric"' : ""} autocomplete="off" required>
      <button class="primary" aria-label="Ответить" type="submit">${icon("arrow")}</button></form>`;
    if (failures >= 2 && s.suggestion) html += '<button class="textbtn" id="prompt">Воспользоваться подсказкой</button>';
  } else if (s.choices) {
    html += '<div class="choices">' + s.choices.map(({text}, i) =>
      `<button class="choice" data-choice="${i}"><span>0${i+1}</span>${text}${icon("arrow")}</button>`).join("") + "</div>";
  } else if (current === "pack") {
    html += '<div class="items">' + gear.map(([id,name]) =>
      `<button class="item" aria-pressed="${packed.has(id)}" data-gear="${id}">${icon(id)}${name}</button>`).join("") + "</div>";
  } else if (current === "gift") {
    html += `<button class="ticket" id="voucher" aria-haspopup="dialog" aria-label="Увеличить сертификат Cotswold Outdoor на £30">
        <img src="/filthy-animal/voucher.jpg" width="1224" height="1584" alt="">
        <span><b>£30</b> Cotswold Outdoor<small>Увеличить сертификат</small></span>
      </button>
      <p class="hint">Сам сертификат с кодом скину отдельно.</p>
      <dialog id="voucher-view" aria-label="Подарочный сертификат">
        <form method="dialog"><button autofocus>Закрыть ×</button></form>
        <img src="/filthy-animal/voucher.jpg" width="1224" height="1584"
          alt="Сертификат Cotswold Outdoor на 30 фунтов. Код и PIN пришлю отдельно.">
      </dialog>
      <div class="actions"><button id="again" class="textbtn">${icon("repeat")} Пройти заново</button></div>`;
  }
  replacePanel(`<div class="scene-in">${html}<div role="status" class="hint" id="hint"></div></div>`);
  if (s.choices && message) panel.querySelector("p").textContent = message;
  else $("#hint").textContent = message;
  if (s.action) $(".primary").onclick = () => go(s.action[1]);
  if (s.input) {
    $("#answer").value = draft;
    $("form").onsubmit = e => { e.preventDefault(); answer($("#answer").value); };
    if ($("#prompt")) $("#prompt").onclick = () => {
      $("#answer").value = s.suggestion;
      $("#answer").focus();
    };
  }
  if ($("#voucher")) {
    const dialog = $("#voucher-view");
    $("#voucher").onclick = () => dialog.showModal();
    dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
  }
  if ($("#again")) $("#again").onclick = () => go("welcome");
  panel.querySelectorAll("[data-choice]").forEach(button => {
    button.onclick = () => chooseReply(s.choices[button.dataset.choice]);
  });
  panel.querySelectorAll("[data-gear]").forEach(button => button.onclick = () => choose(button.dataset.gear));
}

replay.onclick = () => {
  draft = $("#answer")?.value || "";
  play(lastCues);
};
renderSound();
lastCues = scenes[current].cues || [];
if (current !== "welcome" && lastCues.length) {
  setStage();
  // A page reload is not a browser gesture. Offer an explicit resume button for sound.
  replacePanel(label("Дело № 31/12") + "<h2>С возвращением, Жора</h2>" +
    '<div class="actions">' + primary("Продолжить допрос","play") + '<button class="textbtn" id="start">Начать заново</button></div>');
  $(".primary").onclick = () => play(lastCues);
  $("#start").onclick = () => go("welcome");
} else render();
