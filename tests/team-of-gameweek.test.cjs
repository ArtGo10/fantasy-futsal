const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");
const { getFunctionName } = require("convex/server");

const originalLoader = require.extensions[".ts"];
require.extensions[".ts"] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
    },
    fileName: filename,
  });
  module._compile(outputText, filename);
};
const { findBestGameweekSquad } = require("../convex/bestGameweekSquad.ts");
const teamOfGameweek = require("../convex/teamOfGameweek.ts");
const { sendPushToAllUsersInternal } = require("../convex/notifications.ts");
const { pushNotificationRecipientsWithoutUserNotification } = require("../convex/notificationInternals.ts");
if (originalLoader) require.extensions[".ts"] = originalLoader;
else delete require.extensions[".ts"];

const slot = (role, position, count, multiplier) => ({
  role,
  position,
  count,
  multiplier,
});
const goalkeeper = slot("starter", "goalkeeper", 1, 1);
const starter = slot("starter", "universal", 1, 1);
const bench = slot("bench", "universal", 1, 0.5);
const reserve = slot("reserve", "universal", 1, 0);
const player = (id, clubId, position, price, points, appeared = true) => ({
  id,
  clubId,
  position,
  price,
  points,
  appeared,
});

function bruteForce(players, slots, budget, limit) {
  const picks = [];
  let best = null;
  function visit(index, cost) {
    if (cost > budget) return;
    if (index === slots.length) {
      const active = picks.filter(({ slot }) => slot.role !== "reserve");
      const base = active.reduce((sum, { points }) => sum + points, 0);
      for (const captain of active)
        for (const vice of active) {
          if (captain === vice) continue;
          const score =
            base +
            (captain.player.appeared
              ? captain.points
              : vice.player.appeared
                ? vice.points
                : 0);
          if (
            !best ||
            score > best.points ||
            (score === best.points && cost < best.cost)
          )
            best = { points: score, cost };
        }
      return;
    }
    const slot = slots[index];
    for (const player of players) {
      if (
        player.position !== slot.position ||
        picks.some((pick) => pick.player === player) ||
        picks.filter((pick) => pick.player.clubId === player.clubId).length >=
          limit
      )
        continue;
      picks.push({ player, slot, points: player.points * slot.multiplier });
      visit(index + 1, cost + player.price);
      picks.pop();
    }
  }
  visit(0, 0);
  return best;
}

test("best squad matches exhaustive search including captain, bench, reserve and blank players", () => {
  let seed = 0xc3b3;
  const random = (max) =>
    ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 12) % max;
  for (let trial = 0; trial < 60; trial += 1) {
    const players = Array.from({ length: 10 }, (_, index) => {
      const appeared = random(3) !== 0;
      return player(
        `${index}`,
        `club${random(4)}`,
        index < 3 ? "goalkeeper" : "universal",
        4 + random(11) / 2,
        appeared ? random(25) - 13 : 0,
        appeared,
      );
    });
    const slots = [goalkeeper, starter, bench, reserve];
    const budget = 21 + random(9) / 2;
    const expected = bruteForce(players, slots, budget, 2);
    const result = findBestGameweekSquad(players, slots, budget, 2);
    assert.deepEqual(
      result && { points: result.points, cost: result.cost },
      expected,
      `trial ${trial}`,
    );
    if (!result) continue;
    assert.equal(new Set(result.picks.map((pick) => pick.id)).size, 4);
    assert.equal(result.picks.filter((pick) => pick.isCaptain).length, 1);
    assert.equal(result.picks.filter((pick) => pick.isViceCaptain).length, 1);
    assert.equal(
      result.picks.reduce((sum, pick) => sum + pick.points, 0),
      result.points,
    );
  }
});

test("all 12 players must fit the budget and the three-per-club limit", () => {
  const slots = [
    goalkeeper,
    { ...starter, count: 4 },
    { ...bench, count: 4 },
    slot("reserve", "goalkeeper", 1, 0),
    { ...reserve, count: 2 },
  ];
  const players = Array.from({ length: 12 }, (_, i) =>
    player(
      String(i),
      `club${i % 4}`,
      i < 2 ? "goalkeeper" : "universal",
      8,
      i + 1,
    ),
  );
  players.push(player("over-budget", "club5", "universal", 30, 100));
  players.push(player("over-limit", "club0", "universal", 8, 100));
  const result = findBestGameweekSquad(players, slots, 96, 3);
  assert.equal(result.cost, 96);
  assert.deepEqual(
    ["starter", "bench", "reserve"].map(
      (role) => result.picks.filter((pick) => pick.role === role).length,
    ),
    [5, 4, 3],
  );
  assert.equal(
    result.picks.some(({ id }) => id === "over-budget"),
    false,
  );
  for (const clubId of ["club0", "club1", "club2", "club3"]) {
    assert.equal(
      result.picks.filter(({ id }) =>
        players.some((player) => player.id === id && player.clubId === clubId),
      ).length,
      3,
    );
  }
  assert.equal(findBestGameweekSquad(players, slots, 95.5, 3), null);
});

test("the nine scoring slots get the best legal points with the cheapest compatible reserves", () => {
  const slots = [
    goalkeeper,
    { ...starter, count: 4 },
    { ...bench, count: 4 },
    slot("reserve", "goalkeeper", 1, 0),
    { ...reserve, count: 2 },
  ];
  const active = [
    player("starter-gk", "a", "goalkeeper", 10, 18),
    ...["a", "a", "b", "b", "b", "c", "d", "d"].map((club, index) =>
      player(`active-${index}`, club, "universal", 9, 17 - index),
    ),
  ];
  const market = [
    ...active,
    player("most-points", "e", "universal", 80, 100),
    player("cheapest-gk-over-quota", "a", "goalkeeper", 1, 0, false),
    player("cheapest-uni-over-quota", "b", "universal", 1, 0, false),
    player("best-reserve-gk", "c", "goalkeeper", 3, 0, false),
    player("best-reserve-uni-1", "c", "universal", 1.5, 0, false),
    player("best-reserve-uni-2", "d", "universal", 2, 0, false),
    player("higher-scoring-gk", "e", "goalkeeper", 5, 12),
    player("higher-scoring-uni", "e", "universal", 5, 9),
  ];
  const result = findBestGameweekSquad(market, slots, 100, 3);
  assert.equal(result.cost, 88.5);
  assert.equal(result.points, 121);
  assert.deepEqual(
    result.picks
      .filter((pick) => pick.role !== "reserve")
      .map((pick) => pick.id)
      .sort(),
    active.map((p) => p.id).sort(),
  );
  const reserves = result.picks.filter((pick) => pick.role === "reserve");
  assert.deepEqual(reserves.map((pick) => pick.id).sort(), [
    "best-reserve-gk",
    "best-reserve-uni-1",
    "best-reserve-uni-2",
  ]);
  assert.ok(
    reserves.every(
      (pick) => pick.points === 0 && !pick.isCaptain && !pick.isViceCaptain,
    ),
  );
});

function database() {
  const gameweek = {
    _id: "week",
    seasonId: "season",
    status: "open",
    deadlineAt: 100,
  };
  const season = {
    _id: "season",
    budget: 100,
    squadSize: 12,
    startingSlots: 5,
  };
  const athletes = [
    {
      _id: "player",
      seasonId: "season",
      clubId: "club",
      status: "active",
      displayName: "Full Name",
      position: "winger",
      price: 8,
      createdAt: 0,
      updatedAt: 90,
    },
  ];
  const tables = {
    fantasyGameweeks: [gameweek],
    fantasySeasons: [season],
    fantasyPlayers: athletes,
    fantasyPlayerGameweekStats: [
      { gameweekId: "week", playerId: "player", points: 15, appearances: 1 },
    ],
    fantasyBestGameweekSquads: [],
    fantasyFixtures: [],
    fantasyPlayerPriceHistory: [],
    fantasyFixtureLineups: [],
    fantasyFixtureEvents: [],
  };
  const get = (id) =>
    Object.values(tables)
      .flat()
      .find((row) => row._id === id);
  const schedules = [];
  const ctx = {
    db: {
      get: async (id) => structuredClone(get(id) ?? null),
      insert: async (table, record) => {
        const id = `${table}-${tables[table].length}`;
        tables[table].push({ ...structuredClone(record), _id: id });
        return id;
      },
      patch: async (id, record) =>
        Object.assign(get(id), structuredClone(record)),
      query: (table) => ({
        withIndex: (_index, callback) => {
          let items = tables[table];
          callback({
            eq: (field, value) =>
              (items = items.filter((row) => row[field] === value)),
          });
          return {
            collect: async () => structuredClone(items),
            unique: async () => structuredClone(items[0] ?? null),
          };
        },
      }),
    },
    scheduler: {
      runAfter: async (delay, fn, args) =>
        schedules.push({ delay, name: getFunctionName(fn), args }),
    },
  };
  return { ctx, tables, schedules, get, gameweek, season, athletes };
}

test("cutoff market survives price and club changes and stale jobs cannot publish", async () => {
  const { ctx, schedules, gameweek, season, athletes } = database();
  await teamOfGameweek.captureGameweekMarket(ctx, season, gameweek, 101);
  Object.assign(athletes[0], { price: 13, clubId: "new-club", updatedAt: 120 });
  gameweek.status = "completed";
  const now = Date.now();
  await teamOfGameweek.scheduleBestGameweekSquad(ctx, gameweek, now, {
    notify: true,
  });
  await teamOfGameweek.scheduleBestGameweekSquad(ctx, gameweek, now + 1);
  assert.equal(schedules.length, 1);
  const first = schedules[0].args;
  const input = await teamOfGameweek.calculationInput._handler(ctx, first);
  assert.equal(input.estimated, false);
  assert.deepEqual(
    input.candidates.map(({ price, clubId, points }) => [
      price,
      clubId,
      points,
    ]),
    [[8, "club", 15]],
  );

  await teamOfGameweek.scheduleBestGameweekSquad(ctx, gameweek, now + 2, {
    recalculate: true,
  });
  assert.equal(
    await teamOfGameweek.calculationInput._handler(ctx, first),
    null,
  );
  await teamOfGameweek.publish._handler(ctx, { ...first, result: null });
  const result = {
    budget: 100,
    points: 15,
    cost: 8,
    picks: [],
    estimated: false,
  };
  await teamOfGameweek.publish._handler(ctx, { ...schedules[1].args, result });
  assert.equal(schedules[2].name, "notifications:sendPushToAllUsersInternal");
  assert.equal(schedules[2].args.key, "team-of-gameweek:week");
  assert.ok(schedules[2].delay > 23 * 60 * 60 * 1000);
  const pushArgs = { bestSquadId: first.squadId, gameweekId: gameweek._id };
  assert.equal(
    await teamOfGameweek.bestSquadPushSeason._handler(ctx, pushArgs),
    season._id,
  );
  gameweek.status = "open";
  assert.equal(
    await teamOfGameweek.bestSquadPushSeason._handler(ctx, pushArgs),
    null,
  );
});

test("failed calculations use bounded automatic retries without opening the page", async () => {
  const { ctx, schedules, get, gameweek } = database();
  gameweek.status = "completed";
  await teamOfGameweek.scheduleBestGameweekSquad(ctx, gameweek, Date.now());
  const first = schedules[0].args;
  await teamOfGameweek.publish._handler(ctx, first);
  assert.equal(get(first.squadId).failed, undefined);
  assert.equal(schedules[1].name, "teamOfGameweek:calculate");
  assert.equal(schedules[1].args.attempt, 1);
  await teamOfGameweek.publish._handler(ctx, schedules[1].args);
  assert.equal(schedules[2].args.attempt, 2);
  await teamOfGameweek.publish._handler(ctx, schedules[2].args);
  assert.equal(get(first.squadId).failed, true);
  assert.equal(schedules.length, 3);
});

test("historical lineups use the recorded club and price and exclude later signings", async () => {
  const { ctx, tables, schedules, gameweek, athletes } = database();
  Object.assign(athletes[0], {
    clubId: "new-club",
    status: "left",
    price: 11,
    updatedAt: 200,
  });
  athletes.push({
    ...athletes[0],
    _id: "late",
    status: "active",
    createdAt: 150,
  });
  tables.fantasyPlayerPriceHistory.push({
    playerId: "player",
    seasonId: "season",
    oldPrice: 8,
    newPrice: 11,
    createdAt: 110,
  });
  tables.fantasyFixtures.push({
    _id: "game",
    gameweekId: "week",
    status: "completed",
    homeClubId: "former-club",
    scheduledAt: 130,
  });
  tables.fantasyFixtureLineups.push({
    playerId: "player",
    fixtureId: "game",
    side: "home",
  });
  gameweek.status = "completed";
  await teamOfGameweek.scheduleBestGameweekSquad(ctx, gameweek, 256);
  const input = await teamOfGameweek.calculationInput._handler(
    ctx,
    schedules[0].args,
  );
  assert.equal(input.estimated, true);
  assert.deepEqual(
    input.candidates.map(({ id, clubId, price }) => [id, clubId, price]),
    [["player", "former-club", 8]],
  );
});

test("the calculation job saves a complete result for the gameweek", async () => {
  const { ctx, tables, schedules, get, gameweek, season, athletes } =
    database();
  const roster = Array.from({ length: 12 }, (_, i) =>
    player(
      String(i),
      `club${i % 4}`,
      i < 2 ? "goalkeeper" : "universal",
      8,
      i + 1,
    ),
  );
  athletes.splice(
    0,
    athletes.length,
    ...roster.map((pick) => ({
      _id: pick.id,
      clubId: pick.clubId,
      seasonId: season._id,
      price: pick.price,
      position: pick.position,
      status: "active",
      displayName: `Player ${pick.id}`,
      lastName: pick.id,
      createdAt: 0,
      updatedAt: 90,
    })),
  );
  tables.fantasyPlayerGameweekStats = roster.map((pick) => ({
    gameweekId: gameweek._id,
    playerId: pick.id,
    points: pick.points,
    appearances: 1,
  }));
  await teamOfGameweek.captureGameweekMarket(ctx, season, gameweek, 100);
  gameweek.status = "completed";
  await teamOfGameweek.scheduleBestGameweekSquad(ctx, gameweek, 200);
  const handlers = {
    "teamOfGameweek:calculationInput": teamOfGameweek.calculationInput._handler,
    "teamOfGameweek:publish": teamOfGameweek.publish._handler,
  };
  const run = (fn, args) => handlers[getFunctionName(fn)](ctx, args);
  const job = schedules[0].args;
  await teamOfGameweek.calculate._handler(
    { runQuery: run, runMutation: run },
    job,
  );
  const result = get(job.squadId).result;
  assert.equal(result.estimated, false);
  assert.equal(result.picks.length, 12);
  assert.equal(result.cost, 96);
  assert.equal(result.budget, 100);
  assert.deepEqual(
    result.picks.filter(({ role }) => role === "starter").map(({ id }) => id),
    ["1", "11", "10", "9", "8"],
  );
  assert.deepEqual(
    result.picks.filter(({ role }) => role === "bench").map(({ points }) => points),
    [4, 3.5, 3, 2.5],
  );
  assert.deepEqual(
    result.picks.filter(({ role }) => role === "reserve").map(({ position, points }) => [position, points]),
    [["goalkeeper", 0], ["universal", 0], ["universal", 0]],
  );
  assert.equal(result.points, 69);
  assert.equal(
    result.points,
    result.picks.reduce((sum, pick) => sum + pick.points, 0),
  );
  assert.equal(
    result.picks.find((pick) => pick.isCaptain).displayName,
    "Player 11",
  );
});

test("the next-day notification targets season admins and contains the gameweek link", async () => {
  let savedNotifications;
  const ctx = {
    runQuery: async (fn, args) => {
      switch (getFunctionName(fn)) {
        case "notificationInternals:gameweekPushState":
          return {
            name: "Week 8",
            number: 8,
            status: "completed",
            seasonSlug: "league",
            leagueName: "League",
          };
        case "teamOfGameweek:bestSquadPushSeason":
          return "season";
        case "notificationInternals:pushNotificationRecipientsWithoutUserNotification":
          assert.equal(args.seasonId, "season");
          assert.equal(args.adminsOnly, true);
          return [{ userId: "user", tokens: [], preferredLanguage: "pl" }];
        default:
          assert.fail(`Unexpected query ${getFunctionName(fn)}`);
      }
    },
    runMutation: async (fn, args) => {
      switch (getFunctionName(fn)) {
        case "notificationInternals:claimPushNotificationEvent":
          return { claimed: true };
        case "notificationInternals:completePushNotificationEvent":
          return {};
        case "notificationInternals:createUserNotifications":
          savedNotifications = args.notifications;
          return { created: 1, updated: 0 };
        default:
          assert.fail(`Unexpected mutation ${getFunctionName(fn)}`);
      }
    },
  };
  await sendPushToAllUsersInternal._handler(ctx, {
    bestSquadId: "squad",
    gameweekId: "week",
    key: "team-of-gameweek:week",
    type: "team_of_gameweek",
    title: "Team of the gameweek",
    body: "Team is ready",
  });
  assert.match(savedNotifications[0].title, /Drużyna kolejki/);
  assert.deepEqual(savedNotifications[0].data, {
    kind: "team_of_gameweek",
    gameweekId: "week",
    seasonSlug: "league",
  });
});

test("preview notifications reach season admins while regular notifications reach all participants", async () => {
  const rows = {
    users: [
      { _id: "a", clerkId: "preview-admin", role: "admin" },
      { _id: "u", clerkId: "preview-user", role: "user" },
      { _id: "b", clerkId: "preview-admin-outside-season", role: "admin" },
    ],
    fantasyTeams: [{ userId: "a", seasonId: "season" }, { userId: "u", seasonId: "season" }],
    pushNotificationTokens: [],
    userNotifications: [],
  };
  const ctx = { db: { query(table) {
    let matching = rows[table];
    const query = {
      withIndex(_index, apply) {
        const range = { eq(field, value) { matching = matching.filter((row) => row[field] === value); return range; } };
        apply(range);
        return query;
      },
      collect: async () => matching,
      first: async () => matching[0] ?? null,
    };
    return query;
  } } };
  const args = { pushEventKey: "preview", seasonId: "season" };
  const list = (options) => pushNotificationRecipientsWithoutUserNotification._handler(ctx, { ...args, ...options });
  assert.deepEqual((await list({ adminsOnly: true })).map(({ userId }) => userId), ["a"]);
  assert.deepEqual((await list({})).map(({ userId }) => userId), ["a", "u"]);
});
