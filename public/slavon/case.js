import { players, scores, getStats } from "./story.js";

const $ = selector => document.querySelector(selector);
const scene = $("#scene");
$("#enlarged").onclick = event => {
  if (!event.target.closest("button")) $("#enlarged").close();
};
const sound = $("#sound");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const icon = name => `<svg aria-hidden="true" class="icon"><use href="#${name}"/></svg>`;
const image = (name,alt,cls="") => {
  const personal = name.endsWith("card") || ["poster","fileportrait","witness","pillow"].includes(name);
  return `<img src="${personal?"personal":"assets"}/${name}.webp" alt="${alt}" class="${cls}" draggable="false">`;
};
const tag = title => `<div class="tag">${title}</div>`;
const next = (title, badge="") => `<button class="primary" data-act="next">${badge && icon(badge)}${title}${icon("arrow")}</button>`;
const options = (key, choices) => `<div class="options">${choices.map((text,i) =>
  `<button data-answer="${key}" data-value="${i}"><span>${"АБВГ"[i]}</span>${text}</button>`).join("")}</div>`;
const split = (copy,art) => `<section class="split"><div class="copy">${copy}</div><div class="art">${art}</div></section>`;
const centered = html => `<section class="center">${html}</section>`;
const photo = (name,alt,label) => `<figure class="print">${image(name,alt)}<figcaption>${label}</figcaption></figure>`;
// The public repository has no personal data. Render the cover immediately.
let words = [], lastWord = "", record = "";
const transcriptReady = fetch("personal/transcript.json", {cache:"no-store"})
  .then(res => res.json())
  .then(text => {
    if (typeof text !== "string" || !text.trim()) return;
    const safe = document.createElement("span");
    safe.textContent = text.trim();
    words = safe.innerHTML.split(" ");
    lastWord = words.at(-1);
    record = words.slice(0,-1).join(" ");
  })
  .catch(() => {});
const stateKey = "slv-case-v3";
let state = {step:0, answers:{}};
let cleanup = () => {};
let soundOn = false;
let track = "";
const player = new Audio();
player.preload = "none";

function audioButton(){
  const label = soundOn ? "Выключить звук" : "Включить звук";
  sound.innerHTML = icon(soundOn ? "soundOn" : "soundOff");
  sound.title = label;
  sound.setAttribute("aria-label",label);
  sound.setAttribute("aria-pressed",String(soundOn));
}
function playTrack(name) {
  if (track !== name) {
    player.pause();
    track = name;
    if (name) {
      player.src = `assets/${track}.mp3`;
      player.loop = name === "archive";
      player.volume = name === "archive" ? 0.35 : 0.7;
    }
  }
  if (!soundOn || !name || document.hidden) player.pause();
  else player.play().catch(error => {
    if (error.name === "NotAllowedError") { soundOn = false; audioButton(); }
  });
}
sound.onclick = () => {
  soundOn = !soundOn;
  audioButton();
  playTrack(track);
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) player.pause();
  else if (track === "archive") playTrack(track);
});

function cover(){
  return split(`
    ${tag("Расследование возобновлено")}
    <h1>Дело <em>№27</em></h1>
    <p><strong>Славон</strong>, помнишь, как ты Жору уговаривал?</p>
    <p>— Жор, может, паки покрутим?<br>— Да ну нахуй. Фифа — это зло.<br>— Да мы ж только паки…</p>
    ${next("Открыть дело","file")}
  `,`<button class="folder" data-act="next" aria-label="Открыть папку с уликами" tabindex="-1">
    ${image("folder","Секретное дело SLV-027 с фотографией разбитого геймпада")}</button>`);
}
function dossier(){
  return split(`
    ${tag("Личное дело · SLV–027")}
    <h2>Славон</h2>
    <dl>
      <dt>Чей комп</dt><dd>Славона</dd>
      <dt>Состав</dt><dd>Славон, Артём, Жора</dd>
      <dt>После паков</dt><dd>«Ну чё, по матчу?»</dd>
      <dt>На 4-й минуте</dt><dd>«ДА БЕГИ ТЫ, СУКА!»</dd>
      <dt>Через три часа</dt><dd>«Пока не выиграю, не выключу!»</dd>
      <dt>Домашняя арена</dt><dd>У Жоры</dd>
    </dl>
    ${next("И чё я уже сделал?")}
  `, photo("fileportrait","Игрок под следствием","Фигурант № 27   /   Славон"));
}
function pad(){
  return split(`
    ${tag("Улика 01 / 04")}
    <h2>«Я жму, блядь!»</h2>
    <p>Помнишь, как ты вышел за дверь и прямо на улице разъебал свой джойстик от плойки?</p>
    <blockquote>А на следующий день мы уже за новым шли.</blockquote>
    ${next("Да один раз было!")}
  `,photo("pad","Белый геймпад PlayStation с трещиной посередине возле клавиатуры","01  /  Джойстики от Xbox пока не считаем"));
}
function table(){
  return split(`
    ${tag("Улика 02 / 04")}
    <h2>А столик?</h2>
    <p>Ты кулаком лупил по большому столу, где комп стоял. А помнишь, кто у этого мелкого из ИКЕА ножку надломил?</p>
    ${options("defence",["Тём, ты, блядь, столы не путай. Этот ты сломал!", "Жор, напомни ему, кто столик поднимал", "Стол сам в подкат пошёл"])}
  `,photo("table","Целая белая столешница и трещина у крепления ножки стола IKEA","02  /  IKEA   •   10 €"));
}
function witness(){
  const testimony = [
    "Ты, Тём! Ты чё, думал, если сам спросишь, на тебя, блядь, никто не покажет?",
    "Охуенно, Тём. Ты у меня дома столик сломал, а я тебе ещё и напоминать должен, как это было?",
    "Глянул VAR. Мяча там и близко не было. Артём сыграл чисто в ножку, блядь. Красная!",
  ][state.answers.defence];
  return split(`
    ${tag("Показания свидетеля")}
    <h2>Жор, кто сломал?</h2>
    <blockquote>«${testimony}»</blockquote>
    <p>Ладно, я. Поднял столик, ну и… немножечко агрессивно поставил обратно. Ножка и треснула.</p>
    ${next("Вернёмся к джойстикам")}
  `,photo("witness","Жора","Жора   /   Уже ржёт"));
}
function consolePad(){
  return split(`
    ${tag("Улика 03 / 04")}
    <h2>Ещё один?!</h2>
    <p>Тут мы уже на самой плойке рубились. Кто со всей дури уебал джойстик об пол?</p>
    ${options("owner",["Всё, что с кнопками, сразу я?!", "Тём, ты охуел? Это ж ты!", "А чё Жора уже ржёт?"])}
  `,photo("floor","Белый геймпад с отломанной правой ручкой на полу у консоли","03  /  Пас в пол"));
}
function confession(){
  const reply = [
    "Славон, прикинь, ты уже второй раз подряд вообще ни при чём.",
    "Ага. Вот нахуя я опять про джойстики начал?",
    "Так он видел, как я его об пол швырнул, а потом сижу, блядь, кнопки проверяю.",
  ][state.answers.owner];
  return split(`
    ${tag("Явка с повинной")}
    <h2>Бля. Тоже я.</h2>
    <p>${reply}</p>
    <blockquote>По этим двум у нас 1:1. По мебели я веду.</blockquote>
    ${next("А вот это точно ты")}
  `,photo(players[0].photo,"Артём","Артём   /   Сам себя сдал"));
}
function dictation(reveal){
  const bars = Array.from({length:38},(_,i)=>`<i style="--i:${i};height:${12+Math.abs(Math.sin(i*3.75)*Math.sin(i*1.7))*87}%"></i>`).join("");
  return `<div class="transcript">
    <div class="wave">${icon("mic")}<div>${bars}</div>${reveal ? '<small>ТЕКСТ</small>' : '<button data-act="skip" class="skip">Показать сразу</button>'}</div>
    <div class="quote" tabindex="0">${record}${reveal?` <mark>${lastWord}</mark>`:" …"}</div>
  </div>`;
}
function textQuiz(){
  return split(`
    ${tag("Улика 04 / 04")}<h2>Голосовой набор</h2>
    <p>Ты как-то включил голосовой набор и дальше катал. А я, сука, сохранил. Давай последнее слово. Жор, не подсказывай!</p>
    <blockquote>«…${words.slice(-7,-1).join(" ")} <strong>_____</strong>»</blockquote>
    ${options("word",["рикошетом",lastWord,"головой"])}
  `,dictation(false));
}
function result(){
  const reply = [
    "«Рикошетом» — это было бы слишком понятно.",
    "Жор, он, блядь, помнит!",
    "Было б «головой», мы бы с Жорой до сих пор не гадали.",
  ][state.answers.word] ?? "Вот что там было в конце.";
  return split(`
    ${tag("Экспертиза текста")}
    <h2>«${lastWord}»</h2>
    <p>${reply} Славон, мы все тут. Объясни хоть сейчас, ${lastWord} <strong>ЧЕМ?!</strong></p>
    <dl>
      <dt>Всего слов</dt><dd>${words.length}</dd>
      <dt>Из них «блядь»</dt><dd>${words.filter(word=>word==="блядь").length}</dd>
      <dt>Запятых</dt><dd>Не до них было</dd>
    </dl>
    ${next("Да откуда я знаю?!")}
  `,dictation(true));
}
const lossReactions = [
  {
    answer: "Нахуй эту игру. Ладно, ещё одну",
    reply: "На «нахуй эту игру» Жора аж выдохнул. А потом ты, блядь, договорил.",
  },
  {
    answer: "Открой стату! ТРИ, БЛЯДЬ, УДАРА!",
    reply: "Жора глянул стату. «Славон, а нахуя ему четвёртый раз бить? Он уже выиграл».",
  },
  {
    answer: "Да кто у него в воротах, блядь?!",
    reply: "Жора глянул. «Серебряный какой-то. Рейтинг 67». Лучше б мы, блядь, не смотрели.",
  },
  {
    answer: "Жор, Тёма встал. Прячь столик!",
    reply: "Я вообще-то за водой шёл. Возвращаюсь, а Жора, блядь, уже столик уносит.",
  },
];
function loss(){
  return split(`
    ${tag("Психотест 01 / 03")}
    <h2>Как я это слил?!</h2>
    <p>Вёл 2:0. У тебя 18 в створ. У него три, и все три залетели. Что первым делом слышит Жора?</p>
    ${options("loss",lossReactions.map(({answer})=>answer))}
  `,`<div class="scorecard"><span>Статистика матча</span><b>2 <em>:</em> 3</b><div class="row"><strong>Славон</strong><strong>Соперник</strong></div>
    <div class="row"><b>26</b>Удары<b>3</b></div><div class="row"><b>18</b>В створ<b>3</b></div>
    <div class="row"><b>71%</b>Владение<b>29%</b></div></div>`);
}
function foul(){
  return split(`
    ${tag("Психотест 02 / 03")}<h2>Спорный момент</h2>
    <p>Тебя за футболку через полполя тащат. Судья молчит. А ты?</p>
    ${options("foul",["Ну да, чисто в мяч", "Судья, а свисток тебе нахуя?", "Да отдай ты ему уже эту ёбаную футболку!"])}
  `,`<figure class="broadcast">${image("foul","Защитник тянет бегущего игрока за футболку")}<span>● VAR &nbsp; 87:24</span></figure>`);
}
const tactics = [
  {
    name: "Ебануть по подушке",
    start: "Жор, дай ему подушку. Нет, ту, потолще.",
    win: "Подушка вывезла. Джойстик жив.",
    loss: "Славон, по подушке! Телефон-то за что?!",
  },
  {
    name: "Попрыгать на месте",
    start: "Жор, ты соседей снизу предупредил?",
    win: "Снизу постучали. Говорят, тоже пенальти не было.",
    loss: "А палец-то нахуя вместе с тобой подпрыгнул?!",
  },
  {
    name: "Сжать кулаки и шипеть «С-с-сука…»",
    start: "Один палец всё-таки оставь свободным.",
    win: "Всё, разжимай. Славон. СЛАВОН!",
    loss: "Кулаки сжал. Кнопку, сука, отпустил.",
  },
  {
    name: "Выйти и хлопнуть дверью",
    start: "Погоди, ты хоть досмотри, из-за чего уйдёшь.",
    win: "Дверь хлопнула. Из коридора — «ГО ЕЩЁ ОДНУ!»",
    loss: "Да куда ты, блядь?! Матч ещё идёт!",
  },
];
function home(){
  return split(`
    ${tag("Домашняя арена · У Жоры")}
    <h2>Тактика Жоры</h2>
    <p>У Жоры тоже горело. Просто играли всегда у него. Уже замахнулся и тут вспомнил — «Бля, это ж моё».</p>
    <p><strong>Пропустил на 90-й. Что делаем по Жориной схеме?</strong></p>
    ${options("tactic",tactics.map(({name})=>name))}
  `, photo("pillow","Жора сжимает диванную подушку","За все матчи  /  Сломано вещей — 0"));
}
function match(){
  return centered(`
    ${tag("Психотест 03 / 03")}
    <h2>Самоконтроль</h2>
    <div class="board"><div id="minute">${scores[0][0]}</div>
      <div class="teams"><span>Славон</span><b>2 : <em id="goals">0</em></b><span>Соперник</span></div>
      <p id="event" role="status">${scores[0][2]}</p>
    </div>
    <div id="trial">
      <p>${tactics[state.answers.tactic].start}<br>Зажми кнопку на 6 секунд.</p>
      <button class="primary" id="hold"><span>Да я спокоен, блядь!</span></button>
      <button class="minor" data-act="auto">Пройти без удержания</button>
    </div>`);
}
function assessment(){
  const rows = getStats(state.answers).map(([label,value]) => `
    <div class="stat" style="--value:${value}%;--color:${value>80?'#bbfa76':value>50?'#ffcd65':'#ff765b'}">
      <span>${label}</span><i></i><b>${String(value).padStart(2,"0")}</b>
    </div>`).join("");
  return split(`
    ${tag("Итоги психотеста")}
    <h2>Снова психанёшь?<br><em>100%</em></h2>
    <p>${state.answers.calm?"Шесть секунд продержался. А теперь представь, что он ещё и повтор, сука, не скипает.":"Да мы ещё даже не показали, как этот хрен у углового флажка танцует, а ты уже психанул."}</p>
    <blockquote>${lossReactions[state.answers.loss].reply}</blockquote>
    ${next("Узнать приговор")}
  `,`<div class="stats">${rows}</div>`);
}
function verdict(){
  return centered(`
    <svg class="seal" aria-hidden="true"><use href="#crest"/></svg>
    ${tag("Решение комиссии")}
    <p>Жора полвечера отбивался. Славон, ты ж его вроде на один матч уговорил? А в итоге…</p>
    <h2>Ещё один сезон<br><em>страданий</em></h2>
    <p><strong>Всем троим.</strong><br>Жора — «Вы ж, блядь, только паки хотели!»</p>
    ${next("Ладно, погнали")}`);
}
function pack(){
  return split(`
    ${tag("Особый набор · 4 предмета")}
    <h2>Возвращение легенд</h2>
    <p>Ну так вот же он, Жор! Славон, открывай, пока он опять не передумал.</p>
    ${next("Открыть пак")}
  `,`<button class="foil" data-act="next" tabindex="-1" aria-label="Распечатать набор"><small>★ ★ ★</small><svg><use href="#crest"/></svg><b>LEGENDS</b><small>SLV • 027</small></button>`);
}
function card(index){
  const {name,rating,role,skill,photo,back} = players[index];
  const stats = index===2 ? getStats(state.answers).slice(0,6).map(([,val])=>val) :
    index===0 ? [82,99,91,76,69,15] : [87,0,99,95,91,99];
  const quality = ["Агрессия","Удар","Память","Тактика","Судейство","Контроль"];
  if (index === 1) quality[1] = "Урон дому";
  const notes = [
    "«Славон, да не психуй ты, это ж просто игра». Сказал я, блядь, с половиной джойстика в руке.",
    "«Я ж вам сразу сказал, что фифа — зло. Тём, блядь, поставь стол на место. АККУРАТНО!»",
    "Дали тебе 99. И я уже слышу — «Да он медленный, блядь! ОЧЕНЬ МЕДЛЕННЫЙ!»",
  ];
  return split(`
    ${tag(`Карточка 0${index+1} / 03`)}<h2>${name}</h2>
    <p>${notes[index]}</p>
    <div class="skill">Особый навык<strong>${skill}</strong></div>${index===1?'<span class="damage">Урон квартире — 0</span>':""}
    ${next(index===2?"Секретная награда":"Следующая карточка")}
  `,`<button data-act="flip" class="collectible p${index}" aria-label="Перевернуть карточку — ${name}" aria-pressed="false">
    <div class="inner-card">
      ${image(photo,name,"front")}
      <div class="rating">${rating}<svg><use href="#ball"/></svg></div>
      <div class="info"><small>✦ &nbsp; ${role} &nbsp; ✦</small><b>${name}</b>
        <div class="grid">${stats.map((val,i)=>`<span><b>${String(val).padStart(2,"0")}</b>${quality[i]}</span>`).join("")}</div>
      </div>
    </div>
    ${image(back,"Именная футболка","reverse")}
    <span class="flip-icon">${icon("flip")}</span>
  </button>`);
}
function secret(){
  return centered(`
    ${tag("Предмет 04 / 04")}
    <button data-act="next" class="mystery" aria-label="Открыть секретную награду">?</button>
    <h2>Секретная награда</h2>
    <p>Так, Жор, молчи. Он щас сам увидит.</p>
    ${next("Забрать награду")}`);
}
function gift(){
  const claim = `<button type="submit" name="action" value="claim" class="primary">${icon("steam")}Забрать в Steam${icon("arrow")}</button>`;
  const onSite = ["https://www.fantasyfutsal.app","https://fantasyfutsal.app"].includes(location.origin);
  return split(`
    ${tag("Персональное издание")}
    <h2>Славон, го в фифу?</h2>
    <p>Ну чё, опять втроём у Жоры. Одну и всё. Если проебём, эта не считается.</p>
    <p><strong>Давай повторим?</strong><br>Жора уже в курсе. Столик отодвинул.</p>
    ${onSite
      ? `<form method="post" action="https://artful-ant-463.eu-west-1.convex.site/slavon/gift">${claim}</form>`
      : `<button class="primary" data-act="preview">${icon("steam")}Забрать в Steam${icon("arrow")}</button>`}
    <button class="minor" data-act="restart">${icon("reload")} Пройти ещё раз</button>
  `,`<button class="poster" aria-label="Увеличить постер" data-act="enlarge">${image("poster","FC 27, Slavon Edition. Жора, Славон и Артём на стадионе")}<span class="expand-icon">${icon("expand")}</span></button>`);
}

const pages = [
  ["cover",cover],["dossier",dossier],["pad",pad],["table",table],["witness",witness],
  ["floor",consolePad],["confession",confession],
  ["text",textQuiz],["result",result],["loss",loss],["foul",foul],["home",home],["match",match],
  ["assessment",assessment],["verdict",verdict],["pack",pack],["artem",()=>card(0)],
  ["zhora",()=>card(1)],["slavon",()=>card(2)],["secret",secret],["gift",gift],
];

function typeRecord(){
  const box = $(".quote"), skip = $(".skip");
  const tokens = record.split(" ");
  let index = 0;
  const timer = setInterval(()=>{
    box.textContent = tokens.slice(0,++index).join(" ") + " ▍";
    box.scrollTop = box.scrollHeight;
    if(index === tokens.length) finish();
  },92);
  function finish(){
    clearInterval(timer);
    box.textContent = record + " …";
    box.scrollTop = box.scrollHeight;
    skip.textContent = "С начала ↑";
    skip.onclick = () => {box.scrollTop = 0;box.focus({preventScroll:true});};
    $(".wave").classList.add("done");
  }
  skip.onclick = finish;
  if (reduced.matches) finish();
  else box.textContent = "▍";
  cleanup = ()=>clearInterval(timer);
}

function wireMatch(){
  const control = $("#hold");
  let running = false;
  let started, frame, tick = 0;
  function update(index){
    tick = index;
    const [minute,goals,description]=scores[index];
    $("#minute").textContent = minute;
    $("#goals").textContent = goals;
    $("#event").textContent = Array.isArray(description) ? description[state.answers.foul] : description;
    if (soundOn && index>0 && index<5) navigator.vibrate?.(25);
  }
  function stop(complete){
    if(!running) return;
    running = false;
    cancelAnimationFrame(frame);
    playTrack("");
    state.answers.calm = complete;
    if(complete) update(scores.length-1);
    const tactic = tactics[state.answers.tactic];
    $("#trial").innerHTML = `<p role="status">${complete?tactic.win:tactic.loss}</p>
      ${next("Посмотреть результаты")}
      <button class="minor" data-act="retry">Попробовать ещё раз</button>`;
    $("#trial .primary").focus({preventScroll:true});
  }
  function evolve(now){
    const elapsed = Math.max(now-started,0);
    control.style.setProperty("--progress",Math.min(100,elapsed/60)+"%");
    const position = Math.min(5,Math.floor(elapsed/1100));
    if (position!==tick) update(position);
    if (elapsed >= 6000) stop(true);
    else frame = requestAnimationFrame(evolve);
  }
  function start(){
    if (running) return;
    running = true;
    started = performance.now();
    playTrack("stands");
    $(".minor").disabled = true;
    frame = requestAnimationFrame(evolve);
  }
  function release(){stop(performance.now()-started >= 6000)}
  control.onpointerdown = event=>{
    if (!event.isPrimary || event.button || running) return;
    control.setPointerCapture(event.pointerId);
    start();
  };
  control.onlostpointercapture = control.onpointercancel = control.onpointerup = release;
  control.oncontextmenu = event=>event.preventDefault();
  control.onkeydown = control.onkeyup = event=>{
    if (event.key!==" " && event.key!=="Enter") return;
    event.preventDefault();
    if (event.type==="keydown") start();
    else release();
  };
  control.onblur = release;
  $(".minor").onclick = () => {
    control.disabled = true;
    control.querySelector("span").textContent = "Идёт матч…";
    start();
  };
  cleanup = () => {running = false; cancelAnimationFrame(frame);};
}
function celebrate(){
  if (reduced.matches) return;
  const particles = document.createElement("div");
  particles.className="confetti";
  for(let i=0;i<65;i++){
    const part=document.createElement("i");
    part.style.cssText=`left:${Math.random()*100}%;--time:${2.2+Math.random()*2.4}s;--delay:${Math.random()*1.8}s;--dx:${Math.random()*250-125}px`;
    particles.append(part);
  }
  scene.append(particles);
}
function render(step){
  cleanup();
  cleanup = () => {};
  state.step=step;
  const [page,screen]=pages[step];
  const themes = {
    loss:"sport",foul:"sport",home:"sport",match:"sport",assessment:"sport",
    pack:"gold",artem:"gold",zhora:"gold",slavon:"gold",secret:"gold",gift:"gold"
  };
  const theme=themes[page] || "archive";
  document.body.className=theme;
  document.body.dataset.page=page;
  if ((page==="text" || page==="result") && !words.length){
    scene.innerHTML=centered(`${tag("Улика 04 / 04")}<h2>Протокол недоступен</h2><p>Не удалось открыть файл. Можно перейти к следующему испытанию.</p><button class="primary" data-act="continue">Пройти психотест</button>`);
    transcriptReady.then(()=>{if(words.length && state.step===step) render(step);});
  } else scene.innerHTML=screen();
  $("#back").hidden = !step;
  $("#serial").hidden = !!step;
  const chapter=step<2?"Личное дело":theme==="sport"?"Психотест":page==="verdict"?"Приговор":page==="gift"?"Дело закрыто":theme==="gold"?"Набор легенд":"Материалы дела";
  $("#chapter").textContent = !step ? "Для служебного пользования" : chapter+"   "+String(step).padStart(2,"0")+" / "+(pages.length-1);
  if (page === "gift" && track === "winner") player.currentTime = 6.7;
  playTrack(theme==="gold" ? "winner" : page==="match" || page==="verdict" ? "" : "archive");
  if(page==="text" && words.length) typeRecord();
  if(page==="result" && words.length) $(".quote").scrollTop=$(".quote").scrollHeight;
  if(page==="match") wireMatch();
  if(page==="gift" || page==="slavon") celebrate();
  try { sessionStorage.setItem(stateKey, JSON.stringify(state)); } catch {}
  window.scrollTo(0,0);
  scene.focus({preventScroll:true});
}
$("#back").onclick=()=>render(Math.max(0,state.step-1));
scene.onclick=event=>{
  const button=event.target.closest("button");
  if (!button || !scene.contains(button)) return;
  const {act,answer,value}=button.dataset;
  if(answer) state.answers[answer]=Number(value);
  if(answer || act==="next") render(state.step+1);
  if(act==="retry") render(state.step);
  if(act==="restart") {state.answers={};render(0);}
  if(act==="flip") {
    const flipped = button.classList.toggle("flipped");
    button.setAttribute("aria-pressed",String(flipped));
  }
  if(act==="enlarge"){
    $("#enlarged img").src = $(".art .poster img").src;
    $("#enlarged").showModal();
  }
  if(act==="continue") {state.answers.word=-1;render(pages.findIndex(([name])=>name==="loss"));}
  if(act==="preview") $("#preview").showModal();
};
try {
  const saved=JSON.parse(sessionStorage.getItem(stateKey));
  if (saved?.answers && Number.isInteger(saved.step) && pages[saved.step]) state=saved;
} catch {}
audioButton();
render(state.step);
