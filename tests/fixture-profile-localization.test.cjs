const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");

const filename =
  require.resolve("../src/features/fantasy/utils/localizedFantasyData.ts");
const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
  fileName: filename,
});
const localization = {};
new Function("exports", outputText)(localization);
const { localizeFantasyClubs, localizeFantasyGameweeks } = localization;

const clubs = [{ id: "athletic", name: "Атлетік Футзал" }];
const gameweek = {
  id: "week-14",
  name: "Тур 14",
  number: 14,
  fixtureProfile: {
    hasBlankTeams: true,
    isDoubleGameweek: true,
    teamsWithBlank: [{ clubId: null, name: "Сокіл" }],
    teamsWithDouble: [
      { clubId: "athletic", name: "Атлетік", matchCount: 2 },
      { clubId: "missing", name: "ХІТ", matchCount: 3 },
    ],
  },
};

for (const [language, week, double, blank] of [
  ["en", "Gameweek 14", ["Athletic Futsal", "HIT"], "Sokil"],
  ["pl", "Kolejka 14", ["Athletic Futsal", "HIT"], "Sokil"],
  ["uk", "Тур 14", ["Атлетік Футзал", "ХІТ"], "Сокіл"],
]) {
  test(`${language}: blank and double gameweek clubs use the selected language`, () => {
    const localizedClubs = localizeFantasyClubs(clubs, language);
    const [result] = localizeFantasyGameweeks(
      [gameweek],
      language,
      localizedClubs,
    );
    assert.deepEqual(result, {
      ...gameweek,
      name: week,
      fixtureProfile: {
        ...gameweek.fixtureProfile,
        teamsWithBlank: [{ clubId: null, name: blank }],
        teamsWithDouble: [
          { clubId: "athletic", name: double[0], matchCount: 2 },
          { clubId: "missing", name: double[1], matchCount: 3 },
        ],
      },
    });
    assert.equal(gameweek.fixtureProfile.teamsWithDouble[0].name, "Атлетік");
  });
}

test("weeks with no profile keep their existing empty state", () => {
  const [result] = localizeFantasyGameweeks(
    [{ ...gameweek, fixtureProfile: null }],
    "en",
  );
  assert.equal(result.fixtureProfile, null);
  assert.equal(localizeFantasyGameweeks(undefined, "en"), undefined);
});
