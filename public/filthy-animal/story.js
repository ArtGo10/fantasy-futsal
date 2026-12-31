// Captions also serve as the fallback when playback is unavailable.
const lines = {
  knock: "Кто там?",
  halt: "А ну, стой!",
  recognized: "Я знал, что это ты.",
  scent: "Я тебя по запаху узнал.",
  alibi: "Ты ведь и вчера здесь был, да?",
  excuses: "Да брось ты!",
  price: "Сколько я тебе должен?",
  ten: "Я даю тебе время до десяти.",
  love: "На колени! И скажи, что любишь меня.",
  better: "Можешь и получше постараться!",
  believe: "Я тебе верю.",
  tommy: "А вот мой автомат — нет.",
  three: "Я считаю до трёх.",
  one: "Раз!",
  two: "Два!",
  laugh: "Ха-ха-ха!",
  convinced: "Может, я и спятил, но я тебе верю.",
  change: "Сдачу оставь себе, грязное животное.",
  christmas: "С Рождеством, грязное животное!",
  "new-year": "И с Новым годом!",
};

const gear = [
  ["phone", "Телефон", true],
  ["pizza", "Пицца", false, "Холодная пицца хороша на завтрак. А если ты заблудишься?"],
  ["iron", "Утюг", false, "Ты чё, на вершине футболку гладить собрался?"],
  ["tv", "Телевизор", false, "Тогда и диван бери. Стоя, что ли, смотреть будешь?"],
  ["bottle", "Вода", true],
  ["light", "Фонарь", true],
];

// He can apologize and own up to the request in either order.
function personalReply(scene, value) {
  const words = value.toLowerCase().replace(/[’']/g, "").match(/\p{L}+/gu) || [];
  const text = words.join(" ");
  if (/(^| )(джон+и|johnny|dont|not)( |$)/.test(text)
    || /(^| )не (извиняюсь|прости|извини|виноват|прошу прощения)( |$)/.test(text)) return null;

  const sorry = /(^| )(прости|извини|извиняюсь|сорри|сори|сорян|виноват|каюсь|прошу (у тебя )?прощения|приношу извинения|sorry|forgive me)( |$)/.test(text);
  const admission = /(^| )(прихуел|охуел|ахуел|офигел|прифигел|обнаглел|оборзел|зажрался|перегнул|переборщил|загнул|наглость|многого (захотел|попросил)|слишком много попросил)( |$)/.exec(text);
  if (admission && /(^| )(не|ты|он)( (вообще|немного|немножко|чутка))?$/.test(text.slice(0, admission.index))) return null;

  const expensiveRequest = /(рюкзак|подарок)/.test(text)
    && (/дорогой|за такие (деньги|бабки)/.test(text) || /такой/.test(text) && /(попросил|запросил|захотел)/.test(text));
  const ownedUp = Boolean(admission) || expensiveRequest;

  if (scene === "admit") return ownedUp ? "guess" : null;
  if (scene === "apologize") return sorry ? "guess" : null;
  if (sorry && ownedUp) return "guess";
  if (sorry) return "admit";
  if (ownedUp) return "apologize";
  return null;
}

function priceReply(value) {
  const { amount, next, hint } = scenes.price;
  const text = value.trim().toLowerCase().replace(/[!?]+$/, "")
    .replace(/^£\s*/, "").replace(/\s*(£|фунт(?:а|ов)?)$/, "");
  if (text === "тридцать") return { next };
  if (!/^[+-]?\d+(?:[.,]\d+)?$/.test(text)) {
    return { cue: "excuses", hint: "Давай цифрами, Жор. " + hint };
  }
  const guess = Number(text.replace(",", "."));
  if (guess === amount) return { next };
  return { cue: guess > amount ? "laugh" : "excuses", hint };
}

// Each scene plays its cues before presenting the controls.
const scenes = {
  welcome: {
    tag: "Дело № 31/12", title: "Новогодний <span>допрос</span>",
    copy: "<strong>Жора</strong>, я помню, что ты хотел рюкзак. Цены ты вчера сам видел. За такие бабки я ж имею право задать тебе пару вопросов?",
    action: ["Постучать в дверь", "name", "play"],
  },
  name: {
    step: 1, tag: "У двери", cues: ["knock"], title: "Представься",
    copy: "Я и так знаю, но для протокола всё равно нужно имя.",
    input: "Твоё имя", suggestion: "Жора", next: "list",
  },
  list: {
    step: 2, tag: "Дело о рюкзаке", cues: ["recognized","scent"],
    title: "Ты чё, уже с хайка?",
    copy: "А прикинь, я тебе сейчас реально рюкзак подарю? Завтра в пять утра пиздуем в горы. Чё с собой возьмёшь?",
    choices: [
      { text: "Настю. Она ж всё соберёт.", next: "excuse" },
      { text: "В пять утра? Я бы взял и не пошёл.", next: "telepathy" },
      { text: "А что у нас есть? Дай гляну.", next: "pack" },
    ],
  },
  excuse: {
    step: 2, tag: "Проверка показаний", cues: ["excuses"], title: "Удобно ты устроился.",
    copy: "Я тебе рюкзак дарю, Настя его собирает… Может, нам с ней ещё и в хайк вместо тебя сходить?",
    action: ["Ладно, сам соберу", "pack"],
  },
  telepathy: {
    step: 2, tag: "Проверка показаний", cues: ["laugh"], title: "А рюкзак бы взял?",
    copy: "Ладно, хрен с тобой. Выходим в шесть. Собирайся.",
    action: ["В шесть так в шесть", "pack"],
  },
  pack: {
    step: 3, tag: "Обыск перед выходом", cues: ["three"], title: "Собери рюкзак",
    copy: "На улице ещё темень. Бери три вещи, чтобы видеть тропу, не сбиться с маршрута и не сдохнуть от жажды.",
  },
  falseEnd: {
    step: 3, tag: "Протокол подписан", cues: ["believe"], title: "Дело закрыто?",
    copy: "Офлайн-карту на телефон скачал, воду взял, фонарь тоже. Ладно, Жор, заслужил.",
    action: ["Забрать подарок", "love"],
  },
  love: {
    step: 4, tag: "Между нами", cues: ["tommy", "love"], title: "А теперь вслух",
    copy: "Так, с коленями он, конечно, загнул. Что ты меня любишь, я и так знаю. Ты лучше посмотри мне в глаза и скажи <strong>«Ладно, извини, я немножко прихуел с этим рюкзаком».</strong>",
    input: "Запиши для протокола", suggestion: "Ладно, извини, я немножко прихуел с этим рюкзаком.",
  },
  admit: {
    step: 4, tag: "Между нами", cues: ["better"], title: "А за что, Жор?",
    copy: "Ну давай, я начну. «Увидел я цену рюкзака, всё равно его попросил и, кажется, немного…»",
    input: "Закончи фразу", suggestion: "Прихуел.",
  },
  apologize: {
    step: 4, tag: "Между нами", cues: ["better"], title: "Немножко?!",
    copy: "Ладно, хоть признал. А извиняться за такую наглость кто будет? Рюкзак?",
    input: "Твои извинения", suggestion: "Ладно, извини!",
  },
  guess: {
    step: 5, tag: "Главный вопрос", cues: ["convinced"], title: "Что я тебе дарю?",
    copy: "Ладно, прощаю. А теперь угадай, ради чего я весь этот цирк устроил.",
    choices: [
      { text: "Всё-таки рюкзак целиком", cue: "laugh", hint: "Жор, ты ж только что извинился. И уже по новой охуел?" },
      { text: "Сертификат на рюкзак", next: "price" },
      { text: "Одну лямку от рюкзака", cue: "excuses", hint: "Я, конечно, охуел от цен, но не настолько." },
    ],
  },
  price: {
    step: 5, tag: "Угадал!", cues: ["price"], title: "Сколько с меня?",
    copy: "А теперь подумай, на какую сумму ты рассчитываешь?",
    input: "Сумма в £", amount: 30, next: "envelope",
    hint: "Вспомни, у тебя в рюкзаке три вещи.",
  },
  envelope: {
    step: 5, tag: "Расчёт окончен", cues: ["change"], title: "Честно заработал",
    copy: "Допрос окончен. Можешь вскрывать конверт. На этот раз без подвоха.",
    action: ["Вскрыть конверт", "gift"],
  },
  gift: {
    step: 5, tag: "Дело закрыто", cues: ["christmas","new-year"], title: "С Новым годом, Жора!",
    copy: "Вот мой вклад в твой будущий рюкзак. Выбирай без спешки. Пусть в новом году будет побольше поводов его собрать!<br><br><strong>Только сам, блядь. Дай Насте поспать.</strong>",
  },
};
