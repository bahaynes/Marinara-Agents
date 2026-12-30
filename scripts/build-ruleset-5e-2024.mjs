#!/usr/bin/env node

// Builder for `packages/ruleset-5e-2024/ruleset.json`.
// Adapts the 2014 sheet and combat mechanics to 2024 standards:
// - 13 classes (adding level_artificer and hit_dice_d8 sum)
// - 2024 Level 1 half-casters (Paladin, Ranger, Artificer) with ceil(L/2) progression
// - 2024 Exhaustion (-2 to d20 tests and -5 ft speed per level)
// - 2024 Alert (+PB to initiative)
// - 2024 Potions as bonus actions
// - 2024 Weapon Masteries
// - Campaign layers: core_2024_only, no_setting_books, low_magic

import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "..");
const templatePath = join(repoRoot, "packages/ruleset-5e-2014/ruleset.json");
const outputPath = join(repoRoot, "packages/ruleset-5e-2024/ruleset.json");

/** Takes the spells the catalog does not hold out of what a condition forbids: validate-catalog.mjs refuses such names. */
function dropMissingForbiddenSpells(doc, spellIds) {
  for (const { forbids } of doc.combat?.conditions ?? []) {
    if (!forbids?.entries) continue;
    forbids.entries = forbids.entries.filter((ref) => !ref.startsWith("spells/") || spellIds.has(ref.slice(7)));
  }
}

async function main() {
  console.log("Reading template from", templatePath);
  const raw = await readFile(templatePath, "utf8");
  const doc = JSON.parse(raw);

  // 1. Identity & Metadata
  doc.id = "5e-2024";
  doc.name = "5e (2024 Edition)";
  doc.version = 1;
  doc.edition = "2024 Revised 5th Edition Rules";
  doc.coverage.summary =
    "2024 revised rules: checks, saves, 13 classes with Artificer, Level-1 half-casters, 2024 species and backgrounds, Origin Feats, Weapon Masteries, 2024 Exhaustion, and 2024 combat.";

  // 2. Add Artificer to Sheet Fields
  const classLevelsSection = doc.sheet.fields.find((f) => f.id === "level_wizard");
  const artificerField = {
    id: "level_artificer",
    label: "Artificer level",
    type: "number",
    default: 0,
    min: 0,
    max: 20,
  };
  const wizardIdx = doc.sheet.fields.findIndex((f) => f.id === "level_wizard");
  if (wizardIdx !== -1 && !doc.sheet.fields.some((f) => f.id === "level_artificer")) {
    doc.sheet.fields.splice(wizardIdx + 1, 0, artificerField);
  }

  // 3-4. The Artificer as a 13th class wherever the twelve are listed.
  await addArtificerClass(doc);

  // 1.0.5's fixes, made here so a rebuild keeps them. The 2014 Detect Poison and Disease sees through
  // its potion-of-poison fake, which the 2024 catalogs do not make a fake (install refuses it), and
  // 2014's ritualNeeds feature requirements go: 2024 lets every prepared caster cast rituals.
  for (const way of doc.items?.revealsFakes ?? []) {
    if (way.id === "detect_poison_and_disease") delete way.items;
  }
  delete doc.sheet.lists.find((l) => l.id === "spells").ritualNeeds;

  // Room for a whole feat pasted from D&D Beyond; the 2014 template stops at 800.
  for (const id of ["features", "eldritch", "pact"]) {
    doc.sheet.lists.find((list) => list.id === id).columns.find((column) => column.id === "text").maxLength = 4000;
  }

  // 5. Update Caster Level & Multiclassing
  // 2024 Half Casters (Paladin, Ranger, Artificer) gain spellcasting at L1 and round UP:
  // Step table: [[1, 1], [3, 2], [5, 3], [7, 4], [9, 5], [11, 6], [13, 7], [15, 8], [17, 9], [19, 10]]
  const halfCasterSteps = [
    [1, 1],
    [3, 2],
    [5, 3],
    [7, 4],
    [9, 5],
    [11, 6],
    [13, 7],
    [15, 8],
    [17, 9],
    [19, 10],
  ];

  const paladinOwn = doc.sheet.derived.find((d) => d.id === "paladin_own");
  if (paladinOwn) paladinOwn.table = halfCasterSteps;

  const rangerOwn = doc.sheet.derived.find((d) => d.id === "ranger_own");
  if (rangerOwn) rangerOwn.table = halfCasterSteps;

  const casterPaladin = doc.sheet.derived.find((d) => d.id === "caster_paladin");
  if (casterPaladin) casterPaladin.round = "up";

  const casterRanger = doc.sheet.derived.find((d) => d.id === "caster_ranger");
  if (casterRanger) casterRanger.round = "up";

  // Add artificer caster entries in topological order (before caster_multi and caster_level)
  if (!doc.sheet.derived.some((d) => d.id === "caster_artificer")) {
    const idxMulti = doc.sheet.derived.findIndex((d) => d.id === "caster_multi");
    const casterArtificer = {
      id: "caster_artificer",
      label: "Artificer caster levels",
      op: "scale",
      of: { field: "level_artificer" },
      multiplier: 0.5,
      round: "up",
      hideWhen: {
        field: "unarmored_defense",
        in: ["none", "con", "wis", "mage_armor"],
      },
    };
    if (idxMulti !== -1) {
      doc.sheet.derived.splice(idxMulti, 0, casterArtificer);
    } else {
      doc.sheet.derived.push(casterArtificer);
    }
  }

  const casterMulti = doc.sheet.derived.find((d) => d.id === "caster_multi");
  if (casterMulti && Array.isArray(casterMulti.of)) {
    if (!casterMulti.of.some((s) => s.derived === "caster_artificer")) {
      casterMulti.of.push({ derived: "caster_artificer" });
    }
  }

  if (!doc.sheet.derived.some((d) => d.id === "artificer_own")) {
    const idxLevel = doc.sheet.derived.findIndex((d) => d.id === "caster_level");
    const artificerOwn = {
      id: "artificer_own",
      label: "Artificer's own caster level",
      op: "stepTable",
      from: { field: "level_artificer" },
      table: halfCasterSteps,
      hideWhen: {
        field: "unarmored_defense",
        in: ["none", "con", "wis", "mage_armor"],
      },
    };
    if (idxLevel !== -1) {
      doc.sheet.derived.splice(idxLevel, 0, artificerOwn);
    } else {
      doc.sheet.derived.push(artificerOwn);
    }
  }

  const casterLevel = doc.sheet.derived.find((d) => d.id === "caster_level");
  if (casterLevel && Array.isArray(casterLevel.of)) {
    if (!casterLevel.of.some((s) => s.derived === "artificer_own")) {
      casterLevel.of.push({ derived: "artificer_own" });
    }
  }

  // 5b. 2024 Reliable Talent: Rogue Level 7 (down from Level 11 in 2014)
  const reliableTalent = doc.sheet.derived.find((d) => d.id === "reliable_talent");
  if (reliableTalent) {
    reliableTalent.table = [
      [0, 0],
      [7, 1],
    ];
  }

  // 5c. Silver Tongue (College of Eloquence Bard Level 3+: minimum 10 on Deception and Persuasion)
  if (!doc.sheet.derived.some((d) => d.id === "subclass_eloquence")) {
    doc.sheet.derived.push({
      id: "subclass_eloquence",
      label: "College of Eloquence (subclass)",
      op: "wordsTable",
      from: { field: "subclass" },
      table: { eloquence: 1 },
      default: 0,
      section: "identity",
      hideWhen: { field: "level_bard", equals: 0 },
    });
  }
  if (!doc.sheet.derived.some((d) => d.id === "bard_3rd")) {
    doc.sheet.derived.push({
      id: "bard_3rd",
      label: "Bard 3rd level",
      op: "stepTable",
      from: { field: "level_bard" },
      table: [
        [0, 0],
        [3, 1],
      ],
      hideWhen: { field: "level_bard", equals: 0 },
    });
  }
  if (!doc.sheet.derived.some((d) => d.id === "silver_tongue")) {
    doc.sheet.derived.push({
      id: "silver_tongue",
      label: "Silver Tongue",
      op: "multiply",
      of: [{ derived: "subclass_eloquence" }, { derived: "bard_3rd" }],
      hideWhen: { field: "level_bard", equals: 0 },
    });
  }
  if (doc.combat?.levels && !doc.combat.levels.some((l) => l.derived === "silver_tongue")) {
    doc.combat.levels.push({
      derived: "silver_tongue",
      at: 1,
      checkFloor: {
        face: 10,
        skills: ["deception", "persuasion"],
      },
    });
  }

  // 6. Update 2024 Exhaustion Track
  if (doc.combat?.statusTracks) {
    const exhaustion = doc.combat.statusTracks.find((t) => t.id === "exhaustion");
    if (exhaustion) {
      exhaustion.max = 6;
      exhaustion.levels = [
        {
          level: 1,
          modifiers: [
            { to: "attacks", flat: -2 },
            { to: "saves", flat: -2 },
            { to: "checks", flat: -2 },
            { to: "speed", flat: -5 },
          ],
        },
        {
          level: 2,
          modifiers: [
            { to: "attacks", flat: -4 },
            { to: "saves", flat: -4 },
            { to: "checks", flat: -4 },
            { to: "speed", flat: -10 },
          ],
        },
        {
          level: 3,
          modifiers: [
            { to: "attacks", flat: -6 },
            { to: "saves", flat: -6 },
            { to: "checks", flat: -6 },
            { to: "speed", flat: -15 },
          ],
        },
        {
          level: 4,
          modifiers: [
            { to: "attacks", flat: -8 },
            { to: "saves", flat: -8 },
            { to: "checks", flat: -8 },
            { to: "speed", flat: -20 },
          ],
        },
        {
          level: 5,
          modifiers: [
            { to: "attacks", flat: -10 },
            { to: "saves", flat: -10 },
            { to: "checks", flat: -10 },
            { to: "speed", flat: -25 },
          ],
        },
        {
          level: 6,
          defeats: true,
        },
      ];
    }
  }

  // 7. Update 2024 Surprised condition (Disadvantage on Initiative)
  if (doc.combat?.conditions) {
    const surprised = doc.combat.conditions.find((c) => c.id === "surprised");
    if (surprised) {
      surprised.effects = [];
      surprised.modifiers = [{ to: "checks", mode: "disadvantage" }];
    }
  }

  // 8. Update Combat Budget Levels (including level_artificer)
  if (doc.combat?.threat?.budget?.level) {
    if (!doc.combat.threat.budget.level.includes("level_artificer")) {
      doc.combat.threat.budget.level.push("level_artificer");
    }
  }

  // 9. Clean legacy 2014 condition action hooks that name missing Open5e sub-spells
  if (doc.combat?.conditions) {
    for (const condition of doc.combat.conditions) {
      if (Array.isArray(condition.actions)) {
        delete condition.actions;
      }
      if (condition.behavior && condition.behavior.actions !== undefined) {
        delete condition.behavior.actions;
      }
    }
  }

  // The 2014 conditions also forbid spell variants (wish-heal and the like) the 2024 spell catalog does not have.
  const spells = JSON.parse(await readFile(join(dirname(outputPath), "catalogs/spells.json"), "utf8"));
  dropMissingForbiddenSpells(doc, new Set(spells.entries.map((entry) => entry.id)));

  // 10. Update Starting Gear for 2024 equipment
  doc.items.startingGear = [
    {
      id: "adventurer",
      label: "Adventurer Equipment",
      summary: "Standard 2024 starting gear.",
      group: "class",
      lines: [
        {
          item: "equipment/rations",
          count: 10,
        },
      ],
    },
  ];

  // 11. Update Weapon Catalog Filters (Add Mastery)
  const weaponsCat = doc.catalogs?.find((c) => c.id === "weapons");
  if (weaponsCat && !weaponsCat.filters?.some((f) => f.id === "mastery")) {
    weaponsCat.filters = weaponsCat.filters || [];
    weaponsCat.filters.push({
      id: "mastery",
      label: "Mastery",
      type: "text",
    });
  }

  // 11b. 2024 subclasses and feats. The 2014 builder takes every subclass and all its features, which
  // is right for SRD 5.1's one subclass a class and wrong for 2024's several: here a subclass is picked,
  // one for each class at 3rd level, and only the picked subclass's features are taken. Feats: a general
  // feat at each level the class's table gives one (the Ability Score Improvement feat is one of them).
  await patchSubclassesAndFeats(doc);

  // 12. Write output (compact JSON to stay within Engine 512 KiB limit)
  const json = JSON.stringify(doc);
  await writeFile(outputPath, json, "utf8");
  console.log(`\nSuccessfully generated ${outputPath} (${(Buffer.byteLength(json) / 1024).toFixed(1)} KiB)`);
}

const BUILDER_CLASSES = [
  "barbarian",
  "bard",
  "cleric",
  "druid",
  "fighter",
  "monk",
  "paladin",
  "ranger",
  "rogue",
  "sorcerer",
  "warlock",
  "wizard",
  "artificer",
];

/** The levels each class's own table gives a general feat, read from the 5etools class data's
 *  "Ability Score Improvement|<Class>|<source>|<level>" entries (XPHB first). */
async function featLevels() {
  const levels = {};
  for (const cls of BUILDER_CLASSES) {
    const own = await ownClass(cls);
    levels[cls] = (own?.classFeatures || [])
      .map((ref) => (typeof ref === "string" ? ref : ref.classFeature))
      .filter((ref) => ref?.startsWith("Ability Score Improvement|"))
      .map((ref) => Number(ref.split("|")[3]))
      .filter(Boolean);
  }
  return levels;
}

/** A class's 2024 entry in the 5etools data: the Player's Handbook's, or for the Artificer, Eberron's (EFA). */
async function ownClass(cls) {
  const config = JSON.parse(await readFile(join(repoRoot, "fork/config/5e-2024-sources.json"), "utf8"));
  const dataDir = process.env.FIVE_E_TOOLS_DATA_DIR || config.dataDir;
  const data = JSON.parse(await readFile(join(dataDir, `class/class-${cls}.json`), "utf8"));
  const classes = data.class || [];
  return classes.find((c) => c.source === "XPHB") ?? classes.find((c) => c.source === "EFA") ?? classes[0];
}

/** A 5etools per-level progression ([2, 2, ..., 3, ...] for levels 1-20) as a stepTable from level 0. */
function progressionTable(progression) {
  const table = [[0, 0]];
  progression.forEach((value, index) => {
    if (value !== table.at(-1)[1]) table.push([index + 1, value]);
  });
  return table;
}

/** The Artificer where the twelve classes are listed: the class enums, the level and hit-die sums,
 *  the levels step, the multiclass gates, cantrips known and spells prepared. Each per-class node is
 *  the Wizard's, renamed, since both multiclass on Intelligence 13; the counts are EFA's own tables. */
async function addArtificerClass(doc) {
  const { fields, derived } = doc.sheet;
  if (derived.some((d) => d.id === "mc_ok_artificer")) return;
  const byId = (id) => derived.find((d) => d.id === id);
  const insertAfter = (id, node) => derived.splice(derived.findIndex((d) => d.id === id) + 1, 0, node);
  const efa = await ownClass("artificer");

  for (const id of ["first_class", "second_class"]) {
    const field = fields.find((f) => f.id === id);
    field.values.push("artificer");
    if (field.valueLabels) field.valueLabels.artificer = "Artificer";
  }
  byId("hit_dice_d8").of.push({ field: "level_artificer" });
  const levels = doc.sheet.builder.steps.find((s) => s.id === "levels");
  levels.fields.splice(levels.fields.indexOf("level_other"), 0, "level_artificer");
  levels.shownWhen.level_artificer = { derived: "shows_level_artificer" };
  for (const total of doc.sheet.totals ?? []) {
    if (total.fields?.includes("level_wizard"))
      total.fields.splice(total.fields.indexOf("level_other"), 0, "level_artificer");
  }
  const spellClass = doc.sheet.lists.find((l) => l.id === "spells").columns.find((c) => c.id === "class");
  spellClass.values.push("artificer");
  if (spellClass.valueLabels) spellClass.valueLabels.artificer = "Artificer";

  // Every table over the classes: the Artificer reads as the Wizard does (Intelligence is its only
  // prerequisite), except in a table about the Wizard itself, where it is simply another class.
  for (const node of derived) {
    if (node.op !== "enumTable" || !(node.from?.field in { first_class: 1, second_class: 1 })) continue;
    if (!("wizard" in node.table) || "artificer" in node.table) continue;
    if (node.id.endsWith("_wizard")) {
      if (Object.keys(node.table).length > 2) node.table.artificer = 1;
    } else node.table.artificer = node.table.wizard;
  }

  const rename = (node) =>
    JSON.parse(JSON.stringify(node).replaceAll("wizard", "artificer").replaceAll("Wizard", "Artificer"));
  for (const id of ["mc_not_first_wizard", "mc_not_second_wizard"]) {
    const node = rename(byId(id));
    node.table.wizard = 1;
    node.table.artificer = 0;
    insertAfter(id, node);
  }
  for (const id of [
    "level_is_first_wizard",
    "level_is_second_wizard",
    "shows_level_wizard",
    "mc_ok_wizard",
    "mc3_ok_wizard",
  ]) {
    insertAfter(id, rename(byId(id)));
  }

  insertAfter("cantrips_known_wizard", {
    id: "cantrips_known_artificer",
    label: "Cantrips known (Artificer)",
    op: "stepTable",
    from: { field: "level_artificer" },
    table: progressionTable(efa.cantripProgression),
    section: "spellcasting",
    hideWhen: { field: "level_artificer", equals: 0 },
  });
  insertAfter("spells_prepared_wizard", {
    id: "spells_prepared_artificer",
    label: "Spells prepared (Artificer)",
    op: "stepTable",
    from: { field: "level_artificer" },
    table: progressionTable(efa.preparedSpellsProgression),
    section: "spellcasting",
    hideWhen: { field: "level_artificer", equals: 0 },
  });
  // The builder sums sit before the per-class counts they read only if moved: put them after.
  for (const [sumId, termId] of [
    ["builder_cantrips", "cantrips_known_artificer"],
    ["builder_spells", "spells_prepared_artificer"],
  ]) {
    const sum = byId(sumId);
    sum.of.push({ derived: termId });
    const sumIndex = derived.indexOf(sum);
    if (sumIndex < derived.findIndex((d) => d.id === termId)) {
      derived.splice(sumIndex, 1);
      insertAfter(termId, sum);
    }
  }
}

async function patchSubclassesAndFeats(doc) {
  const steps = doc.sheet.builder.steps;
  const derived = doc.sheet.derived;
  const features = doc.catalogs.find((c) => c.id === "features");
  // A first class's suggested ability order, most wanted first, which a suggested build reads.
  const classes = doc.catalogs.find((c) => c.id === "classes");
  if (!classes.filters.some((f) => f.id === "ability_priority")) {
    classes.filters.push({ id: "ability_priority", label: "Ability priority (suggested build)", type: "tags" });
  }
  for (const filter of [
    { id: "subclass_id", label: "Subclass (guided builder)", type: "tags" },
    { id: "abilities", label: "Abilities it can raise", type: "tags" },
  ]) {
    if (!features.filters.some((f) => f.id === filter.id)) features.filters.push(filter);
  }
  const addDerived = (value) => {
    if (!derived.some((d) => d.id === value.id)) derived.push(value);
  };
  const levels = await featLevels();
  for (const cls of BUILDER_CLASSES) {
    addDerived({
      id: `subclass_due_${cls}`,
      label: `${cls} subclass to pick (guided builder)`,
      op: "stepTable",
      from: { field: `level_${cls}` },
      table: [
        [0, 0],
        [3, 1],
      ],
      hideWhen: { field: `level_${cls}`, equals: 0 },
    });
    addDerived({
      id: `feats_${cls}`,
      label: `${cls} feats earned (guided builder)`,
      op: "stepTable",
      from: { field: `level_${cls}` },
      table: [[0, 0], ...levels[cls].map((level, index) => [level, index + 1])],
      hideWhen: { field: `level_${cls}`, equals: 0 },
    });
  }
  // A sum takes at most 12 values and there are 13 classes: two halves, then their total.
  const halves = [BUILDER_CLASSES.slice(0, 7), BUILDER_CLASSES.slice(7)];
  for (const [id, prefix, label] of [
    ["builder_subclasses", "subclass_due_", "Subclasses to pick (guided builder)"],
    ["builder_feats", "feats_", "Feats to pick (guided builder)"],
  ]) {
    halves.forEach((half, index) =>
      addDerived({
        id: `${id}_${index + 1}`,
        label: `${label}, part ${index + 1}`,
        op: "sum",
        of: half.map((cls) => ({ derived: `${prefix}${cls}` })),
      }),
    );
    addDerived({ id, label, op: "sum", of: halves.map((_, index) => ({ derived: `${id}_${index + 1}` })) });
  }

  // A choices step hosts every choice on its catalog: the features one shows a species' origin feat as well
  // as Metamagic, so it is named for both (its id stays, for sheets already made).
  steps.find((s) => s.id === "metamagic").label = "Feat and feature choices";

  const subclass = steps.find((s) => s.id === "subclass");
  delete subclass.takesAll;
  Object.assign(subclass, { min: 0, max: 3, countFrom: { derived: "builder_subclasses" } });

  const at = steps.findIndex((s) => s.id === "features");
  if (!steps.some((s) => s.id === "subclass_features")) {
    steps.splice(at + 1, 0, {
      id: "subclass_features",
      label: "Subclass features",
      kind: "catalog",
      catalog: "features",
      takesAll: true,
      filters: { kind: "subclass_feature" },
      within: { step: "subclass", filter: "subclass_id" },
      upTo: { filter: "level", value: { derived: "level" }, per: { filter: "class_id", prefix: "level_" } },
    });
  }
  if (!steps.some((s) => s.id === "feats")) {
    steps.splice(at + 2, 0, {
      id: "feats",
      label: "Feats",
      kind: "catalog",
      catalog: "features",
      min: 0,
      max: 12,
      filters: { kind: "general_feat" },
      countFrom: { derived: "builder_feats" },
    });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
