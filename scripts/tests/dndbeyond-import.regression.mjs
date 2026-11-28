import assert from "node:assert/strict";
import { importDndBeyondFields, spellLevelsFromLayout } from "../import-dndbeyond-pdf.mjs";

// A synthetic D&D Beyond export: field values only, laid out as the real export is (headers are widgets whose
// page position, not their index, says which spell rows they cover; page 2 continues the list without a header).
const spells = [
  // [name, prepared marker, source, duration, saveHit, range]
  ["Spark", "O", "Wizard", "Instantaneous", "+8", "120 ft."],
  ["Mend", "P", "Tinker (Always Prepared)", "Instantaneous", "--", "Touch"],
  ["Bubble", "O", "Wizard", "Concentration, up to 1 minute", "--", "Self"],
  ["Detect Stuff [R]", "O", "Wizard", "Concentration, up to 10 minutes", "--", "Self"],
  ["Glow", "X", "Wizard", "1 hour", "--", "Self"],
  ["Glow", "P", "Map Spells (Always Prepared)", "1 hour", "--", "Self"],
  ["Sturdy", "O", "Wizard", "1 hour", "--", "Self"],
];
const fields = {
  CharacterName: "Test Subject",
  "CLASS  LEVEL": "Wizard 9",
  STR: "8",
  DEX: "14",
  CON: "14",
  INT: "18",
  WIS: "10",
  CHA: "10",
  AC: "15",
  MaxHP: "50",
  Speed: "30 ft. (Walking)",
  Defenses: "Resistances - Fire",
  spellCastingAbility0: "INT",
  ProficienciesLang:
    "=== ARMOR === \nLight Armor, Shields \n\n=== WEAPONS === \nSimple Weapons \n\n=== TOOLS === \nThieves' Tools, Smith's Tools \n\n=== LANGUAGES === \nCommon (WoW), Dwarven",
  "Wpn Name": "Quarterstaff",
  "Wpn1 AtkBonus": "+4",
  "Wpn1 Damage": "1d6-1 Bludgeoning",
  "Wpn Notes 1": "Simple, Versatile",
  "Wpn Name 2": "Spark",
  "Wpn2 AtkBonus": "+8",
  "Wpn2 Damage": "2d10 Fire",
  "Wpn Name 3": "Unarmed Strike",
  "Wpn3 AtkBonus": "+3",
  "Wpn3 Damage": "0 Bludgeoning",
  "Wpn Name 4": "Shortbow",
  "Wpn4 AtkBonus": "+6",
  "Wpn4 Damage": "1d6+2 Piercing",
  FeaturesTraits1:
    "=== WIZARD FEATURES === \n\n* Arcane Recovery • PHB 5 \nYou regain slots. Activate Arcane Recovery by clicking on this feature and selecting it. Deselect it to undo. \n\n* Long One • PHB 6 \n" +
    "Sentence one. ".repeat(80),
  FeaturesTraits2:
    "tail of the long one. \n\n=== SPECIES TRAITS === \n\n* Darkvision • PHB 7 \nYou have Darkvision with a range of 60 feet. \n\n* Fire Pact • PHB 8 \nYou have Resistance to Fire damage or Poison damage. You gain Darkvision with a range of 30 ft.\n\n* Fire Eater • PHB 9 \nSpells you cast ignore Resistance to Fire damage.",
};
const layout = [];
spells.forEach(([name, prepared, source, duration, hit, range], i) => {
  Object.assign(fields, {
    [`spellName${i}`]: name,
    [`spellPrepared${i}`]: prepared,
    [`spellSource${i}`]: source,
    [`spellDuration${i}`]: duration,
    [`spellSaveHit${i}`]: hit,
    [`spellRange${i}`]: range,
  });
});
// Rows 0-1 cantrips, 2-4 first level (page 1, top down); rows 5-6 continue the list on page 2 under no header.
const place = (page, y, kind, idx, value) => layout.push({ page, y, kind, idx, value });
place(1, 600, "Header", 0, "=== CANTRIPS ===");
place(1, 590, "Name", 0);
place(1, 580, "Name", 1);
place(1, 560, "Header", 1, "=== 1st LEVEL ===");
place(1, 550, "Name", 2);
place(1, 540, "Name", 3);
place(1, 530, "Name", 4);
place(1, 100, "Header", 2, "=== 2nd LEVEL ===");
place(1, 90, "Name", 5);
place(2, 600, "Name", 6);

assert.deepEqual(
  [...spellLevelsFromLayout(layout)],
  [
    [0, 0],
    [1, 0],
    [2, 1],
    [3, 1],
    [4, 1],
    [5, 2],
    [6, 2],
  ],
);

const { build, evaluation } = await importDndBeyondFields(fields, layout, { ruleset: "5e-2024" });
const byName = new Map(build.lists.spells.map((s) => [s.name, s]));

// Levels follow the headers; "O" is not prepared, "P" and cantrips are; the duplicate merges prepared=true.
assert.equal(build.lists.spells.length, 6);
assert.deepEqual(
  build.lists.spells.map((s) => [s.name, s.level, s.prepared]),
  [
    ["Spark", 0, true],
    ["Mend", 0, true],
    ["Bubble", 1, false],
    ["Detect Stuff", 1, false],
    ["Glow", 1, true],
    ["Sturdy", 2, false],
  ],
);
assert.equal(byName.get("Detect Stuff").ritual, true);
assert.equal(byName.get("Detect Stuff").concentration, true);
assert.equal(byName.get("Glow").concentration, false);
assert.equal(byName.get("Mend").class, "wizard"); // a feature source is not a class

// Attacks: no ability modifier in the dice, type from the text, spell attacks use the casting ability.
assert.deepEqual(
  build.lists.attacks.map((a) => [a.name, a.ability, a.damage, a.damage_type, a.range, a.bonus]),
  [
    ["Quarterstaff", "str", "1d6", "bludgeoning", 0, 1],
    ["Spark", "int", "2d10", "fire", 120, 0],
    ["Shortbow", "dex", "1d6", "piercing", 80, 0],
  ],
);

// Proficiencies are one row per item, none over the column limit.
assert.deepEqual(
  build.lists.proficiencies.map((p) => p.name),
  [
    "Armor: Light Armor",
    "Armor: Shields",
    "Weapons: Simple Weapons",
    "Tools: Thieves' Tools",
    "Tools: Smith's Tools",
    "Languages: Common",
    "Languages: Dwarven",
  ],
);

assert.equal(evaluation.level, 9);
assert.equal(evaluation.proficiencyBonus, 4);

const feature = new Map(build.lists.features.map((f) => [f.name, f]));
assert.equal(feature.get("Arcane Recovery").text, "You regain slots.");
assert.ok(feature.get("Long One").text.length <= 800);
assert.equal(feature.get("Darkvision").darkvision, 60);
assert.equal(feature.get("Fire Pact").darkvision, undefined);
assert.equal(feature.get("Fire Pact").resist, "fire"); // the choice is settled by the Defenses field
assert.equal(feature.get("Fire Eater").resist, undefined); // ignoring resistance is not having it

// A known-list caster prints only the spells it has, all "O": they are prepared. A feature attack the name doesn't
// explain takes the ability whose mod + proficiency is the printed to-hit.
{
  const bard = {
    CharacterName: "Test Bard",
    "CLASS  LEVEL": "Bard 5",
    STR: "10",
    DEX: "16",
    CON: "14",
    INT: "8",
    WIS: "8",
    CHA: "18",
    spellCastingAbility0: "CHA",
    spellName0: "Song",
    spellPrepared0: "O",
    spellSource0: "Bard",
    "Wpn Name": "Footwork Strike",
    "Wpn1 AtkBonus": "+6",
    "Wpn1 Damage": "1d8+3 Bludgeoning",
  };
  const { build: bardBuild } = await importDndBeyondFields(
    bard,
    [
      { page: 1, y: 600, kind: "Header", idx: 0, value: "=== 1st LEVEL ===" },
      { page: 1, y: 590, kind: "Name", idx: 0 },
    ],
    { ruleset: "5e-2024" },
  );
  assert.equal(bardBuild.lists.spells[0].prepared, true);
  assert.equal(bardBuild.lists.attacks[0].ability, "dex");
}

console.log("dndbeyond import: ok");
