const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");
const { getFunctionName } = require("convex/server");

const originalLoader = require.extensions[".ts"];
require.extensions[".ts"] = (module, filename) => {
  let { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
    },
    fileName: filename,
  });
  if (filename.endsWith("/convex/fantasy.ts"))
    outputText += `\nexports.testing = {
    ensureGameweekSquadSnapshots, processSeasonDeadlineRollovers,
    recalculateGameweekScoresInternal, buildFantasyTeamGameweekPointsBreakdown
  };`;
  module._compile(outputText, filename);
};
const fantasy = require("../convex/fantasy.ts");
const chips = require("../convex/fantasyChips.ts");
const chipState = require("../convex/fantasyChipState.ts");
const scheduling = require("../convex/gameweekScheduling.ts");
const bestSquad = require("../convex/teamOfGameweek.ts");
if (originalLoader) require.extensions[".ts"] = originalLoader;
else delete require.extensions[".ts"];

const BASE = 2_000_000_000_000;
const DAY = 86400000;
let now = BASE;
const realNow = Date.now;
test.before(() => {
  Date.now = () => now;
});
test.after(() => {
  Date.now = realNow;
});
test.beforeEach(() => {
  now = BASE;
});
const clone = (value) => structuredClone(value);

test("filling a pre-created empty team is not counted as 12 transfers", async () => {
  const f = fixture();
  const picks = f
    .rows("fantasySquadPicks")
    .map(({ playerId, rosterSlot, isCaptain, isViceCaptain, isStarter }) => ({
      playerId,
      rosterSlot,
      isCaptain,
      isViceCaptain,
      isStarter,
    }));
  for (const pick of f.rows("fantasySquadPicks"))
    await f.ctx.db.delete(pick._id);
  for (const score of f.rows("fantasyTeamGameweekScores"))
    await f.ctx.db.delete(score._id);
  await f.ctx.db.patch("team", {
    budgetRemaining: 100,
    freeTransfers: 0,
    totalPoints: 0,
  });
  await f.save({}, { picks });
  assert.equal(f.rows("fantasyTransfers").length, 0);
  await f.play("freeHit");
  assert.equal((await f.view()).transfersUsed, 0);
  await f.cancel("freeHit");
});

test("deadline locks cancellation, and a new half restores exactly one use", async () => {
  const f = fixture();
  await f.play("benchBoost");
  now = f.get("gw2").deadlineAt;
  await assert.rejects(f.cancel("benchBoost"), /deadline/);
  await f.rollover();
  assert.equal((await f.view("gw3")).items[0].status, "active");
  await f.ctx.db.patch("gw2", { status: "completed" });
  assert.equal((await f.view("gw3")).items[0].status, "played");
  await assert.rejects(f.play("benchBoost", "gw3"), /used/);
  now = f.get("gw10").deadlineAt + 1;
  for (let i = 3; i <= 10; i++)
    await f.ctx.db.patch(`gw${i}`, { status: "completed" });
  await f.ctx.db.patch("season", { currentGameweekId: "gw11" });
  await f.play("benchBoost", "gw11");
  assert.deepEqual(
    f
      .rows("fantasyTeamGameweekStates")
      .filter((row) => row.chip)
      .map((row) => row.half),
    [1, 2],
  );
  await assert.rejects(f.play("benchBoost", "gw11"), /used/);
});

test("Free Hit never restores before a complete snapshot exists", async () => {
  const f = fixture();
  await f.play("freeHit");
  await f.save({ 2: "p14" });
  await assert.rejects(
    chipState.settleGameweekChips(f.ctx, f.get("gw2"), now),
    /full squad/,
  );
  assert.ok(f.rows("fantasySquadPicks").some((row) => row.playerId === "p14"));
  assert.equal(f.rows("fantasyTeamGameweekStates")[0].restoredAt, undefined);
});

function fixture() {
  let serial = 0;
  let actor = "owner";
  const reads = [];
  const jobs = [];
  let tables = {
    users: [
      { _id: "owner", clerkId: "owner", name: "Alex Owner", role: "admin" },
      { _id: "other", clerkId: "other", name: "Borys Other" },
    ],
    fantasySeasons: [
      {
        _id: "season",
        slug: "test-season",
        name: "Test",
        currentGameweekId: "gw2",
        status: "active",
        budget: 100,
        squadSize: 12,
        startingSlots: 5,
        activeSlots: 9,
        createdAt: BASE - 10 * DAY,
      },
    ],
    fantasyGameweeks: Array.from({ length: 20 }, (_, i) => ({
      _id: `gw${i + 1}`,
      seasonId: "season",
      number: i + 1,
      name: `GW${i + 1}`,
      deadlineAt: BASE + (i - 0.5) * DAY,
      startsAt: BASE + (i - 0.5) * DAY + 3600000,
      status: i === 0 ? "completed" : i === 1 ? "open" : "upcoming",
      freeTransfersGrantedAt: i === 0 ? BASE - DAY : undefined,
    })),
    fantasyClubs: Array.from({ length: 4 }, (_, i) => ({
      _id: `club${i}`,
      seasonId: "season",
      name: `Club ${i}`,
    })),
    fantasyTeams: [
      {
        _id: "team",
        userId: "owner",
        seasonId: "season",
        name: "Test team",
        budgetRemaining: 40,
        freeTransfers: 1,
        totalPoints: 100,
        createdAt: BASE - 3 * DAY,
        updatedAt: BASE - DAY,
      },
    ],
    fantasyPlayers: Array.from({ length: 36 }, (_, i) => ({
      _id: `p${i + 1}`,
      seasonId: "season",
      clubId: `club${Math.floor((i % 12) / 3)}`,
      displayName: `Player ${i + 1}`,
      lastName: `${i + 1}`,
      position: [0, 9].includes(i % 12) ? "goalkeeper" : "universal",
      price: 5,
      status: "active",
    })),
    fantasySquadPicks: Array.from({ length: 12 }, (_, i) => ({
      _id: `pick${i + 1}`,
      fantasyTeamId: "team",
      playerId: `p${i + 1}`,
      rosterSlot: i + 1,
      isStarter: i < 5,
      squadRole: i < 5 ? "starter" : i < 9 ? "bench" : "reserve",
      isCaptain: i === 1,
      isViceCaptain: i === 2,
      createdAt: BASE - DAY,
      updatedAt: BASE - DAY,
    })),
    fantasyTeamGameweekScores: [
      {
        _id: "score1",
        seasonId: "season",
        fantasyTeamId: "team",
        gameweekId: "gw1",
        participated: true,
        points: 100,
      },
    ],
  };
  for (const rows of Object.values(tables))
    for (const row of rows) row._creationTime = ++serial;
  function row(id) {
    return Object.values(tables)
      .flat()
      .find((row) => row._id === id);
  }
  const ctx = {
    auth: { getUserIdentity: async () => (actor ? { subject: actor } : null) },
    scheduler: {
      runAfter: async (delay, fn, args) => {
        jobs.push({ delay, name: getFunctionName(fn), args });
        return "scheduled";
      },
      runAt: async () => "scheduled",
      cancel: async () => {},
    },
    db: {
      get: async (id) => clone(row(id) ?? null),
      patch: async (id, values) => {
        assert.ok(row(id), `missing ${id}`);
        for (const [key, value] of Object.entries(values)) {
          if (value === undefined) delete row(id)[key];
          else row(id)[key] = clone(value);
        }
      },
      insert: async (table, values) => {
        const id = `${table}:${++serial}`;
        (tables[table] ??= []).push({
          ...clone(values),
          _id: id,
          _creationTime: serial,
        });
        return id;
      },
      delete: async (id) => {
        for (const table of Object.keys(tables))
          tables[table] = tables[table].filter((row) => row._id !== id);
      },
      query(table) {
        const conditions = [];
        let index;
        const query = {
          withIndex(name, apply) {
            index = name;
            const range = {
              eq(key, value) {
                conditions.push((row) => row[key] === value);
                return range;
              },
              gte(key, value) {
                conditions.push((row) => row[key] >= value);
                return range;
              },
              lte(key, value) {
                conditions.push((row) => row[key] <= value);
                return range;
              },
            };
            if (apply) apply(range);
            return query;
          },
          order() {
            return query;
          },
          async collect() {
            reads.push(`${table}:${index}`);
            return clone(
              (tables[table] ?? []).filter((row) =>
                conditions.every((test) => test(row)),
              ),
            );
          },
          async first() {
            return (await query.collect())[0] ?? null;
          },
          async unique() {
            const rows = await query.collect();
            assert.ok(rows.length <= 1);
            return rows[0] ?? null;
          },
        };
        return query;
      },
    },
  };
  const rows = (table) => clone(tables[table] ?? []);
  const get = (id) => clone(row(id));
  // Convex mutations are atomic; failed assertions must not leave rollover writes behind.
  const run = async (mutation, args) => {
    const before = clone(tables);
    try {
      return await mutation._handler(ctx, args);
    } catch (error) {
      tables = before;
      throw error;
    }
  };
  const play = (chip, gameweekId = "gw2") =>
    run(fantasy.playMyChip, { chip, gameweekId, seasonSlug: "test-season" });
  const cancel = (chip, gameweekId = "gw2") =>
    run(fantasy.cancelMyChip, { chip, gameweekId, seasonSlug: "test-season" });
  const save = (replacements = {}, extras = {}) =>
    run(fantasy.saveMyTeam, {
      seasonSlug: "test-season",
      expectedGameweekId: "gw2",
      name: "Test team",
      picks: rows("fantasySquadPicks").map(
        ({ playerId, rosterSlot, isCaptain, isViceCaptain, isStarter }) => ({
          playerId: replacements[rosterSlot] ?? playerId,
          rosterSlot,
          isCaptain,
          isViceCaptain,
          isStarter,
        }),
      ),
      ...extras,
    });
  const view = async (gw = "gw2") =>
    chipState.getTeamChipView(
      ctx,
      get("team"),
      rows("fantasyGameweeks"),
      get(gw),
      true,
      now,
    );
  const rollover = () =>
    fantasy.testing.processSeasonDeadlineRollovers(ctx, get("season"), now);
  return {
    ctx,
    rows,
    get,
    run,
    reads,
    jobs,
    play,
    cancel,
    save,
    view,
    rollover,
    actor: (value) => {
      actor = value;
    },
  };
}

test("calendar halves follow actual 18/20/30 round calendars and expire without stacking", () => {
  for (const count of [18, 20, 30, 19]) {
    const calendar = Array.from({ length: count }, (_, i) => ({
      _id: `${i}`,
      number: i + 1,
      deadlineAt: i * DAY,
    }));
    const split = Math.ceil(count / 2);
    const first = chips.getChipPeriod(calendar.reverse(), String(split - 1));
    assert.equal(first.half, 1);
    assert.equal(first.firstHalfEndGameweek, split);
    assert.equal(first.secondHalfStartGameweek, split + 1);
    assert.equal(first.firstHalfDeadlineAt, (split - 1) * DAY);
    assert.equal(chips.getChipPeriod(calendar, String(split)).half, 2);
  }
});

test("Ukrainian playoff placeholders and partial Polish imports do not move the chip reset", () => {
  const calendar = Array.from({ length: 33 }, (_, i) => ({
    _id: `gw${i + 1}`, number: i + 1, deadlineAt: BASE + i * DAY,
  }));
  const uk = "ukrainian-extra-league-2026-27";
  const pl = "polish-futsal-ekstraklasa-2026-27";
  assert.deepEqual(chips.getChipSeasonPeriod(calendar, uk), {
    firstHalfEndGameweek: 9, firstHalfDeadlineAt: BASE + 8 * DAY,
    secondHalfStartGameweek: 10, lastGameweek: 18,
  });
  assert.equal(chips.getChipPeriod(calendar, "gw9", uk).half, 1);
  assert.equal(chips.getChipPeriod(calendar, "gw10", uk).half, 2);
  assert.equal(chips.getChipPeriod(calendar, "gw19", uk), null);
  assert.deepEqual(chips.getChipSeasonPeriod(calendar.slice(0, 15), pl), {
    firstHalfEndGameweek: 15, firstHalfDeadlineAt: BASE + 14 * DAY,
    secondHalfStartGameweek: 16, lastGameweek: 30,
  });
  assert.equal(chips.getChipPeriod(calendar.slice(0, 15), "gw15", pl).half, 1);
  assert.equal(chips.getChipPeriod(calendar.slice(0, 30), "gw16", pl).half, 2);
  assert.equal(chips.getChipSeasonPeriod([]), null);
});

test("server chip availability uses the Ukrainian season boundary at GW9/10", async () => {
  const f = fixture();
  await f.ctx.db.patch("season", { slug: "ukrainian-extra-league-2026-27" });
  await f.ctx.db.insert("fantasyTeamGameweekStates", {
    fantasyTeamId: "team", seasonId: "season", gameweekId: "gw9",
    chip: "benchBoost", half: 1, transfersUsed: 0, settledAt: BASE,
  });
  await f.ctx.db.patch("gw9", { status: "completed" });
  const first = await f.view("gw9");
  assert.equal(first.items[0].status, "played");
  const second = await f.view("gw10");
  assert.equal(second.half, 2);
  assert.equal(second.firstHalfEndGameweek, 9);
  assert.equal(second.items[0].status, "available");
  assert.equal(second.items[0].canPlay, true);
  assert.equal(await f.view("gw19"), null);
});

test("a partial Polish calendar cannot renew a used chip early in GW9", async () => {
  const f = fixture();
  await f.ctx.db.patch("season", { slug: "polish-futsal-ekstraklasa-2026-27" });
  for (let number = 16; number <= 20; number++) await f.ctx.db.delete(`gw${number}`);
  await f.ctx.db.insert("fantasyTeamGameweekStates", {
    fantasyTeamId: "team", seasonId: "season", gameweekId: "gw8",
    chip: "tripleCaptain", half: 1, transfersUsed: 0, settledAt: BASE,
  });
  await f.ctx.db.patch("gw8", { status: "completed" });
  const view = await f.view("gw9");
  assert.equal(view.half, 1);
  assert.equal(view.firstHalfEndGameweek, 15);
  assert.equal(view.secondHalfStartGameweek, 16);
  assert.equal(view.items[1].status, "played");
  assert.equal(view.items[1].canPlay, false);
});

for (const chip of chips.FANTASY_CHIPS) {
  test(`${chip}: activation, one per round, cancellation and reactivation`, async () => {
    const f = fixture();
    await f.play(chip);
    const view = await f.view();
    assert.equal(view.activeChip, chip);
    assert.equal(view.items.find((row) => row.id === chip).status, "active");
    await assert.rejects(f.play(chip), /chips.used/);
    await assert.rejects(
      f.play(chips.FANTASY_CHIPS.find((id) => id !== chip)),
      /chips.anotherChip/,
    );
    assert.equal(f.rows("fantasyTeamGameweekStates").length, 1);
    await f.cancel(chip);
    assert.equal((await f.view()).activeChip, null);
    await f.play(chip);
    assert.equal(f.rows("fantasyTeamGameweekStates").length, 1);
  });
}

test("authentication, saved squad, wrong season/round and deadline are checked on the server", async () => {
  const f = fixture();
  f.actor(null);
  await assert.rejects(f.play("benchBoost"), /авторизованы/);
  f.actor("other");
  await assert.rejects(f.play("benchBoost"), /incompleteSquad/);
  f.actor("owner");
  await assert.rejects(f.play("benchBoost", "gw3"), /deadline/);
  await assert.rejects(
    f.run(fantasy.playMyChip, {
      chip: "benchBoost",
      gameweekId: "gw2",
      seasonSlug: "missing",
    }),
    /Сезон/,
  );
  now = f.get("gw2").deadlineAt;
  await assert.rejects(f.play("benchBoost"), /deadline/);
  await assert.rejects(f.save(), /deadline/);
  assert.equal(f.rows("fantasyTeamGameweekStates").length, 0);
  now = BASE;
  await f.ctx.db.delete("pick12");
  await assert.rejects(f.play("benchBoost"), /incompleteSquad/);
});

test("Wildcard refunds earlier hits, preserves free transfers and commits after two cumulative transfers", async () => {
  const f = fixture();
  await f.save({ 2: "p14", 3: "p15" });
  assert.equal(f.get("team").totalPoints, 96);
  assert.equal(f.get("team").freeTransfers, 0);
  await f.play("wildcard");
  assert.equal(f.get("team").totalPoints, 100);
  assert.equal(f.get("team").freeTransfers, 1);
  assert.equal(f.rows("fantasyPointDeductions").length, 0);
  assert.ok(f.rows("fantasyTransfers").every((row) => row.penaltyPoints === 0));
  await assert.rejects(f.cancel("wildcard"), /cannotCancel/);
  await f.save({ 4: "p16", 5: "p17", 6: "p18", 7: "p19", 8: "p20", 9: "p21" });
  assert.equal(f.get("team").freeTransfers, 1);
  assert.equal(f.rows("fantasyTeamGameweekStates")[0].transfersUsed, 8);
});

test("myTeam exposes cumulative transfer cost for the current week only, including chip refunds", async () => {
  const f = fixture();
  const cost = async () => (await fantasy.myTeam._handler(f.ctx, { seasonSlug: "test-season" })).currentGameweekTransferPenaltyPoints;
  assert.equal(await cost(), 0);
  await f.save({ 2: "p14", 3: "p15" });
  assert.equal(await cost(), 4);
  await f.save({ 4: "p16" });
  assert.equal(await cost(), 8);
  const transfer = f.rows("fantasyTransfers")[0];
  await f.ctx.db.insert("fantasyTransfers", { ...transfer, gameweekId: "gw1", penaltyPoints: 20 });
  await f.ctx.db.insert("fantasyTransfers", { ...transfer, fantasyTeamId: "other-team", penaltyPoints: 20 });
  assert.equal(await cost(), 8);
  await f.play("wildcard");
  assert.equal(await cost(), 0);
});

test("myTeam restores a cancelled Wildcard's cost without doubling it", async () => {
  const f = fixture();
  await f.ctx.db.patch("team", { freeTransfers: 0 });
  await f.play("wildcard");
  await f.save({ 2: "p14" });
  assert.equal((await fantasy.myTeam._handler(f.ctx, { seasonSlug: "test-season" })).currentGameweekTransferPenaltyPoints, 0);
  await f.cancel("wildcard");
  assert.equal((await fantasy.myTeam._handler(f.ctx, { seasonSlug: "test-season" })).currentGameweekTransferPenaltyPoints, 4);
});

test("cancelling a one-transfer Wildcard restores its normal deduction exactly once", async () => {
  const f = fixture();
  await f.ctx.db.patch("team", { freeTransfers: 0 });
  await f.play("wildcard");
  await f.save({ 2: "p14" });
  assert.equal(f.get("team").totalPoints, 100);
  await f.cancel("wildcard");
  assert.equal(f.get("team").totalPoints, 96);
  assert.equal(f.rows("fantasyPointDeductions").length, 1);
  await assert.rejects(f.cancel("wildcard"), /cannotCancel/);
  await f.play("wildcard");
  await f.cancel("wildcard");
  assert.equal(f.get("team").totalPoints, 96);
  assert.equal(f.rows("fantasyPointDeductions").length, 1);
});

test("ordinary transfer limit is cumulative across saves; chips lift it without spending banked transfers", async () => {
  const f = fixture();
  await f.save({ 2: "p14", 3: "p15", 4: "p16" });
  await f.save({ 5: "p17", 6: "p18" });
  await assert.rejects(f.save({ 7: "p19" }), /максимум 5/);
  assert.equal(f.rows("fantasyTeamGameweekStates")[0].transfersUsed, 5);
  await f.play("wildcard");
  await f.save({ 7: "p19" });
  assert.equal(f.get("team").freeTransfers, 1);
});

test("Free Hit includes earlier transfers and restores original picks, leadership, cash and allowances after snapshot", async () => {
  const f = fixture();
  const baseline = f.rows("fantasySquadPicks");
  await f.ctx.db.patch("p14", { price: 8 });
  await f.save({ 2: "p14" });
  await f.play("freeHit");
  await f.save({ 3: "p15" });
  assert.equal(f.get("team").budgetRemaining, 37);
  await assert.rejects(f.cancel("freeHit"), /cannotCancel/);
  now = f.get("gw2").deadlineAt;
  await f.rollover();
  const snapshots = f
    .rows("fantasyGameweekSquadPicks")
    .filter((row) => row.gameweekId === "gw2");
  assert.equal(snapshots.length, 12);
  assert.ok(snapshots.some((row) => row.playerId === "p14" && row.isCaptain));
  assert.deepEqual(
    f
      .rows("fantasySquadPicks")
      .map((row) => [row.playerId, row.isCaptain, row.isViceCaptain]),
    baseline.map((row) => [row.playerId, row.isCaptain, row.isViceCaptain]),
  );
  assert.equal(f.get("team").budgetRemaining, 40);
  assert.equal(f.get("team").freeTransfers, 2);
  await f.rollover();
  assert.equal(f.get("team").freeTransfers, 2);
  const saved = f.rows("fantasySquadPicks");
  await fantasy.testing.ensureGameweekSquadSnapshots(
    f.ctx,
    f.get("season"),
    f.get("gw2"),
    now,
  );
  assert.deepEqual(f.rows("fantasySquadPicks"), saved);
});

test("late deadline rollover snapshots the restored Free Hit team for subsequent overdue rounds", async () => {
  const f = fixture();
  await f.play("freeHit");
  await f.save({ 2: "p14" });
  now = f.get("gw3").deadlineAt;
  await f.rollover();
  const snapshots = f.rows("fantasyGameweekSquadPicks");
  assert.equal(
    snapshots.find((row) => row.gameweekId === "gw2" && row.rosterSlot === 2)
      .playerId,
    "p14",
  );
  assert.equal(
    snapshots.find((row) => row.gameweekId === "gw3" && row.rosterSlot === 2)
      .playerId,
    "p2",
  );
  assert.equal(f.get("team").freeTransfers, 3);
});

for (const chip of ["wildcard", "freeHit"]) {
  test(`${chip}: historical team viewer retains the played squad after later transfers`, async () => {
    const f = fixture();
    await f.play(chip);
    await f.save({ 2: "p14" });
    now = f.get("gw2").deadlineAt;
    await f.rollover();
    await f.ctx.db.patch("gw2", { status: "completed" });
    await f.save({ 2: "p26" }, { expectedGameweekId: "gw3" });

    const view = await fantasy.fantasyTeamGameweekView._handler(f.ctx, {
      fantasyTeamId: "team", gameweekId: "gw2", seasonSlug: "test-season",
    });
    assert.equal(view.gameweek.id, "gw2");
    assert.equal(view.team.id, "team");
    assert.equal(view.players.length, 12);
    assert.equal(view.players.find(row => row.isCaptain).player.id, "p14");
    assert.ok(!view.players.some(row => row.player.id === "p26"));
    assert.ok(f.rows("fantasySquadPicks").some(row => row.playerId === "p26"));
    assert.equal((await f.view("gw3")).items.find(row => row.id === chip).gameweekNumber, 2);
  });
}

test("a used token renews once at the half boundary, but Free Hit cannot cross it consecutively", async () => {
  const f = fixture();
  await f.ctx.db.insert("fantasyTeamGameweekStates", {
    fantasyTeamId: "team",
    seasonId: "season",
    gameweekId: "gw10",
    chip: "freeHit",
    half: 1,
    transfersUsed: 0,
    baselineComplete: true,
    initialPicks: [],
    budgetBefore: 40,
    freeTransfersBefore: 1,
    settledAt: BASE,
    restoredAt: BASE,
  });
  now = f.get("gw10").deadlineAt + 1;
  let view = await f.view("gw11");
  const freeHit = view.items.find((row) => row.id === "freeHit");
  assert.equal(freeHit.status, "available");
  assert.equal(freeHit.unavailableReason, "consecutiveFreeHit");
  view = await f.view("gw12");
  assert.equal(view.items.find((row) => row.id === "freeHit").canPlay, true);
  assert.equal(view.items.filter((row) => row.canPlay).length, 4);
});

test("old transfers without a baseline disable only Free Hit, rather than inventing a historical team", async () => {
  const f = fixture();
  await f.ctx.db.insert("fantasyTransfers", {
    seasonId: "season",
    gameweekId: "gw2",
    fantasyTeamId: "team",
    fromPlayerId: "p2",
    toPlayerId: "p14",
    penaltyPoints: 0,
    createdAt: BASE - 1,
  });
  await assert.rejects(f.play("freeHit"), /missingBaseline/);
  await f.play("wildcard");
  assert.equal(f.get("team").freeTransfers, 2);
});

for (const chip of ["benchBoost", "tripleCaptain"]) {
  for (const captainAppears of [true, false]) {
    test(`${chip}: scoring, public breakdown and manager history agree (captain appears: ${captainAppears})`, async () => {
      const f = fixture();
      await f.play(chip);
      now = f.get("gw2").deadlineAt;
      await f.rollover();
      await f.ctx.db.insert("fantasyFixtures", {
        _ignored: true,
        seasonId: "season",
        gameweekId: "gw2",
        homeClubId: "club0",
        awayClubId: "club1",
        status: "live",
        scheduledAt: now,
        homeScore: 0,
        awayScore: 0,
      });
      const fixtureId = f.rows("fantasyFixtures")[0]._id;
      for (let n = 1; n <= 12; n++) {
        if (n === 2 && !captainAppears) continue;
        await f.ctx.db.insert("fantasyFixtureLineups", {
          fixtureId,
          playerId: `p${n}`,
          side: "home",
        });
      }
      // Exercise negative captain points, not just positive multipliers.
      await f.ctx.db.insert("fantasyFixtureEvents", {
        fixtureId,
        playerId: captainAppears ? "p2" : "p3",
        type: "red_card",
        side: "home",
      });
      await fantasy.testing.recalculateGameweekScoresInternal(
        f.ctx,
        f.get("season"),
        f.get("gw2"),
        now,
      );
      const snapshots = f.rows("fantasyGameweekSquadPicks");
      assert.ok(
        snapshots.every(
          (row) =>
            row.pointsMultiplier ===
            chips.chipRoleMultiplier(row.squadRole, chip),
        ),
      );
      const stats = new Map(
        f
          .rows("fantasyPlayerGameweekStats")
          .map((row) => [row.playerId, row.points]),
      );
      const base = snapshots.reduce(
        (sum, pick) =>
          sum + (stats.get(pick.playerId) ?? 0) * pick.pointsMultiplier,
        0,
      );
      const bonus =
        stats.get(captainAppears ? "p2" : "p3") *
        (chip === "tripleCaptain" ? 2 : 1);
      assert.ok(bonus < 0);
      const score = f
        .rows("fantasyTeamGameweekScores")
        .find((row) => row.gameweekId === "gw2");
      assert.equal(score.basePoints, base);
      assert.equal(score.captainBonusPoints, bonus);
      assert.equal(score.points, base + bonus);
      const breakdown =
        await fantasy.testing.buildFantasyTeamGameweekPointsBreakdown(
          f.ctx,
          f.get("season"),
          f.get("team"),
          f.get("gw2"),
        );
      assert.equal(
        breakdown.players.reduce((sum, row) => sum + row.managerPoints, 0),
        score.points,
      );
      const team = await fantasy.myTeam._handler(f.ctx, {
        seasonSlug: "test-season",
      });
      assert.equal(team.totalPoints, 100 + score.points);
      assert.equal(
        team.picks.reduce(
          (sum, pick) => sum + pick.player.managerSeasonPoints,
          0,
        ),
        score.points,
      );
      await fantasy.testing.recalculateGameweekScoresInternal(
        f.ctx,
        f.get("season"),
        f.get("gw2"),
        now,
      );
      assert.equal(f.get("team").totalPoints, 100 + score.points);
    });
  }
}

const HALF_HOUR = 30 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

async function addCalendarFixture(f, scheduledAt, status = "scheduled") {
  return f.ctx.db.insert("fantasyFixtures", {
    seasonId: "season",
    gameweekId: "gw2",
    externalId: `fixture-${scheduledAt}-${status}`,
    homeClubId: "club0",
    awayClubId: "club1",
    homeClubName: "Club 0",
    awayClubName: "Club 1",
    scheduledAt,
    status,
    createdAt: BASE - DAY,
    updatedAt: now,
  });
}

function appearanceRow(playerId, side) {
  return {
    playerId,
    side,
    appeared: true,
    goals: 0,
    assists: 0,
    yellowCards: 0,
    redCards: 0,
    ownGoals: 0,
    penaltiesMissed: 0,
    penaltiesSaved: 0,
  };
}

function challengePicks(offset = 0) {
  return [2, 3, 4, 5, 1, 6, 7, 8, 9, 10, 11, 12].map((player, index) => ({
    playerId: `p${player + offset}`,
    rosterSlot: index + 1,
    isStarter: index < 5,
    isCaptain: index === 0,
    isViceCaptain: index === 1,
  }));
}

function saveChallenge(f, picks, gameweekId = "gw2") {
  return f.run(fantasy.saveGameweekChallenge, {
    seasonSlug: "test-season",
    gameweekId,
    picks,
  });
}

function viewChallenge(f, gameweekId) {
  return fantasy.gameweekChallenge._handler(f.ctx, {
    seasonSlug: "test-season",
    gameweekId,
  });
}

test("only Convex admins can read or write preview features while regular season statistics stay public", async () => {
  const f = fixture();
  const season = { seasonSlug: "test-season" };
  const bestSquadArgs = { ...season, gameweekId: "gw1" };
  await f.ctx.db.insert("fantasySeasonCups", {
    seasonId: "season", gameweekIds: ["gw1"], seeds: ["team", null], tieBreaks: [true],
  });
  await f.ctx.db.insert("fantasyBestGameweekSquads", {
    seasonId: "season", gameweekId: "gw1", result: { points: 100 },
  });

  for (const actor of [null, "other"]) {
    f.actor(actor);
    assert.equal(await fantasy.seasonCup._handler(f.ctx, season), null);
    assert.equal(await viewChallenge(f), null);
    assert.deepEqual(await fantasy.bestGameweekSquad._handler(f.ctx, bestSquadArgs), { status: "unavailable" });
    await assert.rejects(saveChallenge(f, challengePicks()));
    await assert.rejects(f.run(fantasy.requestBestGameweekSquad, bestSquadArgs));
    assert.ok(await fantasy.seasonPlayerStatistics._handler(f.ctx, season));
  }
  assert.equal(f.rows("fantasyChallengeEntries").length, 0);

  f.actor("owner");
  assert.ok(await fantasy.seasonCup._handler(f.ctx, season));
  assert.equal((await viewChallenge(f)).selected.id, "gw2");
  assert.equal((await fantasy.bestGameweekSquad._handler(f.ctx, bestSquadArgs)).status, "ready");
  await saveChallenge(f, challengePicks());
  await f.run(fantasy.requestBestGameweekSquad, bestSquadArgs);
});

test("the weekly challenge uses the league's current gameweek and accepts only squad fields", async () => {
  const f = fixture();
  const args = JSON.parse(fantasy.saveGameweekChallenge.exportArgs()).value;
  assert.deepEqual(Object.keys(args).sort(), [
    "gameweekId",
    "picks",
    "seasonSlug",
  ]);
  assert.deepEqual(Object.keys(args.picks.fieldType.value.value).sort(), [
    "isCaptain",
    "isStarter",
    "isViceCaptain",
    "playerId",
    "rosterSlot",
  ]);
  const league = () =>
    fantasy.overview._handler(f.ctx, { seasonSlug: "test-season" });
  assert.equal(
    (await viewChallenge(f)).selected.deadlineAt,
    (await league()).currentGameweek.deadlineAt,
  );
  await f.ctx.db.patch("gw2", { deadlineAt: undefined, startsAt: undefined });
  assert.equal(
    (await viewChallenge(f)).selected.id,
    (await league()).currentGameweek.id,
  );
  assert.equal((await viewChallenge(f)).selected.deadlineAt, null);
  await f.save();
  await saveChallenge(f, challengePicks());
  assert.equal((await viewChallenge(f)).entry.onTime, true);
});

test("the weekly challenge starts blank, supports complete squad changes and works without a league team", async () => {
  const f = fixture();
  await f.ctx.db.patch("other", { role: "admin" });
  const originalTeam = f.get("team");
  const originalPicks = f.rows("fantasySquadPicks");
  f.actor("other");
  assert.equal((await viewChallenge(f)).selected.id, "gw2");
  assert.equal((await viewChallenge(f)).entry, null);
  assert.equal((await viewChallenge(f, "gw3")).selected.id, "gw2");

  const original = await saveChallenge(f, challengePicks());
  const replaced = await saveChallenge(f, challengePicks(12));
  assert.equal(replaced.id, original.id);
  assert.equal(f.rows("fantasyChallengeEntries").length, 1);
  const current = (await viewChallenge(f)).entry;
  assert.equal(current.budget, 100);
  assert.equal(current.cost, 60);
  assert.deepEqual(
    current.picks.map((pick) => pick.playerId),
    challengePicks(12).map((pick) => pick.playerId),
  );
  assert.deepEqual(f.get("team"), originalTeam);
  assert.deepEqual(f.rows("fantasySquadPicks"), originalPicks);
  assert.equal(f.rows("fantasyTransfers").length, 0);
  assert.equal(f.rows("fantasyTeamGameweekStates").length, 0);
  assert.equal(f.rows("fantasyTeams").length, 1);

  f.actor("owner");
  assert.equal((await viewChallenge(f)).entry, null);
  f.actor("other");
  now = f.get("gw2").deadlineAt;
  assert.equal((await viewChallenge(f, "gw2")).selected.editable, false);
  await assert.rejects(
    saveChallenge(f, challengePicks()),
    /league.challenge.deadlinePassed/,
  );
  assert.equal((await viewChallenge(f)).selected.id, "gw3");
  assert.equal((await viewChallenge(f)).entry, null);
  await saveChallenge(f, challengePicks(), "gw3");
  assert.deepEqual((await viewChallenge(f, "gw2")).entry, current);
  assert.equal(f.rows("fantasyChallengeEntries").length, 2);
});

test("challenge squads enforce budget, positions, club quota, leadership and season", async () => {
  const f = fixture();
  const picks = challengePicks();
  await assert.rejects(saveChallenge(f, picks.slice(0, -1)));
  await assert.rejects(
    saveChallenge(
      f,
      picks.map((pick, i) =>
        i === 1 ? { ...pick, playerId: picks[0].playerId } : pick,
      ),
    ),
    /twice/,
  );
  const wrongPositions = clone(picks);
  [wrongPositions[4].playerId, wrongPositions[5].playerId] = [
    wrongPositions[5].playerId,
    wrongPositions[4].playerId,
  ];
  await assert.rejects(saveChallenge(f, wrongPositions));
  await assert.rejects(
    saveChallenge(
      f,
      picks.map((pick) => ({ ...pick, isCaptain: pick.rosterSlot === 10 })),
    ),
  );

  await f.ctx.db.patch("p2", { price: 45.1 });
  await assert.rejects(saveChallenge(f, picks), /team.builder.budgetExceeded/);
  await f.ctx.db.patch("p2", { price: 45 });
  const exactBudget = await saveChallenge(f, picks);
  assert.equal(f.get(exactBudget.id).cost, 100);
  await f.ctx.db.patch("p2", { clubId: "club1" });
  await assert.rejects(saveChallenge(f, picks), /Maximum 3 players/);
  await f.ctx.db.patch("p2", { clubId: "club0", seasonId: "other-season" });
  await assert.rejects(saveChallenge(f, picks), /another season/);
  await f.ctx.db.patch("p2", { seasonId: "season", status: "left" });
  await assert.rejects(
    saveChallenge(f, picks),
    /league.challenge.playerUnavailable/,
  );
  await f.ctx.db.patch("season", { status: "completed" });
  await assert.rejects(
    saveChallenge(f, picks),
    /league.challenge.deadlinePassed/,
  );
  assert.equal(f.rows("fantasyChallengeEntries").length, 1);
  assert.equal(f.get(exactBudget.id).picks[0].playerId, "p2");
});

test("completed challenge rankings persist normal points, ties and match corrections", async () => {
  const f = fixture();
  await f.ctx.db.patch("other", { role: "admin" });
  await f.ctx.db.insert("users", { clerkId: "third", name: "Cora Third", role: "admin" });
  const picks = challengePicks();
  [picks[4].playerId, picks[9].playerId] = [
    picks[9].playerId,
    picks[4].playerId,
  ];
  const ownerEntry = await saveChallenge(f, picks);
  await f.play("tripleCaptain");
  f.actor("other");
  const otherEntry = await saveChallenge(f, picks);
  f.actor("third");
  const thirdEntry = await saveChallenge(f, challengePicks(12));
  const firstKickoff = f.get("gw2").startsAt;
  const first = await addCalendarFixture(f, firstKickoff);
  const second = await addCalendarFixture(f, firstKickoff + HOUR);
  now = firstKickoff + 2 * HOUR;
  f.actor("owner");
  const firstSheet = {
    fixtureId: first,
    gameweekId: "gw2",
    scheduledAt: firstKickoff,
    status: "completed",
    homeScore: 2,
    awayScore: 1,
    rows: [
      { ...appearanceRow("p3", "home"), goals: 1 },
      { ...appearanceRow("p6", "away"), goals: 1 },
    ],
  };
  await f.run(fantasy.saveAdminFixtureSheet, firstSheet);
  assert.deepEqual((await viewChallenge(f, "gw2")).standings, []);
  await f.run(fantasy.saveAdminFixtureSheet, {
    ...firstSheet,
    fixtureId: second,
    scheduledAt: firstKickoff + HOUR,
    homeScore: 1,
    awayScore: 0,
    rows: [{ ...appearanceRow("p1", "home"), goals: 1 }],
  });
  const finished = await viewChallenge(f, "gw2");
  const playerPoints = (playerId) =>
    f
      .rows("fantasyPlayerGameweekStats")
      .find((row) => row.playerId === playerId && row.gameweekId === "gw2")
      ?.points ?? 0;
  assert.equal(finished.selected.completed, true);
  const expected = playerPoints("p3") * 2 + playerPoints("p6") / 2;
  assert.ok(expected > 0);
  assert.ok(playerPoints("p1") > 0);
  const ranks = new Map(
    finished.standings.map(({ id, place, points, isMine }) => [
      id,
      { place, points, isMine },
    ]),
  );
  assert.deepEqual(ranks.get(ownerEntry.id), {
    place: 1,
    points: expected,
    isMine: true,
  });
  assert.deepEqual(ranks.get(otherEntry.id), {
    place: 1,
    points: expected,
    isMine: false,
  });
  assert.deepEqual(ranks.get(thirdEntry.id), {
    place: 3,
    points: 0,
    isMine: false,
  });
  const resultIds = new Set(
    f.rows("fantasyChallengeResults").map(({ _id }) => _id),
  );
  await f.run(fantasy.saveAdminFixtureSheet, {
    ...firstSheet,
    homeScore: 5,
    rows: [...firstSheet.rows, { ...appearanceRow("p14", "home"), goals: 4 }],
  });
  const corrected = await viewChallenge(f, "gw2");
  assert.equal(
    corrected.standings.find((row) => row.id === thirdEntry.id).points,
    playerPoints("p14") * 2,
  );
  assert.equal(
    corrected.standings.find((row) => row.id === thirdEntry.id).place,
    1,
  );
  assert.equal(
    corrected.standings.find((row) => row.id === ownerEntry.id).place,
    2,
  );
  assert.deepEqual(
    new Set(f.rows("fantasyChallengeResults").map(({ _id }) => _id)),
    resultIds,
  );
  assert.equal((await viewChallenge(f)).entry, null);
});

test("an earlier kickoff excludes entries saved after the revised challenge deadline", async () => {
  const f = fixture();
  await f.ctx.db.patch("other", { role: "admin" });
  now = BASE - 2 * HOUR;
  const { id: eligibleEntry } = await saveChallenge(f, challengePicks());
  now = BASE;
  f.actor("other");
  await saveChallenge(f, challengePicks());
  const match = await addCalendarFixture(f, BASE + DAY);
  f.actor("owner");
  await f.run(fantasy.saveAdminFixtureSheet, {
    fixtureId: match,
    gameweekId: "gw2",
    scheduledAt: BASE - HALF_HOUR,
    status: "completed",
    homeScore: 1,
    awayScore: 0,
    rows: [{ ...appearanceRow("p2", "home"), goals: 1 }],
  });
  f.actor("other");
  const view = await viewChallenge(f, "gw2");
  assert.equal(view.entry.onTime, false);
  assert.equal(view.standings.length, 1);
  assert.equal(view.standings[0].id, eligibleEntry);
  assert.equal(view.standings[0].place, 1);
});

test("calendar deadline follows the earliest active fixture, always one hour before kickoff", async () => {
  const f = fixture();
  const first = await addCalendarFixture(f, BASE + DAY);
  await addCalendarFixture(f, BASE + 2 * DAY);
  await addCalendarFixture(f, BASE + HOUR, "postponed");
  await addCalendarFixture(f, BASE + 2 * HOUR, "cancelled");

  await scheduling.syncGameweekScheduleFromFixtures(f.ctx, f.get("gw2"), now);
  assert.equal(f.get("gw2").startsAt, BASE + DAY);
  assert.equal(f.get("gw2").deadlineAt, BASE + DAY - HOUR);

  await f.ctx.db.patch(first, { scheduledAt: BASE + 3 * DAY });
  await scheduling.syncGameweekScheduleFromFixtures(f.ctx, f.get("gw2"), now);
  assert.equal(f.get("gw2").startsAt, BASE + 2 * DAY);
  assert.equal(f.get("gw2").deadlineAt, BASE + 2 * DAY - HOUR);
  const reminders = f.rows("pushNotificationSchedules");
  const activeReminders = reminders.filter((row) => row.status === "scheduled");
  assert.ok(activeReminders.length > 0);
  assert.ok(activeReminders.every((row) => row.deadlineAt === f.get("gw2").deadlineAt));
  await scheduling.syncGameweekScheduleFromFixtures(f.ctx, f.get("gw2"), now);
  assert.deepEqual(f.rows("pushNotificationSchedules"), reminders);
});

test("saving an earlier live match immediately makes the gameweek live and freezes eligible squads", async () => {
  const f = fixture();
  now = BASE - 3 * HOUR;
  await f.play("tripleCaptain");
  now = BASE;
  const first = await addCalendarFixture(f, BASE + DAY);
  await addCalendarFixture(f, BASE + DAY + HOUR);
  await f.ctx.db.patch("p1", {
    status: "injured",
    statusDetails: { messageEn: "Knee injury", updatedAt: BASE - DAY },
  });

  const result = await f.run(fantasy.saveAdminFixtureSheet, {
    fixtureId: first,
    gameweekId: "gw2",
    scheduledAt: BASE - HOUR,
    status: "live",
    homeScore: 0,
    awayScore: 0,
    rows: [appearanceRow("p1", "home")],
  });
  assert.equal(f.get("gw2").startsAt, BASE - HOUR);
  assert.equal(f.get("gw2").deadlineAt, BASE - 2 * HOUR);
  assert.equal(f.get("gw2").status, "live");
  assert.equal(result.refresh.skippedBeforeDeadline, undefined);
  assert.equal(result.refresh.scoring.restoredPlayerAvailability, 1);
  assert.equal(result.refresh.priceChanges.skippedGameweekIncomplete, true);
  assert.ok(!f.jobs.some(({ name }) => name === "teamOfGameweek:calculate"));
  assert.ok(!f.reads.includes("fantasyPlayerGameweekStats:by_season"));
  assert.equal(f.get("p1").status, "active");
  assert.equal(f.get("p1").statusDetails, undefined);
  const snapshots = f.rows("fantasyGameweekSquadPicks");
  assert.equal(snapshots.length, 12);
  assert.ok(snapshots.every((row) => row.gameweekId === "gw2"));
  assert.ok(snapshots.every((row) => row.captainBonusMultiplier === 2));
  assert.equal(f.get("team").freeTransfers, 2);
  assert.equal(f.get("season").currentGameweekId, "gw3");
  await f.rollover();
  assert.equal(f.rows("fantasyGameweekSquadPicks").length, 12);
  assert.equal(f.get("team").freeTransfers, 2);
});

test("saving the last match reuses fixture history and totals while applying statuses and deductions", async () => {
  const f = fixture();
  await f.ctx.db.insert("fantasyPointDeductions", {
    seasonId: "season",
    fantasyTeamId: "team",
    points: 2,
  });
  await f.ctx.db.insert("fantasyTeamGameweekScores", {
    seasonId: "season",
    gameweekId: "removed-week",
    fantasyTeamId: "team",
    points: 5,
    participated: true,
  });
  const kickoff = f.get("gw2").startsAt;
  const fixtureId = await addCalendarFixture(f, kickoff);
  await f.ctx.db.patch("gw3", { status: "upcoming" });
  const future = await addCalendarFixture(f, f.get("gw3").startsAt);
  await f.ctx.db.patch(future, { gameweekId: "gw3" });
  now = kickoff + HOUR;
  const result = await f.run(fantasy.saveAdminFixtureSheet, {
    fixtureId,
    gameweekId: "gw2",
    status: "completed",
    homeScore: 0,
    awayScore: 1,
    rows: [
      { ...appearanceRow("p1", "home"), redCards: 1 },
      { ...appearanceRow("p4", "away"), goals: 1 },
    ],
  });
  assert.equal(result.refresh.completion.completed, true);
  assert.equal(result.refresh.priceChanges.skippedGameweekIncomplete, false);
  assert.equal(f.get("gw2").status, "completed");
  const squadJobs = f.jobs.filter(({ name }) => name === "teamOfGameweek:calculate");
  assert.equal(squadJobs.length, 1);
  assert.equal(squadJobs[0].delay, 0);
  assert.equal(f.get(squadJobs[0].args.squadId).gameweekId, "gw2");
  assert.deepEqual(f.get("p1").activeSuspensionGameweekNumbers, [3]);
  assert.equal(f.get("p2").status, "unknown");
  const gameweekScore = f
    .rows("fantasyTeamGameweekScores")
    .find((score) => score.gameweekId === "gw2");
  assert.equal(
    gameweekScore.totalPointsAfterGameweek,
    100 + gameweekScore.points,
  );
  assert.equal(f.get("team").totalPoints, 100 + gameweekScore.points + 5 - 2);
  assert.equal(
    f.reads.filter((query) => query === "fantasyFixtureLineups:by_season")
      .length,
    1,
  );
  assert.equal(
    f.reads.filter((query) => query === "fantasyFixtureEvents:by_season")
      .length,
    1,
  );
  assert.equal(
    f.reads.filter((query) => query === "fantasyTeamGameweekScores:by_team")
      .length,
    0,
  );
});

test("the final fixture queues a stored team of the gameweek and the statistics query never starts it", async () => {
  const f = fixture();
  const kickoff = f.get("gw2").startsAt;
  const first = await addCalendarFixture(f, kickoff);
  const last = await addCalendarFixture(f, kickoff + HOUR);
  now = kickoff + 2 * HOUR;
  const sheet = {
    gameweekId: "gw2",
    status: "completed",
    homeScore: 0,
    awayScore: 1,
    rows: [{ ...appearanceRow("p4", "away"), goals: 1 }],
  };
  const calculations = () =>
    f.jobs.filter(({ name }) => name === "teamOfGameweek:calculate");
  await f.run(fantasy.saveAdminFixtureSheet, { ...sheet, fixtureId: first });
  assert.equal(calculations().length, 0);
  await f.run(fantasy.saveAdminFixtureSheet, { ...sheet, fixtureId: last });
  const [job] = calculations();
  assert.equal(calculations().length, 1);
  const args = { seasonSlug: "test-season", gameweekId: "gw2" };
  assert.equal(
    (await fantasy.bestGameweekSquad._handler(f.ctx, args)).status,
    "pending",
  );
  assert.equal(calculations().length, 1);
  await bestSquad.calculate._handler(
    {
      runQuery: (_fn, args) => bestSquad.calculationInput._handler(f.ctx, args),
      runMutation: (_fn, args) => bestSquad.publish._handler(f.ctx, args),
    },
    job.args,
  );
  const ready = await fantasy.bestGameweekSquad._handler(f.ctx, args);
  assert.equal(ready.status, "ready");
  assert.equal(ready.squad.picks.length, 12);
  assert.deepEqual(f.get(job.args.squadId).result, ready.squad);
  assert.equal(calculations().length, 1);
});

test("saving a future reschedule updates the deadline without prematurely locking squads", async () => {
  const f = fixture();
  const first = await addCalendarFixture(f, BASE + DAY);
  await addCalendarFixture(f, BASE + 3 * DAY);
  await f.ctx.db.patch("p1", { status: "doubtful", statusUpdatedAt: BASE - DAY });
  const result = await f.run(fantasy.saveAdminFixtureSheet, {
    fixtureId: first,
    gameweekId: "gw2",
    scheduledAt: BASE + 2 * DAY,
    status: "scheduled",
    rows: [appearanceRow("p1", "home")],
  });
  assert.equal(f.get("gw2").deadlineAt, BASE + 2 * DAY - HOUR);
  assert.equal(f.get("gw2").status, "open");
  assert.equal(result.refresh.skippedBeforeDeadline, true);
  assert.equal(f.get("p1").status, "doubtful");
  assert.equal(f.rows("fantasyGameweekSquadPicks").length, 0);
  assert.equal(f.get("team").freeTransfers, 1);
});

test("match reports restore older unavailability and preserve newer injuries and card bans", async () => {
  const f = fixture();
  const first = await addCalendarFixture(f, BASE - HOUR);
  const next = await addCalendarFixture(f, BASE + DAY);
  await f.ctx.db.patch(next, { gameweekId: "gw3" });

  await f.ctx.db.patch("p1", {
    status: "unavailable",
    statusUpdatedAt: BASE - DAY,
    updatedAt: BASE,
  });
  await f.run(fantasy.updatePlayerStatus, {
    seasonSlug: "test-season",
    playerName: "Player 2",
    status: "injured",
  });
  await f.ctx.db.patch("p3", { status: "left", statusUpdatedAt: BASE - DAY });
  await f.ctx.db.patch("p4", { status: "suspended", statusUpdatedAt: BASE - DAY });
  await f.ctx.db.patch("p5", { status: "injured", statusUpdatedAt: BASE - DAY });

  const result = await f.run(fantasy.saveAdminFixtureSheet, {
    fixtureId: first,
    gameweekId: "gw2",
    status: "completed",
    homeScore: 0,
    awayScore: 0,
    rows: [
      appearanceRow("p1", "home"),
      appearanceRow("p2", "home"),
      appearanceRow("p3", "home"),
    ],
  });
  assert.equal(result.refresh.scoring.restoredPlayerAvailability, 1);
  assert.equal(f.get("p1").status, "active");
  assert.equal(f.get("p2").status, "injured");
  assert.equal(f.get("p3").status, "left");

  const card = await f.run(fantasy.upsertFixtureEvent, {
    fixtureId: first,
    playerId: "p4",
    side: "away",
    type: "red_card",
  });
  assert.equal(card.refresh.scoring.restoredPlayerAvailability, 1);
  assert.equal(f.get("p4").status, "active");
  assert.deepEqual(f.get("p4").activeSuspensionGameweekNumbers, [3]);
  assert.equal(f.get("p5").status, "injured");

  const rescored = await f.run(fantasy.recalculateGameweekScores, {
    gameweekNumber: 2,
    seasonSlug: "test-season",
  });
  assert.equal(rescored.restoredPlayerAvailability, 0);
  assert.equal(f.get("p2").status, "injured");
  assert.deepEqual(f.get("p4").activeSuspensionGameweekNumbers, [3]);
});

test("the cup draw at a deadline uses only teams with a full eligible squad", async () => {
  const f = fixture();
  const firstCupWeek = f.get("gw19");
  now = firstCupWeek.deadlineAt;
  for (const week of f.rows("fantasyGameweeks").filter((week) => week.number < 19)) {
    await f.ctx.db.patch(week._id, { status: "completed" });
  }
  const team = f.get("team");
  const picks = f.rows("fantasySquadPicks");
  const eligible = [team._id];
  for (const [label, pickCount, late] of [
    ["Second", 12, false], ["Third", 12, false], ["Fourth", 12, false],
    ["Partial", 11, false], ["Late", 12, true],
  ]) {
    const { _id, _creationTime, ...fields } = team;
    const teamId = await f.ctx.db.insert("fantasyTeams", {
      ...fields,
      name: label,
      userId: label,
      createdAt: late ? now + 1 : team.createdAt,
    });
    for (const pick of picks.slice(0, pickCount)) {
      const { _id, _creationTime, ...fields } = pick;
      await f.ctx.db.insert("fantasySquadPicks", { ...fields, fantasyTeamId: teamId });
    }
    if (pickCount === 12 && !late) eligible.push(teamId);
  }

  await f.rollover();
  const [cup] = f.rows("fantasySeasonCups");
  assert.deepEqual(cup.gameweekIds, ["gw19", "gw20"]);
  assert.deepEqual(new Set(cup.seeds), new Set(eligible));
  await f.rollover();
  assert.deepEqual(f.rows("fantasySeasonCups"), [cup]);
});

test("fixture upsert also synchronizes its gameweek deadline and live state", async () => {
  const f = fixture();
  const first = await addCalendarFixture(f, BASE + DAY);
  await f.run(fantasy.upsertFixture, {
    seasonSlug: "test-season",
    gameweekNumber: 2,
    externalId: f.get(first).externalId,
    homeClubName: "Club 0",
    awayClubName: "Club 1",
    scheduledAt: BASE - HOUR,
    status: "live",
    homeScore: 0,
    awayScore: 0,
  });
  assert.equal(f.get(first).scheduledAt, BASE - HOUR);
  assert.equal(f.get("gw2").deadlineAt, BASE - 2 * HOUR);
  assert.equal(f.get("gw2").status, "live");
  assert.equal(f.rows("fantasyGameweekSquadPicks").length, 12);
});

test("automatic fixture processing repairs gameweeks for matches already marked live", async () => {
  const f = fixture();
  await addCalendarFixture(f, BASE - HOUR, "live");
  const result = await f.run(fantasy.processStartedFixturesNow, {
    seasonSlug: "test-season",
  });
  assert.equal(result.updatedFixtures, 0);
  assert.equal(result.updatedGameweeks, 1);
  assert.equal(f.get("gw2").status, "live");
  assert.equal(f.get("gw2").deadlineAt, BASE - 2 * HOUR);
  assert.equal(f.rows("fantasyGameweekSquadPicks").length, 12);
  assert.equal(f.get("team").freeTransfers, 2);
  await f.run(fantasy.processStartedFixturesNow, { seasonSlug: "test-season" });
  assert.equal(f.get("team").freeTransfers, 2);
});

test("automatic fixture processing also freezes squads when a scheduled match starts", async () => {
  const f = fixture();
  const first = await addCalendarFixture(f, BASE - HOUR);
  const result = await f.run(fantasy.processStartedFixturesNow, {
    seasonSlug: "test-season",
  });
  assert.equal(result.updatedFixtures, 1);
  assert.equal(result.updatedGameweeks, 1);
  assert.equal(f.get(first).status, "live");
  assert.equal(f.get("gw2").deadlineAt, BASE - 2 * HOUR);
  assert.equal(f.rows("fantasyGameweekSquadPicks").length, 12);
});

test("an explicitly live match closes a stale future deadline even when its kickoff date is wrong", async () => {
  const f = fixture();
  await addCalendarFixture(f, BASE + DAY, "live");
  await f.rollover();
  assert.equal(f.get("gw2").status, "live");
  assert.equal(f.get("gw2").deadlineAt, now);
  assert.equal(f.rows("fantasyGameweekSquadPicks").length, 12);
});

test("deadline processing makes a scheduled gameweek live exactly one hour before kickoff", async () => {
  const f = fixture();
  const first = await addCalendarFixture(f, BASE + 2 * HOUR);
  await f.rollover();
  assert.equal(f.get("gw2").status, "open");
  assert.equal(f.get("gw2").deadlineAt, BASE + HOUR);
  now = BASE + HOUR - 1;
  await f.rollover();
  assert.equal(f.get("gw2").status, "open");
  now = BASE + HOUR;
  await f.rollover();
  assert.equal(f.get("gw2").status, "live");
  assert.equal(f.get(first).status, "scheduled");
  assert.equal(f.rows("fantasyGameweekSquadPicks").length, 12);
});

test("an earlier reschedule snapshots the Free Hit lineup before restoring the original squad", async () => {
  const f = fixture();
  now = BASE - 3 * HOUR;
  await f.play("freeHit");
  await f.save({ 2: "p14" });
  now = BASE;
  await addCalendarFixture(f, BASE - HOUR, "live");
  await f.rollover();
  assert.equal(
    f.rows("fantasyGameweekSquadPicks").find((row) => row.rosterSlot === 2).playerId,
    "p14",
  );
  assert.equal(f.rows("fantasySquadPicks").find((row) => row.rosterSlot === 2).playerId, "p2");
  assert.equal(f.get("team").freeTransfers, 2);
  await f.rollover();
  assert.equal(f.get("team").freeTransfers, 2);
});

test("a manually locked round does not reopen when its first match moves later", async () => {
  const f = fixture();
  await f.ctx.db.patch("gw2", { status: "locked" });
  const deadline = f.get("gw2").deadlineAt;
  await addCalendarFixture(f, BASE + 2 * DAY);
  await scheduling.syncGameweekScheduleFromFixtures(f.ctx, f.get("gw2"), now);
  assert.equal(f.get("gw2").deadlineAt, deadline);
  assert.equal(f.get("gw2").status, "locked");
});

test("deadline cron repairs a stale gameweek even outside the fixture auto-live lookback", async () => {
  const f = fixture();
  for (const pick of f.rows("fantasySquadPicks")) {
    await f.ctx.db.patch(pick._id, { updatedAt: BASE - 2 * DAY });
  }
  await addCalendarFixture(f, BASE - DAY, "live");
  await f.rollover();
  assert.equal(f.get("gw2").deadlineAt, BASE - DAY - HOUR);
  assert.equal(f.get("gw2").status, "live");
  assert.equal(f.rows("fantasyGameweekSquadPicks").length, 12);
});

test("moving a started round later never reopens its deadline or replaces its frozen squad", async () => {
  const f = fixture();
  const first = await addCalendarFixture(f, BASE - HOUR, "live");
  await f.rollover();
  const deadline = f.get("gw2").deadlineAt;
  const snapshots = f.rows("fantasyGameweekSquadPicks");
  await f.ctx.db.patch(first, { scheduledAt: BASE + DAY, status: "scheduled" });
  await f.ctx.db.patch("pick2", { playerId: "p14", updatedAt: now });
  await f.rollover();
  assert.equal(f.get("gw2").deadlineAt, deadline);
  assert.equal(f.get("gw2").status, "live");
  assert.deepEqual(f.rows("fantasyGameweekSquadPicks"), snapshots);
  assert.equal(f.get("team").freeTransfers, 2);
});

test("switching to an hour deadline never backdates a previously locked half-hour round", async () => {
  const f = fixture();
  await addCalendarFixture(f, BASE - HOUR, "live");
  const oldDeadline = BASE - HOUR - HALF_HOUR;
  await f.ctx.db.patch("gw2", {
    startsAt: BASE - HOUR,
    deadlineAt: oldDeadline,
    status: "live",
    freeTransfersGrantedAt: oldDeadline,
  });
  await f.ctx.db.patch("team", { createdAt: oldDeadline - 1 });
  await fantasy.testing.ensureGameweekSquadSnapshots(f.ctx, f.get("season"), f.get("gw2"), now);
  const snapshots = f.rows("fantasyGameweekSquadPicks");
  await f.rollover();
  assert.equal(f.get("gw2").deadlineAt, oldDeadline);
  assert.deepEqual(f.rows("fantasyGameweekSquadPicks"), snapshots);
  const scoring = await fantasy.testing.recalculateGameweekScoresInternal(
    f.ctx, f.get("season"), f.get("gw2"), now,
  );
  assert.equal(scoring.participatedTeams, 1);
});

test("earlier reschedules never invent a historical snapshot from picks saved after the new cutoff", async () => {
  const f = fixture();
  await addCalendarFixture(f, BASE - HOUR, "live");
  await f.ctx.db.patch("pick2", { updatedAt: BASE });
  await f.rollover();
  assert.equal(f.get("gw2").status, "live");
  assert.equal(f.rows("fantasyGameweekSquadPicks").length, 0);
  assert.equal(f.get("team").freeTransfers, 1);
});

test("completed rounds keep their historical deadline despite later fixture corrections", async () => {
  const f = fixture();
  await f.ctx.db.patch("gw2", { status: "completed" });
  const before = f.get("gw2");
  await addCalendarFixture(f, BASE - HOUR, "completed");
  await scheduling.syncGameweekScheduleFromFixtures(f.ctx, f.get("gw2"), now);
  assert.deepEqual(f.get("gw2"), before);
});
