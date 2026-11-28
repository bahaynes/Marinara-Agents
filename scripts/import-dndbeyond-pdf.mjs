#!/usr/bin/env node

/**
 * Import a D&D Beyond Character Sheet PDF export (Producer: PDFsharp) into a valid
 * Marinara Engine ruleset sheet build (for 5e-2024 or 5e-2014).
 *
 * D&D Beyond exports form field values as /Annots widgets on each page (/T and /V)
 * rather than in the document root /AcroForm catalog.
 *
 * Usage:
 *   node scripts/import-dndbeyond-pdf.mjs <path-to-pdf> [--ruleset 5e-2024|5e-2014] [--out <output.json>]
 */

import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const KNOWN_LIST_CLASSES = new Set(["bard", "ranger", "sorcerer", "warlock"]);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

// pdfjs-dist lives in the sibling marinara-engine checkout's .pnpm store. Look from every ancestor directory
// (a worktree sits several levels below the checkout), or take PDFJS_PATH from the environment.
const PDFJS_REL = "marinara-engine/.pnpm/pdfjs-dist@5.4.296/node_modules/pdfjs-dist/legacy/build/pdf.mjs";
function findPdfjs() {
  if (process.env.PDFJS_PATH) return resolve(process.env.PDFJS_PATH);
  for (let dir = ROOT; dirname(dir) !== dir; dir = dirname(dir)) {
    const candidate = join(dir, "..", PDFJS_REL);
    if (existsSync(candidate)) return candidate;
  }
  return resolve(ROOT, "..", PDFJS_REL);
}
const PDFJS_PATH = findPdfjs();

const SKILL_MAP = Object.freeze({
  AcrobaticsProf: "acrobatics",
  AnimalHandlingProf: "animal_handling",
  ArcanaProf: "arcana",
  AthleticsProf: "athletics",
  DeceptionProf: "deception",
  HistoryProf: "history",
  InsightProf: "insight",
  IntimidationProf: "intimidation",
  InvestigationProf: "investigation",
  MedicineProf: "medicine",
  NatureProf: "nature",
  PerceptionProf: "perception",
  PerformanceProf: "performance",
  PersuasionProf: "persuasion",
  ReligionProf: "religion",
  SleightOfHandProf: "sleight_of_hand",
  StealthProf: "stealth",
  SurvivalProf: "survival",
});

const SAVE_MAP = Object.freeze({
  StrProf: "str_save",
  DexProf: "dex_save",
  ConProf: "con_save",
  IntProf: "int_save",
  WisProf: "wis_save",
  ChaProf: "cha_save",
});

const KNOWN_CLASSES = [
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

function parseInteger(val, fallback = 0) {
  if (typeof val === "number") return Math.round(val);
  if (!val) return fallback;
  const match = String(val).match(/[-+]?\d+/u);
  return match ? parseInt(match[0], 10) : fallback;
}

function parseSpeedString(speedStr) {
  const result = { speed: 30, fly_speed: 0, swim_speed: 0, climb_speed: 0 };
  if (!speedStr) return result;
  const str = String(speedStr);

  const walkMatch = str.match(/(\d+)\s*ft(?:\.|\s*\(Walking\))/i);
  if (walkMatch) result.speed = parseInt(walkMatch[1], 10);
  else {
    const rawNum = str.match(/^\s*(\d+)/);
    if (rawNum) result.speed = parseInt(rawNum[1], 10);
  }

  const flyMatch = str.match(/(\d+)\s*ft\.?\s*\(Flying\)/i);
  if (flyMatch) result.fly_speed = parseInt(flyMatch[1], 10);

  const swimMatch = str.match(/(\d+)\s*ft\.?\s*\(Swimming\)/i);
  if (swimMatch) result.swim_speed = parseInt(swimMatch[1], 10);

  const climbMatch = str.match(/(\d+)\s*ft\.?\s*\(Climbing\)/i);
  if (climbMatch) result.climb_speed = parseInt(climbMatch[1], 10);

  return result;
}

function parseClassLevelString(classLevelStr) {
  const levels = {};
  let firstClass = "";
  let secondClass = "";
  let primaryClass = "";

  if (!classLevelStr) return { levels, firstClass, secondClass, primaryClass };

  // D&D Beyond format: "Wizard 16" or "Fighter 3 / Wizard 13"
  const segments = String(classLevelStr).split(/\s*\/\s*/u);
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i].trim();
    const match = seg.match(/^([a-zA-Z\s-]+?)\s+(\d+)$/u);
    if (match) {
      const clsName = match[1].trim();
      const clsLevel = parseInt(match[2], 10);
      const lower = clsName.toLowerCase().replace(/[^a-z]/g, "");

      if (KNOWN_CLASSES.includes(lower)) {
        levels[`level_${lower}`] = clsLevel;
        if (!firstClass) {
          firstClass = lower;
          primaryClass = clsName;
        } else if (!secondClass) {
          secondClass = lower;
        }
      } else {
        levels["level_other"] = (levels["level_other"] || 0) + clsLevel;
      }
    }
  }

  return { levels, firstClass, secondClass, primaryClass };
}

function parseFeaturesText(featureBlocks) {
  const features = [];
  let currentClass = "";

  // The export splits one long text over FeaturesTraits1..6 mid-sentence; read them as one text.
  const joined = featureBlocks.filter(Boolean).reduce((all, next) => {
    const startsEntry = /^\s*(?:\*|\||===)/.test(next);
    return all ? all.replace(/\s+$/, "") + (startsEntry ? "\n" : " ") + next.replace(/^[ \t]+/, "") : next;
  }, "");
  for (const block of joined ? [joined] : []) {
    const lines = block.split("\n");
    let currentTitle = "";
    let currentDescLines = [];

    const flush = () => {
      if (currentTitle) {
        features.push({
          name: currentTitle,
          class: currentClass,
          text: currentDescLines.join("\n").trim(),
        });
        currentTitle = "";
        currentDescLines = [];
      }
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      const headerMatch = line.match(/^===\s*(.+?)\s*FEATURES\s*===/i);
      if (headerMatch) {
        flush();
        currentClass = headerMatch[1].trim().toLowerCase();
        continue;
      }
      if (/^===\s*FEATS\s*===/i.test(line)) {
        flush();
        currentClass = "feat";
        continue;
      }
      const speciesHeaderMatch = line.match(/^===\s*(.+?)\s*(?:SPECIES|RACE)\s*TRAITS\s*===/i);
      if (speciesHeaderMatch) {
        flush();
        currentClass = "species";
        continue;
      }

      if (line.startsWith("*")) {
        flush();
        // Extract title before any bullet or book source like • PHB-2024
        const titlePart = line
          .replace(/^\*\s*/, "")
          .split("•")[0]
          .trim();
        currentTitle = titlePart;
      } else if (currentTitle) {
        currentDescLines.push(rawLine);
      }
    }
    flush();
  }

  return features.flatMap(splitChoiceFeature);
}

// D&D Beyond prints a class's chosen options (invocations, metamagic) as `| Name • source` sub-entries inside
// one feature. Split them into their own rows so each choice is a feature of its own; the parent keeps its intro.
const CHOICE_FEATURES = /^(eldritch invocations|metamagic|maneuvers?)$/i;
function splitChoiceFeature(feature) {
  if (!CHOICE_FEATURES.test(feature.name)) return [feature];
  const parts = feature.text.split(/^\s*\|\s*(.+?)\s*•[^\n]*\n/m);
  if (parts.length < 3) return [feature];
  const rows = [{ ...feature, text: parts[0].trim() }];
  for (let i = 1; i < parts.length; i += 2) {
    rows.push({ name: parts[i].trim(), class: feature.class, text: (parts[i + 1] || "").trim() });
  }
  return rows;
}

const SPELL_ROW = /^spell(Header|Name)(\d+)$/;

/** Read every form field (first value per name, names trimmed: D&D Beyond leaves trailing spaces on some) and
 *  the page position of the spell header/name widgets, which is the only thing that says which level a row is. */
async function readPdfFields(pdfPath) {
  const pdfjs = await import(PDFJS_PATH);
  const fileBuf = await readFile(pdfPath);
  const pdfDoc = await pdfjs.getDocument({
    data: new Uint8Array(fileBuf),
    standardFontDataUrl: resolve(dirname(PDFJS_PATH), "../../standard_fonts/") + "/",
  }).promise;

  const fields = {};
  const layout = [];
  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    for (const a of await page.getAnnotations()) {
      const name = a.fieldName?.trim();
      if (!name) continue;
      if (fields[name] === undefined) fields[name] = a.fieldValue;
      const row = name.match(SPELL_ROW);
      if (row) layout.push({ page: pageNum, y: a.rect[3], kind: row[1], idx: Number(row[2]), value: a.fieldValue });
    }
  }
  return { fields, layout };
}

/** Spell level per `spellName<idx>`: the last `=== 1st LEVEL ===` / `=== CANTRIPS ===` header above it, reading
 *  pages in order and each page top to bottom (a page that continues a list carries no header of its own). */
export function spellLevelsFromLayout(layout) {
  const levels = new Map();
  let current = null;
  for (const item of [...layout].sort((a, b) => a.page - b.page || b.y - a.y)) {
    if (item.kind === "Header") {
      const text = String(item.value || "");
      const ordinal = text.match(/(\d+)(?:st|nd|rd|th)\s+LEVEL/i);
      current = ordinal ? Number(ordinal[1]) : /CANTRIP/i.test(text) ? 0 : current;
    } else if (current !== null) {
      levels.set(item.idx, current);
    }
  }
  return levels;
}

const DAMAGE_TYPES = [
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
];

const abilityMod = (score) => Math.floor((score - 10) / 2);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const cut = (text, max) => (text.length <= max ? text : text.slice(0, max - 1).trimEnd() + "…");

/** "1d6-1 Bludgeoning" -> dice without the ability modifier baked in, and the damage type. */
function parseDamage(text) {
  const m = String(text || "").match(/^\s*(\d+d\d+|\d+)\s*(?:[+-]\s*\d+)?\s*(.*)$/i);
  return m
    ? {
        dice: m[1],
        type: m[2]
          .trim()
          .toLowerCase()
          .split(/[\s,(/]/)[0],
      }
    : { dice: "", type: "" };
}

/** Split a D&D Beyond `=== ARMOR ===` ... `=== LANGUAGES ===` block into one row per item. */
function parseProficiencies(profLang) {
  const prefixes = { ARMOR: "Armor", WEAPONS: "Weapons", TOOLS: "Tools", LANGUAGES: "Languages" };
  const rows = [];
  const re = /===\s*(ARMOR|WEAPONS|TOOLS|LANGUAGES)\s*===\s*\n([\s\S]*?)(?====|$)/gi;
  for (const m of profLang.matchAll(re)) {
    const prefix = prefixes[m[1].toUpperCase()];
    for (const item of m[2].split(/[,\n]/)) {
      const name = item.replace(/\([^)]*\)/g, "").trim();
      if (name) rows.push({ name: cut(`${prefix}: ${name}`, 80) });
    }
  }
  return rows;
}

const BOILERPLATE = /Activate [^.]*? by clicking on this feature[^.]*\.(?:\s*Deselect it[^.]*\.)?/gi;
function cleanFeatureText(text) {
  const clean = text.replace(BOILERPLATE, " ").replace(/\s+/g, " ").trim();
  if (clean.length <= 800) return clean;
  const head = clean.slice(0, 799);
  const sentence = head.lastIndexOf(". ");
  return sentence > 400 ? head.slice(0, sentence + 1) : cut(clean, 800);
}

/** Numeric/typed columns a feature row can fill from its own text. */
function featureExtras(feature, defenseTypes) {
  const extras = {};
  const feet = /^(?:superior )?darkvision$/i.test(feature.name) && feature.text.match(/(\d+)\s*(?:feet|ft)/i);
  if (feet) extras.darkvision = parseInt(feet[1], 10);
  for (const m of feature.text.matchAll(/\b(?:have|has|gain|gains)\s+resistances?\s+to\s+([^.•]*)/gi)) {
    const found = DAMAGE_TYPES.filter((t) => new RegExp(`\\b${t}\\b`, "i").test(m[1]));
    // "Fire damage or Poison damage" is a choice only the sheet's Defenses field settles.
    const chosen = /\bor\b/i.test(m[1]) ? found.filter((t) => defenseTypes.includes(t)) : found;
    if (chosen.length) extras.resist = chosen.join(", ");
  }
  return extras;
}

export async function importDndBeyondPdf(pdfPath, options = {}) {
  const { fields, layout } = await readPdfFields(pdfPath);
  return importDndBeyondFields(fields, layout, options);
}

/** Build the envelope from already-read form fields (`fields`) and spell widget positions (`layout`). */
export async function importDndBeyondFields(rawFields, layout = [], options = {}) {
  const rulesetId = options.ruleset || "5e-2024";
  const rulesetDoc = JSON.parse(await readFile(join(ROOT, "packages", `ruleset-${rulesetId}`, "ruleset.json"), "utf8"));

  // 1. Meta & Core
  const characterName = rawFields.CharacterName || "Unknown Character";
  const race = rawFields.RACE || "";
  const background = rawFields.BACKGROUND || "";
  const alignment = rawFields.ALIGNMENT || "";

  // 2. Classes & Levels
  const { levels, firstClass, secondClass, primaryClass } = parseClassLevelString(rawFields["CLASS  LEVEL"]);

  // 3. Ability Scores
  const abilities = {
    str: parseInteger(rawFields.STR, 10),
    dex: parseInteger(rawFields.DEX, 10),
    con: parseInteger(rawFields.CON, 10),
    int: parseInteger(rawFields.INT, 10),
    wis: parseInteger(rawFields.WIS, 10),
    cha: parseInteger(rawFields.CHA, 10),
  };

  // 4. Saving Throws
  const saves = {};
  for (const [pdfField, saveId] of Object.entries(SAVE_MAP)) {
    const val = String(rawFields[pdfField] || "").trim();
    if (val.includes("•") || val.toUpperCase() === "P" || val.toLowerCase() === "true") {
      saves[saveId] = "proficient";
    } else {
      saves[saveId] = "none";
    }
  }

  // 5. Skills
  const skills = {};
  for (const [pdfField, skillId] of Object.entries(SKILL_MAP)) {
    const val = String(rawFields[pdfField] || "")
      .trim()
      .toUpperCase();
    if (val === "E") {
      skills[skillId] = "expertise";
    } else if (val === "P") {
      skills[skillId] = "proficient";
    } else {
      skills[skillId] = "none";
    }
  }

  // 6. Combat / Defenses / Speed
  const speeds = parseSpeedString(rawFields.Speed);
  const hpMax = parseInteger(rawFields.MaxHP, 10);
  const ac = parseInteger(rawFields.AC, 10);

  // 7. Weapon Training determination
  let weaponTraining = "simple_martial";
  const profLang = String(rawFields.ProficienciesLang || "");
  if (/simple weapons/i.test(profLang) && !/martial weapons/i.test(profLang)) {
    weaponTraining = "simple_named";
  }

  // 8. Spellcasting ability determination
  let spellcastingAbility = "none";
  const scAbilityVal = String(rawFields.spellCastingAbility0 || "")
    .trim()
    .toLowerCase();
  if (["str", "dex", "con", "int", "wis", "cha"].includes(scAbilityVal)) {
    spellcastingAbility = scAbilityVal;
  } else if (firstClass === "wizard" || firstClass === "artificer") {
    spellcastingAbility = "int";
  } else if (["cleric", "druid", "ranger"].includes(firstClass)) {
    spellcastingAbility = "wis";
  } else if (["bard", "paladin", "sorcerer", "warlock"].includes(firstClass)) {
    spellcastingAbility = "cha";
  }

  // 9. Subclass detection from features text
  let detectedSubclass = "";
  const featBlocks = [
    rawFields.FeaturesTraits1,
    rawFields.FeaturesTraits2,
    rawFields.FeaturesTraits3,
    rawFields.FeaturesTraits4,
    rawFields.FeaturesTraits5,
    rawFields.FeaturesTraits6,
  ];
  for (const b of featBlocks) {
    if (!b) continue;
    const subMatch = b.match(/\|\s*([A-Za-z\s]+?)\s*(?:\([A-Za-z0-9-]+\))?\s*\n/);
    const orderMatch = b.match(
      /(?:Order of [A-Za-z]+|School of [A-Za-z]+|Circle of [A-Za-z]+|College of [A-Za-z]+|Oath of [A-Za-z]+|Domain)/i,
    );
    if (orderMatch) {
      detectedSubclass = orderMatch[0].trim();
      break;
    }
  }

  const totalLevel = Object.values(levels).reduce((sum, n) => sum + n, 0);
  const proficiencyBonus = 2 + Math.floor((Math.max(totalLevel, 1) - 1) / 4);

  // 10. Spells list
  const catalogRows = async (catalog) => {
    try {
      const doc = JSON.parse(
        await readFile(join(ROOT, "packages", `ruleset-${rulesetId}`, "catalogs", catalog), "utf8"),
      );
      return new Map(doc.entries.map((e) => [e.label.toLowerCase(), e.rows[0].values]));
    } catch {
      return new Map(); // No catalog for this ruleset: fall back to what the sheet itself says.
    }
  };
  const spellCatalog = await catalogRows("spells.json");
  const spellClasses = new Set(
    rulesetDoc.sheet.lists.find((l) => l.id === "spells").columns.find((c) => c.id === "class").values,
  );
  const headerLevels = spellLevelsFromLayout(layout);

  const spells = [];
  const spellByName = new Map();
  const spellAttack = new Map(); // lower-case name -> { bonus, range } for spells that roll to hit
  for (let sIdx = 0; sIdx <= 199; sIdx++) {
    const rawName = rawFields[`spellName${sIdx}`]?.trim();
    if (!rawName) continue;
    const name = rawName.replace(/\s*\[R\]\s*$/i, "").trim();
    const key = name.toLowerCase();
    const catalogEntry = spellCatalog.get(key);
    // D&D Beyond: "O" = not prepared, "P" = always prepared, any filled marker = prepared. Cantrips need no preparing.
    // Known-list classes (bard, ranger, sorcerer, warlock) print only the spells they have, all as "O": those are prepared.
    const marker = String(rawFields[`spellPrepared${sIdx}`] || "").trim();
    const level = headerLevels.get(sIdx) ?? catalogEntry?.level ?? 0;
    const prepared =
      level === 0 ||
      /always prepared/i.test(rawFields[`spellSource${sIdx}`] || "") ||
      KNOWN_LIST_CLASSES.has(
        String(rawFields[`spellSource${sIdx}`] || "")
          .trim()
          .toLowerCase(),
      ) ||
      !["", "O", "0", "false", "-", "--"].includes(marker);

    const existing = spellByName.get(key);
    if (existing) {
      existing.prepared ||= prepared; // an always-prepared copy beats the ordinary one
      continue;
    }
    const source = String(rawFields[`spellSource${sIdx}`] || "").toLowerCase();
    const row = {
      name: cut(name, 80),
      class: spellClasses.has(source) ? source : spellClasses.has(firstClass) ? firstClass : "any",
      level,
      prepared,
      ritual: /\[R\]\s*$/i.test(rawName) || (catalogEntry?.ritual ?? false),
      concentration:
        /concentration/i.test(rawFields[`spellDuration${sIdx}`] || "") || (catalogEntry?.concentration ?? false),
      notes: cut(String(rawFields[`spellNotes${sIdx}`] || "").trim(), 300),
    };
    if (key === "eldritch blast") row.eldritch_blast = 1;
    spells.push(row);
    spellByName.set(key, row);
    const hit = String(rawFields[`spellSaveHit${sIdx}`] || "").trim();
    if (/^[+-]\d+$/.test(hit))
      spellAttack.set(key, { bonus: parseInt(hit, 10), range: String(rawFields[`spellRange${sIdx}`] || "") });
  }

  // 11. Attacks list
  const weaponCatalog = await catalogRows("weapons.json");
  const attacks = [];
  for (let i = 1; i <= 12; i++) {
    const wpnName = rawFields[i === 1 ? "Wpn Name" : `Wpn Name ${i}`]?.trim();
    if (!wpnName) continue;
    const { dice, type } = parseDamage(rawFields[`Wpn${i} Damage`]);
    if (!dice || Number(dice) === 0) continue; // "Unarmed Strike" prints 0 damage with a low Strength

    const notes = String(rawFields[`Wpn Notes ${i}`] || "");
    const spell = spellAttack.get(wpnName.toLowerCase());
    const catalogWeapon = spell ? undefined : weaponCatalog.get(wpnName.toLowerCase());
    const rangeNote = notes.match(/Range \((\d+)(?:\/(\d+))?\)/i);
    const ranged = !!rangeNote || /ammunition|thrown/i.test(notes);

    let row;
    if (spell) {
      const feet = parseInteger(spell.range.match(/(\d+)\s*(?:ft|feet)/i)?.[1], 0);
      row = {
        ability: spellcastingAbility === "none" ? "str" : spellcastingAbility,
        finesse_or_ranged: false, // Sneak Attack and kin ask for a weapon
        loading: false,
        reach: feet ? 0 : 5,
        range: feet,
        long_range: 0,
      };
    } else {
      // The weapons catalog's ability/finesse/reach are generic (str, 5 ft.), so only its ranges are used.
      const finesse = /finesse/i.test(notes) || /\b(?:dagger|dart|rapier|scimitar|shortsword|whip)\b/i.test(wpnName);
      const shoots = /ammunition/i.test(notes) || /bow|sling|blowgun/i.test(wpnName);
      const catalogRange = catalogWeapon ?? {};
      // A feature attack the name doesn't explain (e.g. "Bardic Damage"): take the ability whose mod + proficiency is
      // the printed to-hit, Strength first.
      const printedHit = parseInteger(rawFields[`Wpn${i} AtkBonus`], NaN);
      const fits = ["str", "dex", spellcastingAbility].find(
        (ab) => ab && ab !== "none" && abilityMod(abilities[ab]) + proficiencyBonus === printedHit,
      );
      row = {
        ability: finesse ? "finesse" : shoots ? "dex" : (fits ?? "str"),
        finesse_or_ranged: finesse || shoots || ranged,
        loading: /loading/i.test(notes),
        reach: shoots ? 0 : /\breach\b/i.test(notes) ? 10 : 5,
        range: rangeNote ? parseInt(rangeNote[1], 10) : (catalogRange.range ?? 0),
        long_range: rangeNote?.[2] ? parseInt(rangeNote[2], 10) : (catalogRange.long_range ?? 0),
      };
    }
    // The to-hit the sheet prints is ability + proficiency + whatever else; only the "else" belongs in `bonus`.
    const mod =
      row.ability === "finesse"
        ? Math.max(abilityMod(abilities.str), abilityMod(abilities.dex))
        : abilityMod(abilities[row.ability]);
    const printed = spell ? spell.bonus : parseInteger(rawFields[`Wpn${i} AtkBonus`], mod + proficiencyBonus);

    attacks.push({
      name: cut(wpnName, 80),
      ability: row.ability,
      proficient: true,
      finesse_or_ranged: row.finesse_or_ranged,
      loading: row.loading,
      bonus: clamp(printed - mod - proficiencyBonus, -5, 10),
      damage: dice,
      damage_type: cut(type, 30),
      reach: row.reach,
      range: row.range,
      long_range: row.long_range,
    });
  }

  // 12. Features list
  const defenseTypes = DAMAGE_TYPES.filter((t) =>
    new RegExp(`resistances?[^\\n]*\\b${t}\\b`, "i").test(rawFields.Defenses || ""),
  );
  const parsedFeatures = parseFeaturesText(featBlocks);
  // The "<Class> Subclass" feature names the real subclass ("| Celestial Patron"); the regex above only guesses.
  const subclassFeature = parsedFeatures.find((f) => /\bsubclass$/i.test(f.name) && /^\s*\|\s*\S/.test(f.text));
  if (subclassFeature)
    detectedSubclass = subclassFeature.text
      .replace(/^\s*\|\s*/, "")
      .split("\n")[0]
      .trim();
  const features = parsedFeatures.map((f) => ({
    name: cut(f.name, 80),
    class: cut(f.class, 40),
    text: cleanFeatureText(f.text),
    ...featureExtras(f, defenseTypes),
  }));

  // 13. Proficiencies list: one row per armor, weapon group, tool and language
  const proficiencies = parseProficiencies(profLang);

  // 14. Equipment & Inventory
  const inventory = [];
  for (let eqIdx = 0; eqIdx <= 50; eqIdx++) {
    const eqName = rawFields[`Eq Name${eqIdx}`];
    if (!eqName || !eqName.trim()) continue;
    inventory.push({
      name: eqName.trim(),
      quantity: parseInteger(rawFields[`Eq Qty${eqIdx}`], 1),
      weight: rawFields[`Eq Weight${eqIdx}`] || "--",
    });
  }

  // 15. Currencies
  const currencies = {
    cp: parseInteger(rawFields.CP, 0),
    sp: parseInteger(rawFields.SP, 0),
    ep: parseInteger(rawFields.EP, 0),
    gp: parseInteger(rawFields.GP, 0),
    pp: parseInteger(rawFields.PP, 0),
  };

  const fields = {
    ...levels,
    class: primaryClass || "Wizard",
    first_class: firstClass || "wizard",
    subclass: detectedSubclass,
    race,
    background,
    alignment,
    speed: speeds.speed,
    fly_speed: speeds.fly_speed,
    swim_speed: speeds.swim_speed,
    climb_speed: speeds.climb_speed,
    hp_max: hpMax,
    ac,
    spellcasting_ability: spellcastingAbility,
    weapon_training: weaponTraining,
  };
  if (secondClass) fields.second_class = secondClass;

  const build = {
    abilities,
    skills,
    saves,
    bonuses: {},
    fields,
    lists: {
      attacks,
      spells,
      features,
      proficiencies,
      counters: [],
    },
  };

  // 16. Validate against ruleset evaluation
  let evaluation = null;
  try {
    const sheetEvaluator =
      rulesetId === "5e-2024"
        ? (await import("./ruleset-5e-2024-sheet.mjs")).evaluateSheet
        : (await import("./ruleset-5e-sheet.mjs")).evaluateSheet;
    evaluation = sheetEvaluator(rulesetDoc, build);
  } catch (err) {
    console.warn(`Evaluation warning for ${rulesetId}:`, err.message);
  }

  return {
    v: rulesetDoc.sheet.version,
    rulesetId,
    characterName,
    build,
    inventory,
    currencies,
    evaluation: evaluation
      ? {
          level: evaluation.derived("level"),
          proficiencyBonus,
        }
      : null,
  };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
    console.log(`
Usage:
  node scripts/import-dndbeyond-pdf.mjs <pdf-path> [options]

Options:
  --ruleset <id>    Target ruleset: 5e-2024 (default) or 5e-2014
  --out <file.json> Save imported ruleset sheet envelope to JSON file
`);
    process.exit(0);
  }

  const pdfPath = resolve(args[0]);
  let ruleset = "5e-2024";
  let outFile = null;

  for (let i = 1; i < args.length; i++) {
    if (args[i] === "--ruleset" && args[i + 1]) {
      ruleset = args[++i];
    } else if (args[i] === "--out" && args[i + 1]) {
      outFile = resolve(args[++i]);
    }
  }

  console.log(`Importing D&D Beyond PDF: ${pdfPath}`);
  console.log(`Target Ruleset: ${ruleset}`);

  const envelope = await importDndBeyondPdf(pdfPath, { ruleset });

  console.log("\nCharacter Imported Successfully:");
  console.log(`  Name:        ${envelope.characterName}`);
  console.log(
    `  Class:       ${envelope.build.fields.class} (Level ${envelope.build.fields[`level_${envelope.build.fields.first_class}`]})`,
  );
  console.log(`  Subclass:    ${envelope.build.fields.subclass || "None"}`);
  console.log(`  Species:     ${envelope.build.fields.race}`);
  console.log(`  Background:  ${envelope.build.fields.background}`);
  console.log(
    `  Abilities:   STR ${envelope.build.abilities.str}, DEX ${envelope.build.abilities.dex}, CON ${envelope.build.abilities.con}, INT ${envelope.build.abilities.int}, WIS ${envelope.build.abilities.wis}, CHA ${envelope.build.abilities.cha}`,
  );
  console.log(
    `  HP Max:      ${envelope.build.fields.hp_max}, AC: ${envelope.build.fields.ac}, Speed: ${envelope.build.fields.speed}`,
  );
  console.log(`  Attacks:     ${envelope.build.lists.attacks.length} attack(s)`);
  console.log(`  Spells:      ${envelope.build.lists.spells.length} spell(s)`);
  console.log(`  Features:    ${envelope.build.lists.features.length} feature(s)`);
  console.log(`  Inventory:   ${envelope.inventory.length} item(s)`);
  console.log(
    `  Currency:    ${envelope.currencies.gp} GP, ${envelope.currencies.sp} SP, ${envelope.currencies.cp} CP`,
  );

  if (outFile) {
    await writeFile(outFile, JSON.stringify(envelope, null, 2), "utf8");
    console.log(`\nSaved ruleset sheet envelope to: ${outFile}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("Import failed:", err);
    process.exit(1);
  });
}
