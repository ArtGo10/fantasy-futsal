const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

const source = readFileSync(require.resolve("../public/filthy-animal/story.js"), "utf8");
const { scenes, personalReply, priceReply, gear, lines } = vm.runInNewContext(
  source + "\n({ scenes, personalReply, priceReply, gear, lines })"
);

test("the three hiking essentials have matching icons and lead to the same £30 total", () => {
  const html = readFileSync(require.resolve("../public/filthy-animal/index.html"), "utf8");
  const essentials = Array.from(gear).filter(([,, ok]) => ok).map(([id]) => id);
  assert.deepEqual(essentials, ["phone", "bottle", "light"]);
  for (const [id] of gear) assert.ok(html.includes(`<symbol id="${id}"`), id);
  assert.equal(essentials.length * 10, scenes.price.amount);
});

test("each wrong amount gets a reaction based on its value and only the three-item hint", () => {
  assert.doesNotMatch(scenes.price.copy, /три вещи|десять|10|30/i);
  assert.equal(scenes.price.suggestion, undefined);
  for (const [value, cue] of [
    ["29", "excuses"], ["25", "excuses"], ["80", "laugh"], ["£31", "laugh"],
    ["0", "excuses"], ["30,50", "laugh"], ["29.99", "excuses"], ["100 фунтов", "laugh"],
  ]) {
    const result = priceReply(value);
    assert.equal(result.cue, cue, value);
    assert.equal(result.next, undefined);
    assert.match(result.hint, /три вещи/);
    assert.doesNotMatch(result.hint, /10|30|десять|тридцать/i);
  }
  assert.equal(priceReply("30 или 40").next, undefined);
});

test("only a £30 guess opens the envelope, including accepted formats", () => {
  for (const value of ["30", "£30", "30 £", "30 фунтов", "30,00", "30.00", "Тридцать!"]) {
    assert.equal(priceReply(value).next, "envelope", value);
  }
});

test("the film keeps its line but the reply is an apology for asking too much", () => {
  assert.deepEqual(Array.from(scenes.love.cues), ["tommy", "love"]);
  assert.equal(lines.love, "На колени! И скажи, что любишь меня.");
  for (const reply of [
    "Ладно, извини, немножко прихуел",
    "Сорян, я чутка охуел с этим рюкзаком 😅",
    "Артём, прости за наглость!",
    "Прости, что такой подарок запросил",
    "Я, конечно, переборщил. Извини меня.",
    "Прошу прощения за дорогой рюкзак",
  ]) {
    assert.equal(personalReply("love", reply), "guess", reply);
  }
});

test("either half can come first and only the missing part is required next", () => {
  const afterSorry = personalReply("love", "Извини меня");
  assert.equal(afterSorry, "admit");
  assert.equal(personalReply(afterSorry, "Прости"), null);
  assert.equal(personalReply(afterSorry, "Прихуел!"), "guess");

  const afterAdmission = personalReply("love", "Я немного обнаглел");
  assert.equal(afterAdmission, "apologize");
  assert.equal(personalReply(afterAdmission, "Прихуел"), null);
  assert.equal(personalReply(afterAdmission, "Прости меня!"), "guess");
});

test("the old reply, denials and apologies addressed to the film character do not pass", () => {
  for (const reply of ["Извини, я тебя люблю!", "Прости, но я не прихуел", "Извини, это ты охуел", "Прости, Джонни, я прихуел"]) {
    assert.notEqual(personalReply("love", reply), "guess");
  }
});

test("all personal prompts have working hints and a route to the last act", () => {
  for (const [id, scene] of Object.entries(scenes)) {
    if (scene.step === 4) assert.equal(personalReply(id, scene.suggestion), "guess");
  }
});

test("each hiking reply still leads to packing without disclosing the certificate", () => {
  for (const { next } of scenes.list.choices) {
    assert.equal(next === "pack" ? next : scenes[next].action[1], "pack");
  }
  for (const scene of Object.values(scenes)) {
    if ((scene.step || 0) < 5) assert.doesNotMatch(JSON.stringify(scene), /сертификат|ваучер/i);
  }
});

test("only the certificate leads to the price and the other gifts have distinct reactions", () => {
  const options = Array.from(scenes.guess.choices);
  assert.equal(options.length, 3);
  const correct = options.filter(choice => choice.next);
  assert.equal(correct.length, 1);
  assert.match(correct[0].text, /сертификат/i);
  assert.equal(correct[0].next, "price");
  const misses = options.filter(choice => !choice.next);
  assert.deepEqual(misses.map(choice => choice.cue).sort(), ["excuses", "laugh"]);
  for (const { cue, hint } of misses) {
    assert.ok(hint && lines[cue]);
    assert.ok(require.resolve(`../public/filthy-animal/clips/${cue}.mp4`));
  }
  assert.equal(scenes.price.next, "envelope");
  assert.equal(scenes.envelope.action[1], "gift");
});
