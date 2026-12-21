const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");

function load(path, imports = {}) {
  const filename = require.resolve(path);
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: filename,
  });
  const moduleExports = {};
  new Function("exports", "require", outputText)(
    moduleExports,
    (id) => imports[id],
  );
  return moduleExports;
}
const { drawSeasonCup, getSeasonCupView, maybeDrawSeasonCup } = load(
  "../convex/seasonCup.ts",
  {
    "./fantasySeasonCalendar": load("../convex/fantasySeasonCalendar.ts"),
  },
);

function database() {
  const season = { _id: "season", status: "active" };
  const weeks = [37, 38].map((number) => ({
    _id: `gw${number}`,
    number,
    deadlineAt: number * 1000,
    status: "upcoming",
  }));
  const tables = {
    fantasyGameweeks: weeks,
    fantasyTeams: ["a", "b", "c", "d"].map((id) => ({
      _id: id,
      name: id.toUpperCase(),
      seasonId: season._id,
    })),
    fantasySeasonCups: [],
    fantasyTeamGameweekScores: [],
    fantasyTransfers: [],
    fantasyPlayerGameweekStats: [],
    fantasyGameweekSquadPicks: [],
  };
  const ctx = {
    db: {
      get: async (id) =>
        structuredClone(
          Object.values(tables)
            .flat()
            .find((row) => row._id === id) ?? null,
        ),
      insert: async (table, record) => tables[table].push(record),
      query: (table) => ({
        withIndex: (_index, callback) => {
          let items = tables[table];
          const range = {
            eq: (field, value) => {
              items = items.filter((row) => row[field] === value);
              return range;
            },
          };
          callback(range);
          return {
            collect: async () => items,
            unique: async () => items[0] ?? null,
          };
        },
      }),
    },
  };
  return { ctx, tables, weeks, season };
}

test("the cup draw seats 256 teams or gives 56 distinct byes to a field of 200", () => {
  for (const [size, byeCount] of [
    [256, 0],
    [200, 56],
  ]) {
    const teams = Array.from({ length: size }, (_, index) => String(index));
    const draw = drawSeasonCup(teams);
    assert.equal(draw.seeds.length, 256);
    assert.equal(draw.tieBreaks.length, 255);
    assert.deepEqual(
      new Set(draw.seeds.filter((id) => id !== null)),
      new Set(teams),
    );
    assert.equal(draw.seeds.filter((id) => id === null).length, byeCount);
    for (let index = 0; index < draw.seeds.length; index += 2) {
      assert.ok(draw.seeds[index] || draw.seeds[index + 1]);
    }
  }
});

test("the draw waits for the correct deadline and keeps the original entrants", async () => {
  const { ctx, tables, weeks, season } = database();
  const earlier = {
    _id: "gw36",
    number: 36,
    deadlineAt: 36000,
    status: "open",
  };
  const calendar = [...weeks, earlier];
  const teams = new Set(["a", "b", "c", "d"]);
  await maybeDrawSeasonCup(ctx, season, earlier, calendar, 36000, teams);
  assert.equal(tables.fantasySeasonCups.length, 0);
  await maybeDrawSeasonCup(ctx, season, weeks[0], calendar, 37000, teams);
  const [cup] = tables.fantasySeasonCups;
  assert.deepEqual(cup.gameweekIds, ["gw37", "gw38"]);
  const original = structuredClone(cup);
  teams.delete("a");
  teams.add("late");
  await maybeDrawSeasonCup(ctx, season, weeks[0], calendar, 37000, teams);
  assert.deepEqual(tables.fantasySeasonCups, [original]);
});

test("the cup uses the regular-season final even with playoffs or a partial calendar", async () => {
  const { ctx, tables, season } = database();
  const teams = new Set(["a", "b", "c", "d"]);
  const weeks = Array.from({ length: 20 }, (_, index) => ({
    _id: `gw${index + 1}`,
    number: index + 1,
    deadlineAt: (index + 1) * 1000,
    status: "upcoming",
  }));
  const polish = { ...season, slug: "polish-futsal-ekstraklasa-2026-27" };
  await maybeDrawSeasonCup(
    ctx,
    polish,
    weeks[13],
    weeks.slice(0, 15),
    14000,
    teams,
  );
  assert.equal(tables.fantasySeasonCups.length, 0);

  const extraLiga = { ...season, slug: "ukrainian-extra-league-2026-27" };
  await maybeDrawSeasonCup(ctx, extraLiga, weeks[16], weeks, 17000, teams);
  assert.deepEqual(tables.fantasySeasonCups[0].gameweekIds, ["gw17", "gw18"]);
});

test("completed rounds use net scores and tie-breakers, and a points correction keeps the draw", async () => {
  const { ctx, tables, weeks, season } = database();
  const [first, final] = weeks;
  const cup = {
    seasonId: season._id,
    gameweekIds: [first._id, final._id],
    seeds: ["a", "b", "c", "d"],
    tieBreaks: [true, false, false],
  };
  const score = (week, team, points) => ({
    gameweekId: week._id,
    fantasyTeamId: team,
    points,
    participated: true,
  });
  tables.fantasyTeamGameweekScores.push(
    score(first, "a", 40),
    score(first, "b", 43),
    score(first, "c", 30),
    score(first, "d", 30),
    score(final, "a", 33),
    score(final, "b", 44),
    score(final, "c", 33),
  );
  tables.fantasyTransfers.push({
    gameweekId: first._id,
    fantasyTeamId: "b",
    penaltyPoints: 4,
  });
  const setStats = (week, team, goals, goalsConceded) => {
    const playerId = `${team}-player`;
    tables.fantasyGameweekSquadPicks.push({
      gameweekId: week._id,
      fantasyTeamId: team,
      playerId,
      pointsMultiplier: 1,
    });
    tables.fantasyPlayerGameweekStats.push({
      gameweekId: week._id,
      playerId,
      goals,
      goalsConceded,
    });
  };
  setStats(first, "c", 2, 4);
  setStats(first, "d", 1, 0);
  setStats(final, "a", 2, 3);
  setStats(final, "c", 2, 1);

  first.status = "live";
  let view = await getSeasonCupView(ctx, cup, undefined, undefined, "b");
  assert.equal(view.round, 0);
  assert.equal(view.matches[0].awayPoints, 39);
  assert.equal(view.matches[0].winnerId, null);
  assert.equal(view.rounds[1].status, "waiting");

  first.status = "completed";
  view = await getSeasonCupView(ctx, cup, 0, undefined, "b");
  assert.deepEqual(
    view.matches.map(({ winnerId, decision }) => [winnerId, decision]),
    [
      ["a", "points"],
      ["c", "goals"],
    ],
  );

  final.status = "completed";
  view = await getSeasonCupView(ctx, cup, undefined, undefined, "b");
  assert.equal(view.round, 1);
  assert.equal(view.champion.id, "c");
  assert.equal(view.matches[0].decision, "goalsConceded");
  tables.fantasyPlayerGameweekStats.find(
    (stat) => stat.gameweekId === final._id && stat.playerId === "a-player",
  ).goalsConceded = 1;
  view = await getSeasonCupView(ctx, cup, undefined, undefined, "b");
  assert.equal(view.champion.id, "c");
  assert.equal(view.matches[0].decision, "draw");

  tables.fantasyTeamGameweekScores[1].points = 52;
  view = await getSeasonCupView(ctx, cup, undefined, undefined, "b");
  assert.equal(view.champion.id, "b");
  assert.deepEqual(cup.seeds, ["a", "b", "c", "d"]);
});
