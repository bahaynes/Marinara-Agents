#!/usr/bin/env node

// Build script to generate all 12 catalogs for `packages/ruleset-5e-2024`
// from the local 5etools data dump configured in `fork/config/5e-2024-sources.json`.
//
// Usage:
//   node scripts/build-5e-2024-catalogs.mjs

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadOwnedConfig, deduplicate2024First, toCatalogId } from "./lib/5etools-loader.mjs";
import { strip5eTags, render5eEntries, extract5eMechanics, resolve5eItemEntries } from "./lib/5etools-tags.mjs";
import { itemMechanics, itemTexts } from "./lib/5etools-item-mechanics.mjs";

/** The 5e damage types, as a creature attack's `damage.type` names them. */
const DAMAGE_TYPES = new Set([
  "acid",
  "bludgeoning",
  "cold",
  "fire",
  "force",
  "lightning",
  "necrotic",
  "piercing",
  "poison",
  "psychic",
  "radiant",
  "slashing",
  "thunder",
]);

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "..");
const configPath = join(repoRoot, "fork/config/5e-2024-sources.json");
const outputDir = join(repoRoot, "packages/ruleset-5e-2024/catalogs");

async function main() {
  console.log("Loading configuration from", configPath);
  const config = await loadOwnedConfig(configPath);
  const dataDir = process.env.FIVE_E_TOOLS_DATA_DIR || config.dataDir;

  const ownedSources = new Set(
    Object.entries(config.books)
      .filter(([, info]) => info.owned)
      .map(([code]) => code.toUpperCase()),
  );

  console.log(`Active owned sources (${ownedSources.size}):`, [...ownedSources].join(", "));
  await mkdir(outputDir, { recursive: true });

  // `--only items,creatures` builds just those steps, leaving the other catalogs as committed: a
  // rebuilt spells.json loses its hand-patched Poison Spray (1.1.5).
  const onlyArg = process.argv.find((arg) => arg.startsWith("--only="))?.slice("--only=".length);
  const only = onlyArg ? new Set(onlyArg.split(",")) : undefined;
  const step = (name) => !only || only.has(name);

  // 1. Spells
  console.log("\nBuilding spells catalog...");
  if (step("spells")) await buildSpells(dataDir, ownedSources);

  // 2. Classes & Subclasses
  console.log("\nBuilding classes catalog...");
  if (step("classes")) await buildClasses(dataDir, ownedSources);

  // 3. Species (Races)
  console.log("\nBuilding species (races) catalog...");
  if (step("species")) await buildSpecies(dataDir, ownedSources);

  // Languages and tools come before backgrounds, which name the tools they give.
  console.log("\nBuilding languages and tools catalogs...");
  if (step("languages")) await buildLanguagesAndTools(dataDir, ownedSources);

  // 4. Backgrounds
  console.log("\nBuilding backgrounds catalog...");
  if (step("backgrounds")) await buildBackgrounds(dataDir, ownedSources);

  // 5. Features & Feats
  console.log("\nBuilding features & feats catalog...");
  if (step("features")) await buildFeatures(dataDir, ownedSources);

  // 6. Fighting Styles
  console.log("\nBuilding fighting styles catalog...");
  if (step("fighting-styles")) await buildFightingStyles(dataDir, ownedSources);

  // 7. Weapons, Equipment & Magic Items
  console.log("\nBuilding items catalogs (weapons, equipment, magic_items)...");
  if (step("items")) await buildItems(dataDir, ownedSources, config.options);

  // 8. Creatures (Bestiary)
  console.log("\nBuilding creatures catalog...");
  if (step("creatures")) await buildCreatures(dataDir, ownedSources, config.options);

  console.log(`\nDone! ${only ? [...only].join(", ") : "All 12 catalogs"} emitted to`, outputDir);
}

async function writeCatalog(filename, catalogId, entries) {
  const filePath = join(outputDir, filename);
  // Sort entries alphabetically by id
  entries.sort((a, b) => a.id.localeCompare(b.id));

  const doc = {
    schemaVersion: 1,
    catalog: catalogId,
    entries,
  };

  const json = JSON.stringify(doc, null, 1);
  await writeFile(filePath, json, "utf8");
  console.log(`  -> Wrote ${filename}: ${entries.length} entries (${(Buffer.byteLength(json) / 1024).toFixed(1)} KiB)`);
}

const STANDARD_5E_CLASSES = [
  "Artificer",
  "Barbarian",
  "Bard",
  "Cleric",
  "Druid",
  "Fighter",
  "Monk",
  "Paladin",
  "Ranger",
  "Rogue",
  "Sorcerer",
  "Warlock",
  "Wizard",
];

async function buildSpells(dataDir, ownedSources) {
  const indexPath = join(dataDir, "spells/index.json");
  const index = JSON.parse(await readFile(indexPath, "utf8"));
  let allSpells = [];

  for (const [source, file] of Object.entries(index)) {
    if (!ownedSources.has(source.toUpperCase())) continue;
    try {
      const data = JSON.parse(await readFile(join(dataDir, "spells", file), "utf8"));
      if (Array.isArray(data.spell)) {
        allSpells.push(...data.spell);
      }
    } catch (e) {
      // Ignore missing optional files
    }
  }

  const spellLookupPath = join(dataDir, "generated/gendata-spell-source-lookup.json");
  let spellLookup = {};
  try {
    spellLookup = JSON.parse(await readFile(spellLookupPath, "utf8"));
  } catch (e) {
    console.warn("Could not load spell lookup:", e.message);
  }

  // Load 2014 SRD spell catalog to reuse validated combat mechanics
  const srdSpellsById = new Map();
  const srdSpellsByName = new Map();
  try {
    const srdSpellsRaw = JSON.parse(
      await readFile(join(repoRoot, "packages/ruleset-5e-2014/catalogs/spells.json"), "utf8"),
    );
    for (const s of srdSpellsRaw.entries || []) {
      if (s.mechanics) {
        srdSpellsById.set(s.id, s.mechanics);
        if (s.label) srdSpellsByName.set(s.label.toLowerCase(), s.mechanics);
      }
    }
  } catch (err) {
    console.warn("Could not load SRD spells:", err.message);
  }

  const deduped = deduplicate2024First(allSpells, ownedSources);
  const entries = [];
  const racialChoices = speciesSpellChoices(JSON.parse(await readFile(join(dataDir, "races.json"), "utf8")).race);

  for (const item of deduped.values()) {
    const level = item.level ?? 0;
    const school = item.school ? mapSpellSchool(item.school) : "Abjuration";
    const description = render5eEntries(item.entries);
    const summary = strip5eTags(item.entries?.[0] || "");
    const spellId = toCatalogId(item.name);
    const nameKey = item.name.toLowerCase();

    const mechanics = srdSpellsById.get(spellId) || srdSpellsByName.get(nameKey);

    const srcKey = item.source.toLowerCase();
    let lookup = spellLookup[srcKey]?.[nameKey];
    if (!lookup) {
      for (const src of Object.keys(spellLookup)) {
        if (spellLookup[src]?.[nameKey]) {
          lookup = spellLookup[src][nameKey];
          break;
        }
      }
    }

    const classes = new Set();
    const classIds = new Set();

    const addClass = (clsName) => {
      const match = STANDARD_5E_CLASSES.find((c) => c.toLowerCase() === clsName.toLowerCase());
      if (match) {
        classes.add(match);
        const lower = match.toLowerCase();
        classIds.add(lower);
        classIds.add(`${lower}-multiclass`);
        classIds.add(`${lower}-third-class`);
      }
    };

    const addFromMap = (m) => {
      if (!m) return;
      for (const map of Object.values(m)) {
        if (map && typeof map === "object") {
          for (const cls of Object.keys(map)) {
            addClass(cls);
          }
        }
      }
    };

    // A class's own spell list only: a subclass that grants a spell (an Eldritch Knight's, a domain's)
    // does not put it on that class's list, and the optional expanded lists (classVariant) are 2014's.
    addFromMap(lookup?.class);

    if (classes.size === 0 && item.classes?.fromClassList) {
      for (const c of item.classes.fromClassList) {
        if (c.name) addClass(c.name);
      }
    }

    const isRitual = Boolean(item.meta?.ritual);
    const isConcentration = Boolean(item.duration?.some((d) => d.concentration));

    const classList = Array.from(classes).sort();
    // An entry's tags hold 24 values: a spell on nine lists (Detect Magic) has 27 class ids. Only the
    // Cantrips step reads class_ids (leveled spells go through known_ids and granted_ids), so a leveled
    // spell over the cap keeps just the base class ids there.
    const allClassIds = Array.from(classIds).sort();
    const classIdList =
      allClassIds.length > 24 && Number(level) > 0 ? classList.map((c) => c.toLowerCase()) : allClassIds;
    // As in the 2014 ruleset: a wizard does not learn a spell from the list (the Spells step reads
    // known_ids) but copies it into the spellbook (the Spellbook step reads granted_ids).
    const isWizard = (id) => id === "wizard" || id.startsWith("wizard-");
    const knownIds = allClassIds.filter((id) => !isWizard(id));
    const grantedIds = allClassIds.filter(isWizard);
    const raceIds = racialCantripChoices(racialChoices, Number(level), classList);

    const entry = {
      id: spellId,
      label: item.name,
      summary: summary.slice(0, 300) || item.name,
      rows: [
        {
          list: "spells",
          values: {
            name: item.name,
            level: Number(level),
            prepared: true,
            ritual: isRitual,
            concentration: isConcentration,
            notes: `${school}, ${summary.slice(0, 200)}`,
          },
        },
      ],
      filters: compactObject({
        level: Number(level),
        school,
        classes: classList,
        class_ids: classIdList,
        known_ids: knownIds,
        granted_ids: grantedIds,
        race_ids: raceIds,
        kind: level === 0 ? "cantrip" : "spell",
      }),
    };

    if (mechanics) {
      entry.mechanics = structuredClone(mechanics);
    }

    entries.push(entry);
  }

  await writeCatalog("spells.json", "spells", entries);
}

/** A lineage's level-1 spells as 5etools lists them in its species' `additionalSpells` (named by the
 *  lineage): fixed spells ("dancing lights|xphb#c") and choices ({choose: "level=0|class=Wizard"}). */
function lineageSpells(race) {
  return (race.additionalSpells ?? []).map((spells) => {
    const known = spells.known?.["1"];
    const list = Array.isArray(known) ? known : (known?._ ?? []);
    return {
      name: spells.name ?? null,
      fixed: list.filter((spell) => typeof spell === "string").map((spell) => toCatalogId(spell.split(/[|#]/u)[0])),
      choices: list.filter((spell) => spell?.choose).map((spell) => spell.choose),
    };
  });
}

/** The lineages that choose a cantrip, by the rule they choose by: { lineageId, level, className }. */
function speciesSpellChoices(races = []) {
  const choices = [];
  for (const race of races.filter((r) => r.source === "XPHB")) {
    for (const spells of lineageSpells(race)) {
      if (!spells.name) continue;
      for (const rule of spells.choices) {
        const level = /level=(\d+)/u.exec(rule)?.[1];
        const className = /class=(\w+)/u.exec(rule)?.[1];
        if (level === undefined || !className) continue;
        choices.push({
          lineageId: toCatalogId(`${toCatalogId(race.name)}-${spells.name}`),
          level: Number(level),
          className,
        });
      }
    }
  }
  return choices;
}

/** The lineages whose racial cantrip choice offers a spell (the High Elf's wizard cantrip). */
function racialCantripChoices(choices, level, classList) {
  const ids = choices
    .filter((choice) => choice.level === level && classList.includes(choice.className))
    .map((choice) => choice.lineageId);
  return ids.length ? [...new Set(ids)] : undefined;
}

function mapSpellSchool(code) {
  const map = {
    A: "Abjuration",
    C: "Conjuration",
    D: "Divination",
    E: "Enchantment",
    V: "Evocation",
    I: "Illusion",
    N: "Necromancy",
    T: "Transmutation",
  };
  return map[code.toUpperCase()] || "Abjuration";
}

async function buildClasses(dataDir, ownedSources) {
  const indexPath = join(dataDir, "class/index.json");
  const index = JSON.parse(await readFile(indexPath, "utf8"));
  let allClasses = [];

  for (const file of Object.values(index)) {
    try {
      const data = JSON.parse(await readFile(join(dataDir, "class", file), "utf8"));
      if (Array.isArray(data.class)) {
        allClasses.push(...data.class);
      }
    } catch {
      // Ignore unreadable or missing class files
    }
  }

  const deduped = deduplicate2024First(allClasses, ownedSources);
  const entries = [];

  for (const cls of deduped.values()) {
    const name = cls.name;
    const id = toCatalogId(name);
    // The builder's classes are the player classes the sheet has a level field for; sidekicks are not.
    if (!STANDARD_5E_CLASSES.includes(name)) continue;
    const hitDie = cls.hd ? `d${cls.hd.faces}` : "d8";
    entries.push(...classEntries(cls, id, hitDie));
  }

  await writeCatalog("classes.json", "classes", entries);
}

const SKILL_ID = (name) => name.toLowerCase().replace(/ /g, "_");
const ALL_SKILLS = [
  "acrobatics",
  "animal_handling",
  "arcana",
  "athletics",
  "deception",
  "history",
  "insight",
  "intimidation",
  "investigation",
  "medicine",
  "nature",
  "perception",
  "performance",
  "persuasion",
  "religion",
  "sleight_of_hand",
  "stealth",
  "survival",
];
const SPELLCASTING_ABILITY = new Set(["int", "wis", "cha"]);
const UNARMORED_DEFENSE = { Barbarian: "con", Monk: "wis" };
// The order a suggested build raises a class's abilities, most wanted first (the maintainer's table,
// 2026-11-15): point buy 15/15/14/10/8/8 goes down it, the background's +2/+1 to the top two, and each
// half-feat to the first below 20. CON is second for most; DEX is fourth at worst (a 10, never an 8),
// except where heavy armor taxes STR.
const ABILITY_PRIORITY = {
  Barbarian: ["str", "con", "dex", "wis", "cha", "int"],
  Bard: ["cha", "con", "dex", "wis", "int", "str"],
  Cleric: ["wis", "con", "dex", "cha", "str", "int"],
  Druid: ["wis", "con", "dex", "int", "cha", "str"],
  Fighter: ["str", "con", "wis", "dex", "cha", "int"],
  Monk: ["dex", "wis", "con", "str", "int", "cha"],
  Paladin: ["str", "cha", "con", "dex", "wis", "int"],
  Ranger: ["dex", "con", "wis", "str", "int", "cha"],
  Rogue: ["dex", "con", "wis", "int", "cha", "str"],
  Sorcerer: ["cha", "con", "dex", "wis", "int", "str"],
  Warlock: ["cha", "con", "dex", "wis", "int", "str"],
  Wizard: ["int", "con", "dex", "wis", "cha", "str"],
  Artificer: ["int", "con", "dex", "wis", "cha", "str"],
};
// 5etools armor types (LA/MA/HA, S for a shield, "|XPHB" on 2024 rows) as worn items: the slot, the AC
// stats the ruleset's Armor Class reads, the training that keeps armor_untrained off, heavy armor's
// Strength (speed -10 below it) and the Stealth disadvantage.
const ARMOR_KINDS = {
  LA: { tag: "light_armor", trained: "light_armor_levels", label: "Light armor" },
  MA: { tag: "medium_armor", trained: "medium_armor_levels", label: "Medium armor" },
  HA: { tag: "heavy_armor", trained: "heavy_armor_levels", label: "Heavy armor" },
};
function armorItem(it) {
  const type = String(it.type ?? "").split("|")[0];
  const cost = it.value ? { cost: { amount: it.value / 100, unit: "gp" } } : {};
  const untrained = (derived) => ({ value: { derived }, atLeast: 1, otherwise: { keepsOn: ["armor_untrained"] } });
  if (type === "S" && typeof it.ac === "number") {
    return {
      summary: `Shield. +${it.ac} to Armor Class.`,
      item: {
        category: "shield",
        rarity: "common",
        slots: { hands: 1 },
        requires: [untrained("shield_levels")],
        tags: ["mundane"],
        stats: { weight: it.weight || 0, ac_bonus: it.ac },
        ...cost,
      },
    };
  }
  const kind = ARMOR_KINDS[type];
  if (!kind || typeof it.ac !== "number") return null;
  const strength = Number(it.strength) || 0;
  const dex = type === "LA" ? " + Dex modifier" : type === "MA" ? " + Dex modifier (max 2)" : "";
  return {
    summary: `${kind.label}. Armor Class ${it.ac}${dex}.${strength ? ` Strength ${strength}, or speed -10 ft.` : ""}${it.stealth ? " Disadvantage on Stealth." : ""}`,
    item: {
      category: "armor",
      rarity: "common",
      slots: { body: 1 },
      ...(it.stealth ? { worn: { effects: ["own-checks-disadvantage"], skills: ["stealth"] } } : {}),
      requires: [
        ...(strength
          ? [
              {
                value: { derived: "armor_speed_strength" },
                atLeast: strength,
                otherwise: { modifiers: [{ to: "speed", flat: -10 }] },
              },
            ]
          : []),
        untrained(kind.trained),
      ],
      tags: [kind.tag, "mundane"],
      stats: {
        weight: it.weight || 0,
        ac_base: it.ac,
        ...(type === "MA" ? { dex_cap: 2 } : type === "HA" ? { dex_cap: 0, dex_floor: 0 } : {}),
      },
      ...cost,
    },
  };
}

const ARMOR_NAMES = { light: "Light armor", medium: "Medium armor", heavy: "Heavy armor", shield: "Shields" };

/** The sheet's weapon_training enum predates 2024. Martial training maps exactly; the Rogue's
 *  finesse-or-light and the Monk's light martial weapons map to the nearest value the sheet has.
 *  ponytail: a 2024 Rogue's scimitar and whip, and a Monk's scimitar, are not covered by simple_named /
 *  simple_shortsword. Upgrade: add 2024 values to the weapon_training enum in build-ruleset-5e-2024.mjs. */
function weaponTraining(weapons = []) {
  const said = weapons.map((weapon) => String(weapon).toLowerCase());
  if (said.includes("martial")) return "simple_martial";
  if (said.some((weapon) => weapon.includes("finesse"))) return "simple_named";
  if (said.some((weapon) => weapon.includes("light"))) return "simple_shortsword";
  return said.includes("simple") ? "simple" : "none";
}

/** 5etools skill grants as the builder's choose list: `{choose:{from,count}}` or `{any:n}`. */
function skillChoices(skills = [], countOverride) {
  return skills.flatMap((skill) => {
    if (skill.any) return [{ what: "skills", count: countOverride ?? skill.any, from: ALL_SKILLS }];
    if (skill.choose) {
      return [
        { what: "skills", count: countOverride ?? skill.choose.count ?? 1, from: skill.choose.from.map(SKILL_ID) },
      ];
    }
    return [];
  });
}

const thievesTools = (tools = []) => tools.some((tool) => Object.keys(tool).some((key) => key === "thieves' tools"));
const compactObject = (value) =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)));

/** One first class and its second- and third-class entries, in the 2014 ruleset's grant shape. */
function classEntries(cls, id, hitDie) {
  const name = cls.name;
  const start = cls.startingProficiencies ?? {};
  const spellcasting = SPELLCASTING_ABILITY.has(cls.spellcastingAbility) ? cls.spellcastingAbility : undefined;
  const spellClass = spellcasting ? { spell_class: id } : {};
  const saves = (cls.proficiency ?? []).map((ability) => `${ability}_save`);
  const armor = (start.armor ?? []).map((kind) => ARMOR_NAMES[kind] ?? strip5eTags(String(kind)));
  const weapons = (start.weapons ?? []).map((weapon) => strip5eTags(String(weapon)));
  const tools = (start.tools ?? []).map((tool) => strip5eTags(String(tool)));
  // One row per category while it fits the proficiencies list's 80-character name, else one per item
  // (an entry holds 6 rows: the Artificer's armor, weapons and tools are 7 items).
  const proficiencyRows = (label, list) => {
    if (!list.length) return [];
    const joined = `${label}: ${list.join(", ")}`;
    if (joined.length <= 80) return [{ list: "proficiencies", values: { name: joined } }];
    return list.map((item) => ({ list: "proficiencies", values: { name: `${label}: ${item}`.slice(0, 80) } }));
  };
  const first = {
    id,
    label: name,
    filters: { kind: "class", ...spellClass, ability_priority: ABILITY_PRIORITY[name] },
    exclusive: "first_class",
    summary:
      `Hit die ${hitDie}. Saving throws: ${saves.map((save) => save.replace("_save", "").toUpperCase()).join(" and ")}.`.slice(
        0,
        300,
      ),
    grants: compactObject({
      trained: compactObject({
        saves,
        // Thieves' tools are trained as the sheet's skill too, as in the 2014 ruleset.
        skills: thievesTools(start.toolProficiencies) ? ["thieves_tools"] : undefined,
        choose: skillChoices(start.skills),
      }),
      sets: compactObject({
        [`level_${id}`]: 1,
        first_class: id,
        class: name,
        hp_first_die: hitDie,
        weapon_training: weaponTraining(start.weapons),
        spellcasting_ability: spellcasting,
        unarmored_defense: UNARMORED_DEFENSE[name],
      }),
    }),
    rows: [
      ...proficiencyRows("Armor", armor),
      ...proficiencyRows("Weapons", weapons),
      ...proficiencyRows("Tools", tools),
    ],
  };
  const gained = cls.multiclassing?.proficienciesGained ?? {};
  const gainedSaid = [
    ...(gained.armor ?? []).map((kind) => ARMOR_NAMES[kind] ?? strip5eTags(String(kind))),
    ...(gained.weapons ?? []).map((weapon) => (weapon === "martial" ? "Martial weapons" : strip5eTags(String(weapon)))),
    ...(gained.tools ?? []).map((tool) => strip5eTags(String(tool))),
  ];
  const others = ["second", "third"].map((slot) => ({
    id: slot === "second" ? `${id}-multiclass` : `${id}-third-class`,
    label: `${name} (${slot} class)`,
    summary: `A ${slot} class: needs 13 in its primary ability and the other classes' own minimums. No saving throws.`,
    filters: { kind: "multiclass", ...spellClass },
    exclusive: `${slot}_class`,
    offeredWhen: { derived: slot === "second" ? `mc_ok_${id}` : `mc3_ok_${id}` },
    grants: compactObject({
      trained:
        gained.skills || thievesTools(gained.toolProficiencies)
          ? compactObject({
              skills: thievesTools(gained.toolProficiencies) ? ["thieves_tools"] : undefined,
              choose: skillChoices(gained.skills, 1),
            })
          : undefined,
      // Martial weapons are the sheet's widest training; anything less leaves the first class's.
      sets: compactObject({
        [`level_${id}`]: 1,
        second_class: slot === "second" ? id : undefined,
        weapon_training: (gained.weapons ?? []).includes("martial") ? "simple_martial" : undefined,
      }),
    }),
    ...(gainedSaid.length
      ? { rows: gainedSaid.map((text) => ({ list: "proficiencies", values: { name: text } })) }
      : {}),
  }));
  return [first, ...others];
}

async function buildSpecies(dataDir, ownedSources) {
  const racesPath = join(dataDir, "races.json");
  const data = JSON.parse(await readFile(racesPath, "utf8"));
  const allRaces = data.race || [];

  const deduped = deduplicate2024First(allRaces, ownedSources);
  const entries = [];

  for (const race of deduped.values()) {
    const name = race.name;
    const id = toCatalogId(name);
    const speed = speedOf(race.speed) ?? 30;
    const darkvision = race.darkvision ?? 0;
    // Small or Medium is the player's choice in 2024; the sheet keeps one, so Medium unless only Small.
    const size = (race.size ?? []).includes("M") || !(race.size ?? []).length ? 3 : (SIZE_SCALE[race.size[0]] ?? 3);
    // A species' traits are entry objects, not a leading paragraph: render them all.
    const desc = render5eEntries(race.entries || []);
    const lineages = speciesLineages(race, id);
    const skills = skillChoices(race.skillProficiencies);
    // A species' level-1 spells: an unnamed set is the species' own (Aasimar's Light), a named one a lineage's.
    const spellSets = lineageSpells(race);
    const spellsAdd = (ids) => (ids.length ? [{ catalog: "spells", ids }] : []);
    const originFeat = (race.feats ?? []).some((feat) => feat.anyFromCategory?.category?.includes("O"));
    const speciesEntries = {
      ...(spellSets.some((set) => !set.name && set.fixed.length)
        ? { add: spellsAdd(spellSets.filter((set) => !set.name).flatMap((set) => set.fixed)) }
        : {}),
      // ponytail: an origin feat chosen here adds its row but not its grants (a builder choice does
      // not apply a chosen entry's grants). Upgrade: an Origin feat catalog step within species.
      ...(originFeat ? { choose: [{ catalog: "features", count: 1, filters: { kind: "origin_feat" } }] } : {}),
    };
    // 2024 species give no ability score increases: the background does.
    entries.push({
      id,
      label: name,
      summary:
        `Speed ${speed} ft.${darkvision ? `, darkvision ${darkvision} ft.` : ""}${lineages.length ? " Pick a lineage too." : ""}`.slice(
          0,
          300,
        ),
      grants: compactObject({
        sets: { size },
        trained: skills.length ? { choose: skills } : undefined,
        entries: Object.keys(speciesEntries).length ? speciesEntries : undefined,
      }),
      rows: [{ list: "features", values: { name: `${name} Traits`, text: desc.slice(0, 700), speed, darkvision } }],
      filters: { race: [name, ...lineages.map((lineage) => lineage.label)], subrace: "Base race" },
    });
    for (const lineage of lineages) {
      // The lineage's fixed cantrips; a choice (the High Elf's wizard cantrip) is the spells' race_ids.
      const fixed = spellSets
        .filter((set) => set.name && toCatalogId(`${id}-${set.name}`) === lineage.id)
        .flatMap((set) => set.fixed);
      entries.push({
        id: lineage.id,
        label: lineage.label,
        summary: `${lineage.label}: a ${name} lineage. Its traits add to the ${name}'s.`.slice(0, 300),
        ...(fixed.length ? { grants: { entries: { add: spellsAdd(fixed) } } } : {}),
        rows: [
          {
            list: "features",
            // The sheet sums Speed and Darkvision over the rows, so a lineage's row carries what it adds.
            values: compactObject({
              name: lineage.label,
              text: lineage.text.slice(0, 700),
              speed: lineage.speed ? lineage.speed - speed : undefined,
              darkvision: lineage.darkvision ? lineage.darkvision - darkvision : undefined,
            }),
          },
        ],
        filters: { parent: id, race: [name, lineage.label], subrace: lineage.label },
      });
    }
  }

  await writeCatalog("races.json", "races", entries);
}

const SIZE_SCALE = { T: 1, S: 2, M: 3, L: 4, H: 5, G: 6 };
const speedOf = (speed) => (typeof speed === "number" ? speed : speed?.walk);

/** A species' lineages, legacies or ancestries: `_versions` named "Species; Lineage Name", or an
 *  `_abstract` with `_implementations` (the Dragonborn's colors). */
function speciesLineages(race, parentId) {
  const lineages = [];
  for (const version of race._versions ?? []) {
    if (version._implementations) {
      for (const implementation of version._implementations) {
        const label = Object.values(implementation._variables ?? {})[0];
        if (!label) continue;
        const resist = (implementation.resist ?? []).join(", ");
        lineages.push({
          id: toCatalogId(`${parentId}-${label}`),
          label: `${label} ${race.name}`,
          text: resist ? `Damage resistance: ${resist}.` : "",
        });
      }
      continue;
    }
    const label = String(version.name ?? "")
      .split(";")
      .at(-1)
      .replace(/\b(Lineage|Legacy|Ancestry)\b/u, "")
      .trim();
    if (!label) continue;
    // `_mod.entries` replaces the species' lineage section: its `items` are ordinary entries.
    const mods = [version._mod?.entries ?? []].flat();
    const text = render5eEntries(mods.flatMap((mod) => [mod.items ?? []].flat()));
    lineages.push({
      id: toCatalogId(`${parentId}-${label}`),
      label,
      text,
      speed: speedOf(version.speed),
      darkvision: version.darkvision,
    });
  }
  return lineages;
}

async function buildBackgrounds(dataDir, ownedSources) {
  const bgPath = join(dataDir, "backgrounds.json");
  const data = JSON.parse(await readFile(bgPath, "utf8"));
  const allBg = data.background || [];

  const deduped = deduplicate2024First(allBg, ownedSources);
  const entries = [];

  const toolIds = new Set(
    JSON.parse(await readFile(join(outputDir, "tools.json"), "utf8")).entries.map((entry) => entry.id),
  );
  for (const bg of deduped.values()) {
    const name = bg.name;
    const id = toCatalogId(name);
    const desc = render5eEntries(bg.entries || []);
    const abilities = backgroundAbilities(bg.ability);
    const skills = (bg.skillProficiencies ?? []).flatMap((set) =>
      Object.keys(set)
        .filter((key) => set[key] === true)
        .map(SKILL_ID),
    );
    const tools = (bg.toolProficiencies ?? []).flatMap((set) => Object.keys(set).filter((key) => set[key] === true));
    const knownTools = tools.map(toCatalogId).filter((toolId) => toolIds.has(toolId));
    // "magic initiate; cleric|xphb" names the feat before any ";" or "|".
    const feats = (bg.feats ?? []).flatMap((set) => Object.keys(set).map((key) => toCatalogId(key.split(/[;|]/u)[0])));
    // ponytail: the origin feat and tools are added as rows; the feat's own grants (Skilled's skills,
    // Tough's hit points) are not applied, because only a catalog step's picks apply grants.
    // Upgrade: an Origin feat catalog step taking the background's feat.
    const adds = [
      ...(feats.length ? [{ catalog: "features", ids: feats }] : []),
      ...(knownTools.length ? [{ catalog: "tools", ids: knownTools }] : []),
    ];
    const grants = compactObject({
      abilities: abilities ? { choose: abilities.choose } : undefined,
      trained: skills.length ? { skills } : undefined,
      entries: adds.length ? { add: adds } : undefined,
    });
    entries.push({
      id,
      label: name,
      summary:
        (abilities ? `Abilities: ${abilities.from.map((a) => a.toUpperCase()).join(", ")}. ` : "") +
          (skills.length ? `Skills: ${skills.join(", ").replace(/_/g, " ")}. ` : "") +
          (feats.length ? `Feat: ${feats.join(", ").replace(/-/g, " ")}.` : "") || name,
      ...(Object.keys(grants).length ? { grants } : {}),
      rows: [{ list: "features", values: { name: `Background: ${name}`, text: desc.slice(0, 700) } }],
    });
  }

  await writeCatalog("backgrounds.json", "backgrounds", entries);
}

/** A 2024 background's ability increase: +2 to one of its three abilities and +1 to another. The book
 *  also allows +1 to all three; the sheet's grants hold one form, and +2/+1 is the one a build uses.
 *  ponytail: the builder lets the +1 land on the +2's ability (+3 to one, which the rules forbid): a
 *  grant's choices do not exclude each other. The suggested build never picks that. Upgrade: an Engine
 *  `distinctFrom` on ability choices, or +1/+1/+1 ({count:3, amount:1}) when exactness matters more. */
function backgroundAbilities(ability) {
  const from = ability?.[0]?.choose?.weighted?.from?.filter((key) => ABILITIES.includes(key));
  if (!from?.length) return undefined;
  return {
    from,
    choose: [
      { count: 1, amount: 2, from, upTo: 20 },
      { count: 1, amount: 1, from, upTo: 20 },
    ],
  };
}

// 5etools stores a feat's category as a code: O origin, G general, FS fighting style (FS:P, FS:R), EB boon.
const FEAT_KINDS = { O: "origin_feat", G: "general_feat", FS: "fighting_style", EB: "epic_boon" };
// The most general feats one class's levels give (the Fighter: 4, 6, 8, 12, 14 and 16).
const MAX_CLASS_FEATS = 6;
const ORDINALS = ["", "1st", "2nd", "3rd", "4th", "5th", "6th"];
// Features written by hand below (they carry the counters combat reads); the class list skips them.
const HAND_WRITTEN_FEATURES = new Set(["Relentless Rage"]);

/** The abilities a feat can raise, from its 5etools `ability` list. */
function featRaises(feat) {
  const raises = new Set();
  for (const ability of feat.ability || []) {
    for (const key of Object.keys(ability)) if (ABILITIES.includes(key)) raises.add(key);
    for (const key of ability.choose?.from || []) if (ABILITIES.includes(key)) raises.add(key);
  }
  return ABILITIES.filter((key) => raises.has(key));
}

/** A feat's ability increase as builder grants: "+1 to one of these" is a choice, a named +1 an add, and
 *  the Ability Score Improvement feat is the 2014 ruleset's +2-or-+1/+1 (one choice of two, repeatable).
 *  Epic Boons may go to 30. */
function featGrants(feat) {
  const options = feat.ability || [];
  if (!options.length) return undefined;
  const cap = options.some((option) => option.max === 30) ? 30 : 20;
  if (options.every((option) => option.hidden)) {
    return { abilities: { choose: [{ count: 2, amount: 1, repeat: true, upTo: cap }] } };
  }
  // A feat lists one option (5etools uses a second only for the hidden ASI alternatives).
  const [option] = options;
  if (option.choose?.from) {
    const from = option.choose.from.filter((key) => ABILITIES.includes(key));
    return { abilities: { choose: [{ count: 1, amount: option.choose.amount ?? 1, from, upTo: cap }] } };
  }
  const add = Object.fromEntries(Object.entries(option).filter(([key]) => ABILITIES.includes(key)));
  return Object.keys(add).length ? { abilities: { add } } : undefined;
}
const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];

async function buildFeatures(dataDir, ownedSources) {
  const featsPath = join(dataDir, "feats.json");
  const data = JSON.parse(await readFile(featsPath, "utf8"));
  const allFeats = data.feat || [];

  const deduped = deduplicate2024First(allFeats, ownedSources);
  const entries = [];
  const seenIds = new Set();

  for (const feat of deduped.values()) {
    const name = feat.name;
    const id = toCatalogId(name);
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const kind = FEAT_KINDS[String(feat.category ?? "G").split(":")[0]] ?? "general_feat";
    const desc = strip5eTags(feat.entries?.[0] || "");
    const raises = featRaises(feat);
    const entry = {
      id,
      label: name,
      summary: desc.slice(0, 300) || name,
      rows: [{ list: "features", values: { name, text: desc.slice(0, 700) } }],
      // `abilities`: what the feat can raise, so a suggestion can prefer the ones that raise a build's
      // top abilities (every 2024 general feat raises one).
      filters: compactObject({ kind, abilities: raises.length ? raises : undefined }),
      ...(featGrants(feat) ? { grants: featGrants(feat) } : {}),
    };
    entries.push(entry);
    // The Ability Score Improvement feat can be taken at every feat level, and a catalog step picks an
    // entry once: numbered copies, as many as a class's most feat levels (the Fighter's six).
    if (name === "Ability Score Improvement") {
      for (let copy = 2; copy <= MAX_CLASS_FEATS; copy++) {
        entries.push({ ...entry, id: `${id}-${copy}`, label: `${name} (${ORDINALS[copy]})` });
      }
    }
  }

  // 2024 Weapon Masteries
  const masteries = [
    {
      id: "weapon-mastery-cleave",
      label: "Weapon Mastery: Cleave",
      summary: "Hit a second creature within 5 ft for weapon damage (without ability modifier).",
      text: "If you hit a creature with a melee attack roll using this weapon, you can make a melee attack roll with the weapon against a second creature within 5 feet of the first that is also within your reach. On a hit, the second creature takes the weapon's damage, but don't add your ability modifier to that damage unless that modifier is negative. You can make this extra attack only once per turn.",
    },
    {
      id: "weapon-mastery-graze",
      label: "Weapon Mastery: Graze",
      summary: "Missed melee attacks still deal damage equal to your ability modifier.",
      text: "If your melee attack roll with this weapon misses a creature, that creature still takes damage equal to the ability modifier you used to make the attack roll (minimum of 0 damage). This damage is the same type dealt by the weapon, and it can't be increased in any way.",
    },
    {
      id: "weapon-mastery-nick",
      label: "Weapon Mastery: Nick",
      summary: "Make the Light property extra attack as part of the Attack action instead of a Bonus Action.",
      text: "When you make the extra attack of the Light property, you can make it as part of the Attack action on your turn instead of as a Bonus Action. You can make this extra attack only once per turn.",
    },
    {
      id: "weapon-mastery-push",
      label: "Weapon Mastery: Push",
      summary: "Push a Large or smaller creature up to 10 feet straight away on hit.",
      text: "If you hit a creature with this weapon, you can push the creature up to 10 feet straight away from you if it is Large or smaller.",
    },
    {
      id: "weapon-mastery-sap",
      label: "Weapon Mastery: Sap",
      summary: "Target has Disadvantage on its next attack roll before start of your next turn.",
      text: "If you hit a creature with this weapon, that creature has Disadvantage on its next attack roll before the start of your next turn.",
    },
    {
      id: "weapon-mastery-slow",
      label: "Weapon Mastery: Slow",
      summary: "Reduce hit target's Speed by 10 feet until the start of your next turn.",
      text: "If you hit a creature with this weapon and deal damage to it, you can reduce the target's Speed by 10 feet until the start of your next turn. If you hit the creature more than once with this weapon on the same turn, this effect doesn't reduce its speed further.",
    },
    {
      id: "weapon-mastery-topple",
      label: "Weapon Mastery: Topple",
      summary: "Force target to make a Con save (DC 8 + Str mod + PB) or be knocked Prone.",
      text: "If you hit a creature with this weapon, you can force the creature to make a Constitution saving throw with a DC equal to 8 + your Strength modifier + your Proficiency Bonus. On a failed save, the creature has the Prone condition.",
    },
    {
      id: "weapon-mastery-vex",
      label: "Weapon Mastery: Vex",
      summary: "Gain Advantage on your next attack roll against the target before end of next turn.",
      text: "If you hit a creature with this weapon and deal damage to it, you have Advantage on your next attack roll against that creature before the end of your next turn.",
    },
  ];

  for (const m of masteries) {
    if (seenIds.has(m.id)) continue;
    seenIds.add(m.id);
    entries.push({
      id: m.id,
      label: m.label,
      summary: m.summary,
      rows: [
        {
          list: "features",
          values: {
            name: m.label,
            text: m.text,
          },
        },
      ],
      filters: {
        kind: "weapon_mastery",
      },
    });
  }

  // Subclasses & Subclass Features
  const standardClasses = [
    "artificer",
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
  ];

  for (const cls of standardClasses) {
    const classFile = join(dataDir, `class/class-${cls}.json`);
    let classData;
    try {
      classData = JSON.parse(await readFile(classFile, "utf8"));
    } catch {
      continue;
    }
    const className = classData.class?.[0]?.name || cls.charAt(0).toUpperCase() + cls.slice(1);

    // Base class features, level by level, from the class's own "name|class|source|level" list.
    const baseClass =
      (classData.class || []).find((c) => c.source === "XPHB") ??
      (classData.class || []).find((c) => ownedSources.has(String(c.source).toUpperCase()));
    const featureCounts = new Map();
    for (const ref of baseClass?.classFeatures || []) {
      const refText = typeof ref === "string" ? ref : ref.classFeature;
      if (!refText || (typeof ref === "object" && ref.gainSubclassFeature)) continue; // the Subclass step's own
      const [featureName, , refSource = baseClass.source, refLevel] = refText.split("|");
      if (HAND_WRITTEN_FEATURES.has(featureName)) continue;
      const level = Number(refLevel) || 1;
      const feature = (classData.classFeature || []).find(
        (f) => f.name === featureName && f.className === baseClass.name && f.source === refSource && f.level === level,
      );
      const seen = (featureCounts.get(featureName) ?? 0) + 1;
      featureCounts.set(featureName, seen);
      const fId = toCatalogId(`${cls}-${featureName}${seen > 1 ? `-${level}` : ""}`);
      if (seenIds.has(fId)) continue;
      seenIds.add(fId);
      entries.push({
        id: fId,
        label: seen > 1 ? `${featureName} (level ${level})` : featureName,
        summary: (extractFirstParagraph(feature?.entries).slice(0, 300) || featureName).trim(),
        rows: [
          {
            list: "features",
            values: {
              name: featureName,
              class: className,
              text: render5eEntries(feature?.entries || []).slice(0, 800),
            },
          },
        ],
        filters: {
          class: className,
          class_id: [cls, `${cls}-multiclass`, `${cls}-third-class`],
          kind: "feature",
          subclass: "Base class",
          level,
        },
        // The Fighting Style feature opens the builder's Fighting Style choice, as in the 2014 ruleset.
        ...(featureName === "Fighting Style"
          ? { grants: { entries: { choose: [{ catalog: "fighting_styles", count: 1, filters: { class_ids: cls } }] } } }
          : {}),
      });
    }

    // Deduplicate subclasses (2024 XPHB first)
    const scMap = new Map();
    for (const sc of classData.subclass || []) {
      if (!ownedSources.has(sc.source.toUpperCase())) continue;
      const key = sc.name.toLowerCase();
      const existing = scMap.get(key);
      if (!existing || sc.source === "XPHB") {
        scMap.set(key, sc);
      }
    }

    for (const sc of scMap.values()) {
      const subId = `subclass-${toCatalogId(`${className}-${sc.name}`)}`;
      if (!seenIds.has(subId)) {
        seenIds.add(subId);
        entries.push({
          id: subId,
          label: sc.name,
          summary: `${sc.name}: the ${className} subclass (${sc.source}).`.slice(0, 300),
          rows: [
            {
              list: "features",
              values: {
                name: `Subclass: ${sc.name}`,
                class: className,
                text: `${sc.name}: the ${className} subclass (${sc.source}), from ${className.toLowerCase()} level 3.`,
              },
            },
          ],
          filters: {
            class: className,
            class_id: [cls, `${cls}-multiclass`, `${cls}-third-class`],
            kind: "subclass",
            subclass: sc.name,
            level: 3,
          },
        });
      }

      // Subclass features
      const features = (classData.subclassFeature || []).filter(
        (f) =>
          f.subclassShortName === sc.shortName &&
          (f.subclassSource === sc.source || (!f.subclassSource && f.source === sc.source)),
      );

      for (const f of features) {
        if (f.name === sc.name || f.name.toLowerCase() === sc.name.toLowerCase()) continue;
        const fId = toCatalogId(`${className}-${sc.shortName}-${f.name}-${f.level || 3}`);
        if (seenIds.has(fId)) continue;
        seenIds.add(fId);

        const desc = render5eEntries(f.entries || []);
        const summary = extractFirstParagraph(f.entries).slice(0, 300) || f.name;

        entries.push({
          id: fId,
          label: f.name,
          summary,
          rows: [
            {
              list: "features",
              values: {
                name: f.name,
                class: className,
                text: desc.slice(0, 800),
              },
            },
          ],
          // Their own kind, taken only for the subclass picked (subclass_id), not with the class's features.
          filters: {
            class: className,
            class_id: [cls, `${cls}-multiclass`, `${cls}-third-class`],
            kind: "subclass_feature",
            subclass: sc.name,
            subclass_id: [subId],
            level: f.level || 3,
          },
        });
      }
    }
  }

  // Relentless Rage & Relentless Endurance (required for combat.conditions hangsOn pools)
  entries.push({
    id: "relentless-rage",
    label: "Relentless Rage",
    summary: "Starting at 11th level, your rage can keep you fighting despite grievous wounds.".slice(0, 300),
    rows: [
      {
        list: "features",
        values: {
          name: "Relentless Rage",
          class: "Barbarian",
          text: "Starting at 11th level, your rage can keep you fighting despite grievous wounds. If you drop to 0 hit points while you’re raging and don’t die outright, you can make a DC 10 Constitution saving throw. If you succeed, you drop to 1 hit point instead. Each time you use this feature after the first, the DC increases by 5. When you finish a short or long rest, the DC resets to 10.".slice(
            0,
            800,
          ),
        },
      },
      {
        list: "counters",
        values: {
          name: "Relentless Rage",
          max: 20,
          recharge: "short",
          tally: true,
        },
      },
    ],
    filters: {
      class: "Barbarian",
      class_id: ["barbarian", "barbarian-multiclass", "barbarian-third-class"],
      kind: "feature",
      level: 11,
    },
  });

  entries.push({
    id: "relentless-endurance",
    label: "Relentless Endurance",
    summary: "When you are reduced to 0 hit points but not killed outright, you can drop to 1 hit point instead.".slice(
      0,
      300,
    ),
    rows: [
      {
        list: "features",
        values: {
          name: "Relentless Endurance",
          text: "When you are reduced to 0 hit points but not killed outright, you can drop to 1 hit point instead. You can't use this feature again until you finish a long rest.".slice(
            0,
            800,
          ),
        },
      },
      {
        list: "counters",
        values: {
          name: "Relentless Endurance",
          max: 1,
          recharge: "long",
        },
      },
    ],
    filters: {
      kind: "feature",
    },
  });

  await writeCatalog("features.json", "features", entries);
}

function extractFirstParagraph(entries) {
  if (!entries || !entries.length) return "";
  for (const e of entries) {
    if (typeof e === "string") {
      const clean = strip5eTags(e).trim();
      if (clean && !clean.toLowerCase().includes("feature*") && !clean.toLowerCase().endsWith("feature")) {
        return clean;
      }
    } else if (e && typeof e === "object" && e.entries) {
      const sub = extractFirstParagraph(e.entries);
      if (sub) return sub;
    }
  }
  return strip5eTags(entries[0] || "");
}

async function buildFightingStyles(dataDir, ownedSources) {
  const featsPath = join(dataDir, "feats.json");
  const data = JSON.parse(await readFile(featsPath, "utf8"));
  const fightingStyles = (data.feat || []).filter((f) => {
    const cat = String(f.category || "").toLowerCase();
    const name = String(f.name || "").toLowerCase();
    return (
      cat.includes("fighting style") ||
      cat === "fs" ||
      name.startsWith("fighting style:") ||
      name.startsWith("fighting style -")
    );
  });

  const deduped = deduplicate2024First(fightingStyles, ownedSources);
  const entries = [];

  for (const fs of deduped.values()) {
    const name = fs.name;
    const id = toCatalogId(name);
    const desc = strip5eTags(fs.entries?.[0] || "");

    entries.push({
      id,
      label: name,
      summary: desc.slice(0, 300) || name,
      rows: [
        {
          list: "features",
          values: {
            name,
            text: desc.slice(0, 700),
          },
        },
      ],
      filters: {
        class_ids: ["fighter", "paladin", "ranger"],
      },
    });
  }

  await writeCatalog("fighting_styles.json", "fighting_styles", entries);
}

function extractMastery(masteryVal) {
  if (!masteryVal) return undefined;
  const raw = Array.isArray(masteryVal) ? masteryVal[0] : masteryVal;
  if (typeof raw === "string") return raw.split("|")[0];
  if (raw && typeof raw === "object" && typeof raw.uid === "string") return raw.uid.split("|")[0];
  return undefined;
}

async function buildItems(dataDir, ownedSources, options) {
  const base = JSON.parse(await readFile(join(dataDir, "items-base.json"), "utf8"));
  const baseItems = base.baseitem || [];
  const items = (JSON.parse(await readFile(join(dataDir, "items.json"), "utf8")).item || []).map((it) =>
    it.entries ? { ...it, entries: resolve5eItemEntries(it.entries, it, base.itemEntry || []) } : it,
  );
  // What a magic item does as the Engine runs it (scripts/lib/5etools-item-mechanics.mjs): the 2014
  // package's hand-built item of the same id, this edition's spells, and Foundry's spell save DCs.
  const foundryItems = JSON.parse(await readFile(join(dataDir, "foundry-items.json"), "utf8")).item || [];
  const foundryOf = (it) => foundryItems.find((row) => row.name === it.name && row.source === it.source);
  const items2014 = new Map(
    JSON.parse(
      await readFile(join(repoRoot, "packages/ruleset-5e-2014/catalogs/magic_items.json"), "utf8"),
    ).entries.map((entry) => [entry.id, entry.item]),
  );
  const spells = new Map(
    JSON.parse(await readFile(join(outputDir, "spells.json"), "utf8")).entries.map((entry) => [entry.id, entry]),
  );
  const creatures = new Set(
    JSON.parse(await readFile(join(outputDir, "creatures.json"), "utf8")).entries.map((entry) => entry.id),
  );

  const baseItemMasteryMap = new Map();
  for (const b of baseItems) {
    const m = extractMastery(b.mastery);
    if (m) {
      baseItemMasteryMap.set(b.name.toLowerCase(), m);
    }
  }

  const weapons = [];
  const equipment = [];
  const magicItems = [];
  const itemReport = [];

  const allItems = [...baseItems, ...items];
  const deduped = deduplicate2024First(allItems, ownedSources);

  for (const it of deduped.values()) {
    const id = toCatalogId(it.name);
    let summary = strip5eTags(it.entries?.[0] || it.name).slice(0, 300);

    // Check Weapon
    if (it.weaponCategory || it.type === "M" || it.type === "R") {
      const dmg = it.dmg1 || "1d4";
      const dmgType = it.dmgType ? mapDamageType(it.dmgType) : "slashing";
      let mastery = extractMastery(it.mastery);
      if (!mastery && it.baseItem && typeof it.baseItem === "string") {
        const baseName = it.baseItem.split("|")[0].toLowerCase();
        mastery = baseItemMasteryMap.get(baseName);
      }

      if (mastery) {
        summary = summary ? `${summary} Mastery: ${mastery}.`.slice(0, 300) : `Mastery: ${mastery}.`;
      }

      const isRanged = it.type === "R" || (it.property || []).includes("R");
      const isFinesse = (it.property || []).includes("F");

      weapons.push({
        id,
        label: it.name,
        summary: summary.slice(0, 300),
        rows: [
          {
            list: "attacks",
            values: {
              name: it.name,
              ability: isRanged ? "dex" : "str",
              proficient: true,
              finesse_or_ranged: isRanged || isFinesse,
              loading: (it.property || []).includes("LD"),
              bonus: 0,
              damage: dmg,
              damage_type: dmgType,
              reach: (it.property || []).includes("RCH") ? 10 : 5,
              range: it.range ? parseInt(it.range.split("/")[0], 10) : 0,
              long_range: it.range && it.range.includes("/") ? parseInt(it.range.split("/")[1], 10) : 0,
            },
          },
        ],
        filters: {
          category: (it.weaponCategory || "simple").toLowerCase(),
          ...(mastery ? { mastery } : {}),
        },
      });
      continue;
    }

    // Check Magic Item
    if (it.rarity && it.rarity !== "none") {
      if (options.compactScrolls && it.name.startsWith("Spell Scroll (") && !it.name.endsWith("Level)")) {
        continue;
      }
      const VALID_RARITIES = new Set(["common", "uncommon", "rare", "very_rare", "legendary", "artifact"]);
      let rarity = (it.rarity || "common")
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, "_")
        .replace(/^_+|_+$/g, "");
      if (rarity === "very_rare" || rarity === "veryrare") rarity = "very_rare";
      if (!VALID_RARITIES.has(rarity)) rarity = "common";
      const mechanics = itemMechanics(it, { base2014: items2014.get(id), foundry: foundryOf(it), spells, creatures });
      const worded = itemTexts(it, mechanics.item, render5eEntries);
      magicItems.push({
        id,
        label: it.name,
        ...(worded.summary ? { summary: worded.summary } : {}),
        item: {
          category: it.type === "RG" ? "ring" : it.type === "W" ? "wand" : it.type === "P" ? "potion" : "gear",
          rarity,
          ...worded.item,
          stats: { weight: it.weight || 0, ...(worded.item.stats ?? {}) },
        },
      });
      itemReport.push({ id, from2014: mechanics.from2014, gaps: [...mechanics.gaps, ...worded.gaps] });
      continue;
    }

    // Armor and shields wear in a slot and feed Armor Class, like the hand-made half plate.
    const armor = armorItem(it);
    if (armor) {
      equipment.push({ id, label: it.name, summary: armor.summary, item: armor.item });
      continue;
    }

    // General Equipment
    equipment.push({
      id,
      label: it.name,
      summary: summary.slice(0, 300),
      item: {
        category: "gear",
        rarity: "common",
        stats: {
          weight: it.weight || 0,
        },
      },
    });
  }

  // Ensure standard 2024 tiered Spell Scrolls exist in magic_items if compacted
  if (options.compactScrolls) {
    const scrollTiers = [
      ["Cantrip", "common"],
      ["1st Level", "common"],
      ["2nd Level", "uncommon"],
      ["3rd Level", "uncommon"],
      ["4th Level", "rare"],
      ["5th Level", "rare"],
      ["6th Level", "very_rare"],
      ["7th Level", "very_rare"],
      ["8th Level", "very_rare"],
      ["9th Level", "legendary"],
    ];
    for (const [tier, rarity] of scrollTiers) {
      const name = `Spell Scroll (${tier})`;
      magicItems.push({
        id: toCatalogId(name),
        label: name,
        summary: `A spell scroll bearing a ${tier} spell.`.slice(0, 300),
        item: {
          category: "scroll",
          rarity,
          stats: { weight: 0 },
        },
      });
    }
  }

  // Carry over spell material components from SRD equipment
  try {
    const srdEquipment =
      JSON.parse(await readFile(join(repoRoot, "packages/ruleset-5e-2014/catalogs/equipment.json"), "utf8")).entries ||
      [];
    const existingEqIds = new Set(equipment.map((e) => e.id));
    for (const eq of srdEquipment) {
      if (!existingEqIds.has(eq.id)) {
        const entry = {
          id: eq.id,
          label: eq.label,
          summary: (eq.summary || eq.label).slice(0, 300),
          item: eq.item,
        };
        equipment.push(entry);
        existingEqIds.add(eq.id);
      }
    }
  } catch (err) {
    console.warn("Could not load SRD equipment:", err.message);
  }

  // Carry over conjured/spell-created items from SRD magic items
  try {
    const srdMagicItems =
      JSON.parse(await readFile(join(repoRoot, "packages/ruleset-5e-2014/catalogs/magic_items.json"), "utf8"))
        .entries || [];
    // armor-of-vulnerability: the 2024 data only carries the three typed variants
    // (Bludgeoning|Piercing|Slashing), but ruleset.json's fences_odd_lot loot table
    // (and its low_magic layer copy) references the base item the fence passes off.
    const specialMiIds = new Set(["goodberry", "created-object", "armor-of-vulnerability"]);
    const existingMiIds = new Set(magicItems.map((e) => e.id));
    for (const mi of srdMagicItems) {
      if (specialMiIds.has(mi.id) && !existingMiIds.has(mi.id)) {
        // The 2014 seller theater names items the 2024 package lacks (a fake that passes for
        // armor-of-resistance-plate), which fails the package's seller-honesty check.
        const item = { ...mi.item };
        for (const key of ["passesFor", "tells", "foolsReveal"]) delete item[key];
        magicItems.push({ ...mi, item });
        existingMiIds.add(mi.id);
      }
    }
  } catch (err) {
    console.warn("Could not load special SRD magic items:", err.message);
  }

  await writeCatalog("weapons.json", "weapons", weapons);
  await writeCatalog("equipment.json", "equipment", equipment);
  await writeCatalog("magic_items.json", "magic_items", magicItems);
  await mkdir(join(repoRoot, "fork/reports"), { recursive: true });
  // What a hand still has to look at: items built on 2014 rules (2024 changed some), and words over
  // 300 characters cut at a sentence. Not shipped; read by whoever reviews a rebuild.
  await writeFile(
    join(repoRoot, "fork/reports/5e-2024-magic-items.json"),
    `${JSON.stringify(
      itemReport.filter((row) => row.from2014.length || row.gaps.length),
      null,
      1,
    )}\n`,
  );
  console.log(
    `  magic items: ${itemReport.filter((row) => row.from2014.length).length} built on 2014, ${itemReport.filter((row) => row.gaps.length).length} with words to trim or rules in prose (fork/reports/5e-2024-magic-items.json)`,
  );
}

function mapDamageType(t) {
  const m = { S: "slashing", P: "piercing", B: "bludgeoning" };
  return m[t] || t;
}

async function buildCreatures(dataDir, ownedSources, options) {
  const indexPath = join(dataDir, "bestiary/index.json");
  const index = JSON.parse(await readFile(indexPath, "utf8"));
  let allMonsters = [];

  for (const [source, file] of Object.entries(index)) {
    if (!ownedSources.has(source.toUpperCase())) continue;
    try {
      const data = JSON.parse(await readFile(join(dataDir, "bestiary", file), "utf8"));
      if (Array.isArray(data.monster)) {
        allMonsters.push(...data.monster);
      }
    } catch {
      // Ignore unreadable or missing class files
    }
  }

  const deduped = deduplicate2024First(allMonsters, ownedSources);
  const entries = [];

  for (const m of deduped.values()) {
    // If not including adventure NPCs, skip named NPC stat blocks
    if (!options.includeNamedNpcs && m.isNpc) continue;

    const name = m.name;
    const id = toCatalogId(name);
    const cr = typeof m.cr === "string" ? m.cr : m.cr?.cr || "0";
    const tier = mapCrToTier(cr);
    const hp = m.hp?.average || 10;
    const ac = m.ac?.[0]?.ac || (typeof m.ac?.[0] === "number" ? m.ac[0] : 10);
    const speed = m.speed?.walk || 30;

    const rawType = typeof m.type === "string" ? m.type : typeof m.type?.type === "string" ? m.type.type : "humanoid";
    const creatureType = rawType.toLowerCase();

    const dexMod = Math.floor(((m.dex || 10) - 10) / 2);
    const healthDice = (m.hp?.formula || `${Math.max(1, Math.floor(hp / 5))}d8`).replace(/\s+/g, "");

    const actions = [];
    const seenActionIds = new Set();
    if (Array.isArray(m.action) && m.action.length > 0) {
      for (const act of m.action.slice(0, 16)) {
        const actName = (act.name || "Action").slice(0, 80);
        let baseActId =
          actName
            .toLowerCase()
            .replace(/[^a-z0-9_]+/g, "_")
            .replace(/^_+|_+$/g, "") || "action";
        if (!/^[a-z]/.test(baseActId)) baseActId = "a_" + baseActId;
        baseActId = baseActId.slice(0, 32);
        let actId = baseActId;
        let counter = 2;
        while (seenActionIds.has(actId)) {
          actId = `${baseActId}_${counter++}`;
        }
        seenActionIds.add(actId);

        const hitMatch = JSON.stringify(act).match(/\{@hit\s+(\d+)\}/i);
        // 5etools writes the bonus spaced ("{@damage 1d4 + 3}") and the type after it ("Piercing damage").
        const dmgMatch = JSON.stringify(act).match(
          /\{@damage\s+([1-9]\d{0,2}d(?:[2-9]|[1-9]\d{1,2}))(?:\s*([+-])\s*(\d+))?\}\)?\s*([A-Za-z]+)?/i,
        );
        const dmgFlat = dmgMatch?.[3] ? parseInt(dmgMatch[3], 10) * (dmgMatch[2] === "-" ? -1 : 1) : 0;
        const dmgType = dmgMatch?.[4]?.toLowerCase();
        actions.push({
          id: actId,
          name: actName,
          budget: "action",
          ...(hitMatch ? { toHit: parseInt(hitMatch[1], 10) } : {}),
          ...(dmgMatch
            ? {
                damage: {
                  dice: dmgMatch[1],
                  ...(dmgFlat ? { flat: dmgFlat } : {}),
                  ...(dmgType && DAMAGE_TYPES.has(dmgType) ? { type: dmgType } : {}),
                },
              }
            : {}),
        });
      }
    }

    if (actions.length === 0) {
      actions.push({
        id: "attack",
        name: "Attack",
        budget: "action",
        toHit: dexMod,
        damage: { dice: "1d6" },
      });
    }

    const speedVal =
      typeof m.speed === "number"
        ? m.speed
        : typeof m.speed?.walk === "number"
          ? m.speed.walk
          : typeof m.speed?.walk?.number === "number"
            ? m.speed.walk.number
            : 30;

    entries.push({
      id,
      label: name,
      summary: `${name}: CR ${cr} ${creatureType}.`.slice(0, 300),
      creature: {
        health: { dice: healthDice },
        defense: ac,
        speed: speedVal,
        initiativeModifier: dexMod,
        abilities: {
          str: m.str || 10,
          dex: m.dex || 10,
          con: m.con || 10,
          int: m.int || 10,
          wis: m.wis || 10,
          cha: m.cha || 10,
        },
        size:
          (m.size?.[0] || "M").toLowerCase() === "t"
            ? "tiny"
            : (m.size?.[0] || "M").toLowerCase() === "s"
              ? "small"
              : (m.size?.[0] || "M").toLowerCase() === "l"
                ? "large"
                : (m.size?.[0] || "M").toLowerCase() === "h"
                  ? "huge"
                  : (m.size?.[0] || "M").toLowerCase() === "g"
                    ? "gargantuan"
                    : "medium",
        type: creatureType,
        tier,
        actions,
      },
      filters: {
        challenge: parseCrNumber(cr),
        type: creatureType,
      },
    });
  }

  // Carry over synthetic spell-summoned creatures from SRD
  try {
    const srdCreatures =
      JSON.parse(await readFile(join(repoRoot, "packages/ruleset-5e-2014/catalogs/creatures.json"), "utf8")).entries ||
      [];
    const specialIds = new Set([
      "animated-object-tiny",
      "animated-object-small",
      "animated-object-medium",
      "animated-object-large",
      "animated-object-huge",
      "illusory-double",
      "phantom-steed",
      "enchanted-object",
      "arcane-hand",
      "polymorphed-object",
    ]);
    const existingIds = new Set(entries.map((e) => e.id));
    for (const c of srdCreatures) {
      if (specialIds.has(c.id) && !existingIds.has(c.id)) {
        entries.push(c);
      }
    }
  } catch (err) {
    console.warn("Could not load special SRD creatures:", err.message);
  }

  await writeCatalog("creatures.json", "creatures", entries);
}

function parseCrNumber(cr) {
  const clean = String(cr).replace(/\s+/g, "");
  if (clean === "1/8") return 0.125;
  if (clean === "1/4") return 0.25;
  if (clean === "1/2") return 0.5;
  const num = parseFloat(clean);
  return isNaN(num) ? 0 : num;
}

function mapCrToTier(cr) {
  const clean = String(cr).replace(/\s+/g, "");
  if (clean === "1/8") return "cr_1_8";
  if (clean === "1/4") return "cr_1_4";
  if (clean === "1/2") return "cr_1_2";
  const num = parseInt(clean, 10);
  if (!isNaN(num) && num >= 0 && num <= 30) {
    if (num <= 24 || num === 30) return `cr_${num}`;
  }
  return "cr_0";
}

async function buildLanguagesAndTools(dataDir, ownedSources) {
  const languages = [
    { id: "common", label: "Common", script: "Common" },
    { id: "draconic", label: "Draconic", script: "Draconic" },
    { id: "dwarvish", label: "Dwarvish", script: "Dwarvish" },
    { id: "elvish", label: "Elvish", script: "Elvish" },
    { id: "giant", label: "Giant", script: "Dwarvish" },
    { id: "gnomish", label: "Gnomish", script: "Dwarvish" },
    { id: "goblin", label: "Goblin", script: "Dwarvish" },
    { id: "halfling", label: "Halfling", script: "Common" },
    { id: "orc", label: "Orc", script: "Dwarvish" },
    { id: "abyssal", label: "Abyssal", script: "Infernal" },
    { id: "celestial", label: "Celestial", script: "Celestial" },
    { id: "deep-speech", label: "Deep Speech", script: "None" },
    { id: "infernal", label: "Infernal", script: "Infernal" },
    { id: "primordial", label: "Primordial", script: "Dwarvish" },
    { id: "sylvan", label: "Sylvan", script: "Elvish" },
    { id: "undercommon", label: "Undercommon", script: "Elvish" },
  ];

  const langEntries = languages.map((l) => ({
    id: l.id,
    label: l.label,
    rows: [
      {
        list: "proficiencies",
        values: {
          name: `Languages: ${l.label}`,
        },
      },
    ],
  }));
  await writeCatalog("languages.json", "languages", langEntries);

  const tools = [
    "Alchemist's Supplies",
    "Brewer's Supplies",
    "Calligrapher's Supplies",
    "Carpenter's Tools",
    "Cartographer's Tools",
    "Cobbler's Tools",
    "Cook's Utensils",
    "Glassblower's Tools",
    "Jeweler's Tools",
    "Leatherworker's Tools",
    "Mason's Tools",
    "Painter's Supplies",
    "Potter's Tools",
    "Smith's Tools",
    "Tinker's Tools",
    "Weaver's Tools",
    "Woodcarver's Tools",
    "Disguise Kit",
    "Forgery Kit",
    "Herbalism Kit",
    "Navigator's Tools",
    "Poisoner's Kit",
    "Thieves' Tools",
    "Dice Set",
    "Dragonchess Set",
    "Playing Card Set",
    "Three-Dragon Ante Set",
    "Bagpipes",
    "Drum",
    "Dulcimer",
    "Flute",
    "Lute",
    "Lyre",
    "Horn",
    "Pan Flute",
    "Shawm",
    "Viol",
  ];

  const toolEntries = tools.map((t) => ({
    id: toCatalogId(t),
    label: t,
    rows: [
      {
        list: "proficiencies",
        values: {
          name: `Tools: ${t}`,
        },
      },
    ],
    filters: {
      kind: "tool",
    },
  }));
  await writeCatalog("tools.json", "tools", toolEntries);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
