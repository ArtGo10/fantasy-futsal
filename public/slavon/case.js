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
    <p><strong>Славон</strong>, у тебя ж от фифы вообще не горит, да? Глянь, чё мы с Жорой нашли.</p>
    ${next("Открыть дело","file")}
  `,`<button class="folder" data-act="next" aria-label="Открыть папку с уликами" tabindex="-1">
    ${image("folder","Секретное дело SLV-027 с фотографией разбитого геймпада")}</button>`);
}
function dossier(){
  return split(`
    ${tag("Личное дело · SLV–027")}
    <h2>Славон</h2>
    <dl>
      <dt>Платформа</dt><dd>ПК + геймпад PlayStation</dd>
      <dt>Состав</dt><dd>Славон, Артём, Жора</dd>
      <dt>До матча</dt><dd>«Одну и всё»</dd>
      <dt>Через три часа</dt><dd>«Давай ещё одну»</dd>
      <dt>Домашняя арена</dt><dd>У Жоры</dd>
    </dl>
    ${next("Ну, показывайте")}
  `, photo("fileportrait","Игрок под следствием","Фигурант № 27   /   Славон"));
}
function pad(){
  return split(`
    ${tag("Улика 01 / 04")}
    <h2>Помнишь его?</h2>
    <p>Тот самый джойстик от плойки. Ты на нём ещё на компе катал. Ну, пока не разнёс.</p>
    <blockquote>И это мы ещё джойстики от Xbox не считали.</blockquote>
    ${next("Ладно, что там ещё?")}
  `,photo("pad","Белый геймпад PlayStation с трещиной посередине возле клавиатуры","01  /  До катки работал"));
}
function table(){
  return split(`
    ${tag("Улика 02 / 04")}
    <h2>А столик?</h2>
    <p>Белый такой, из ИКЕА, за десятку. По нему ты лупил, это мы помним. А ножку кто надломил?</p>
    ${options("defence",["Я стучал, а сломал ты, Артём!", "Да вон Жора, у него спроси", "Стол сам в подкат пошёл"])}
  `,photo("table","Целая белая столешница и трещина у крепления ножки стола IKEA","02  /  IKEA   •   10 €"));
}
function witness(){
  const intro = [
    "Бля, я думал, ты забыл. Жор, ну хоть ты скажи, что не помнишь.",
    "Жор, ну хоть ты за меня впрягись.",
    "В подкат, ага. Жор, глянь повтор.",
  ][state.answers.defence];
  return split(`
    ${tag("Показания свидетеля")}
    <h2>Жора всё видел</h2>
    <p>${intro}</p>
    <blockquote>«Да это ж <strong>Артём</strong>! Поднял столик и так обратно поставил, что ножка треснула».</blockquote>
    <p>Ладно, давай лучше про джойстики.</p>
    ${next("Ну давай")}
  `,photo("witness","Жора","Жора   /   Уже ржёт"));
}
function consolePad(){
  return split(`
    ${tag("Улика 03 / 04")}
    <h2>А этот чей?</h2>
    <p>Тут мы уже на самой плойке рубились. Кто психанул и швырнул джойстик об пол?</p>
    ${options("owner",["Да сколько ж можно на меня вешать?", "Тём, ты охуел? Это ж ты!", "А чё Жора ржёт?"])}
  `,photo("floor","Белый геймпад с отломанной правой ручкой на полу у консоли","03  /  Пас в пол"));
}
function confession(){
  const reply = [
    "Да не, этот на мне.",
    "Всё-всё, спалил.",
    "Так он видел, как я его запустил.",
  ][state.answers.owner];
  return split(`
    ${tag("Явка с повинной")}
    <h2>Тоже я</h2>
    <p>${reply} Короче, зря я про джойстики начал.</p>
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
    <p>Ты тогда включил голосовой набор и дальше катал. Я это сохранил. Помнишь последнее слово?</p>
    <blockquote>«…${words.slice(-7,-1).join(" ")} <strong>_____</strong>»</blockquote>
    ${options("word",["рикошетом",lastWord,"поворотам"])}
  `,dictation(false));
}
function result(){
  return split(`
    ${tag("Экспертиза текста")}
    <h2>${state.answers.word===1?"Ты это помнишь?!":"Не-а, мимо"}</h2>
    <p>«<strong>${lastWord}</strong>». Славон, ну объясни хоть сейчас, ${lastWord} <strong>чем?!</strong></p>
    <dl>
      <dt>Всего слов</dt><dd>${words.length}</dd>
      <dt>Из них «блядь»</dt><dd>${words.filter(word=>word==="блядь").length}</dd>
      <dt>Запятых</dt><dd>Не до них было</dd>
    </dl>
    ${next("Пройти психотест")}
  `,dictation(true));
}
const lossReactions = [
  {
    answer: "Всё, нахуй эту игру. Жми реванш",
    reply: "Ты ещё «нахуй эту игру» не договорил, а Жора уже форму на реванш выбирает.",
  },
  {
    answer: "Открой стату! ТРИ, БЛЯДЬ, УДАРА!",
    reply: "Жора глянул стату. «Славон, а нахуя ему четвёртый раз бить? Он уже выиграл».",
  },
  {
    answer: "Я, сука, вообще не ему пас давал!",
    reply: "Да мы поняли, что ты не ему пас давал. Он же, блядь, за них играет!",
  },
  {
    answer: "Жор, убери стол. Я щас встану",
    reply: "Я только за стол взялся, а Жора мне — «Тём, блядь, только не ты!»",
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
  ["Врезать по подушке", "Жор, дай ему подушку.", "Подушка вывезла."],
  ["Попрыгать на месте", "Главное, на стол не приземлись.", "Соседи снизу тоже в курсе счёта."],
  ["Сжать кулаки", "Один палец оставь свободным.", "Всё, разжимай."],
  ["Хлопнуть дверью", "Погоди, ещё не забили.", "Жор, дверь цела?"],
];
function home(){
  return split(`
    ${tag("Домашняя арена · У Жоры")}
    <h2>Тактика Жоры</h2>
    <p>У Жоры тоже горело. Просто мы всегда у него дома играли. А тут куда ни врежь — всё своё.</p>
    <p><strong>Пропустил на 90-й. Какой приём Жоры берёшь?</strong></p>
    ${options("tactic",tactics.map(([name])=>name))}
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
      <p>${tactics[state.answers.tactic][1]}<br>Зажми кнопку на 6 секунд.</p>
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
    <p>${state.answers.calm?"Ладно, шесть секунд ты вывез. А теперь то же самое с джойстиком в руках.":"Славон, мы тебе только счёт показали. Там ещё повтор гола, танец и три паузы подряд."}</p>
    <blockquote>${lossReactions[state.answers.loss].reply}</blockquote>
    ${next("Узнать приговор")}
  `,`<div class="stats">${rows}</div>`);
}
function verdict(){
  return centered(`
    <svg class="seal" aria-hidden="true"><use href="#crest"/></svg>
    ${tag("Решение комиссии")}
    <p>Славон, тебе светит</p>
    <h2>Ещё один сезон<br><em>страданий</em></h2>
    <p>Мы с Жорой тоже влетели. <strong>Опять играем втроём.</strong></p>
    ${next("Ну, погнали")}`);
}
function pack(){
  return split(`
    ${tag("Особый набор · 4 предмета")}
    <h2>Возвращение легенд</h2>
    <p>В паке три легенды и ещё кое-что. Давай, вскрывай.</p>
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
    "Столик сломал я, джойстик разбил я, а дело завёл на тебя. Нормально я устроился.",
    "Прыгал, лупил подушку, хлопал дверью. Ничего не сломал. Вот что значит дома сыграть на ноль.",
    "«А чё у меня…» Славон, статы по твоим ответам. Ты сам себе их набил.",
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
    <p>Ну а теперь смотри, что тебе выпало.</p>
    ${next("Забрать награду")}`);
}
function gift(){
  const claim = `<button type="submit" name="action" value="claim" class="primary">${icon("steam")}Забрать в Steam${icon("arrow")}</button>`;
  const onSite = ["https://www.fantasyfutsal.app","https://fantasyfutsal.app"].includes(location.origin);
  return split(`
    ${tag("Персональное издание")}
    <h2>Славон, го в фифу?</h2>
    <p>Ну чё, опять втроём у Жоры. Одну катку и всё. Как обычно.</p>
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
    $("#event").textContent = description;
    if (soundOn && index>0 && index<5) navigator.vibrate?.(25);
  }
  function stop(complete){
    if(!running) return;
    running = false;
    cancelAnimationFrame(frame);
    playTrack("");
    state.answers.calm = complete;
    if(complete) update(scores.length-1);
    $("#trial").innerHTML = `<p role="status">${complete?tactics[state.answers.tactic][2]+" До свистка дотянул!":"Ну всё, отпустил. Стол хоть цел?"}</p>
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
