export const players = [
  { name: "Артём", rating: 97, role: "СОУЧАСТНИК", skill: "Пас в пол", photo: "artemcard", back: "artem" },
  { name: "Жора", rating: 98, role: "ХОЗЯИН", skill: "Перевести удар в подушку", photo: "zhoracard", back: "zhora" },
  { name: "Славон", rating: 99, role: "ЛЕГЕНДА", skill: "Ударить поворотам", photo: "slavoncard", back: "slavon" },
];

export const scores = [
  ["89:59", 0, "Ну всё, эту точно забрали."],
  ["90+1′", 1, "Да пофиг, щас свистнет."],
  ["90+2′", 2, "Да куда ты?! Это наши ворота!"],
  ["90+4′", 2, "КАКОЙ ПЕНАЛЬТИ?!"],
  ["90+6′", 3, "Ещё и через себя. Мозг радуется."],
  ["Матч окончен", 3, "А, ну теперь-то свисти."],
];

export function getStats(answers) {
  const {defence, word, loss, foul, calm} = answers;
  return [
    ["Агрессия", Math.min(99, 70 + loss * 5 + foul * 6 + (calm ? 0 : 13))],
    ["Удар по столу", [92, 95, 97][defence]],
    ["Память", 27 + (word === 1 ? 48 : 0) + (answers.owner === 1 ? 24 : 0)],
    ["Тактика", [84, 94, 76, 65][loss]],
    ["Судейство", [12, 88, 99][foul]],
    ["Самоконтроль", calm ? 89 : 3],
    ["Шанс на реванш", 99],
  ];
}
