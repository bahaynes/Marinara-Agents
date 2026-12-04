// 5etools magic-item data -> the Engine's catalog item fields, with no LLM and no hand table.
//
// Two sources, each only where it says something, in this order (the later one wins a field):
//   1. 2014: the hand-built SRD item of the same id (packages/ruleset-5e-2014), its structure kept.
//      2024 reworded many items, so every field taken from it is listed in `from2014` for review.
//   2. 5etools typed fields on the 2024 item: attunement, charges and recharge, AC / save / spell
//      bonuses, resistances, condition immunities, set ability scores, attached spells.
// Foundry's activities (foundry-items.json) are read only for the save DC of a spell an item casts:
// most name a use with nothing the Engine can run (a utility use must leave a zone, teleport, call or
// cast), and the rest repeat the 2014 uses.
// What none of them carries stays prose; `gaps` names it for the digest. `itemTexts` then gives each
// use its words and leaves the summary what the uses do not say.

const RECHARGE_RESTS = { dawn: ["long"], dusk: ["long"], midnight: ["long"], restLong: ["long"], restShort: ["short"] };
const HELD_TYPES = new Set(["WD", "RD", "SCF"]);
const typeCode = (it) => (it.type ?? "").split("|")[0];
const spellId = (ref) =>
  ref
    .split("|")[0]
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const diceOf = (text) => /\{@dice ([^}]+)\}/.exec(String(text))?.[1].replace(/\s+/g, "");
// Not copied from 2014: what the caller keeps, the seller theater (it names items 2024 lacks, as the
// builder already found), and forms into 2014-only items.
const SKIP_2014 = ["category", "rarity", "tags", "cost", "stats", "passesFor", "tells", "foolsReveal", "forms"];
const oneLine = (text) => text.replace(/\s+/g, " ").trim();
const TEXT_MAX = 300;
/** Text cut to fit at its last sentence end, as the Engine cuts a summary: a stand-in until the
 *  trim pass words it properly. */
const cut = (text) => {
  if (text.length <= TEXT_MAX) return text;
  const head = text.slice(0, TEXT_MAX);
  const end = head.lastIndexOf(". ");
  return end > TEXT_MAX / 4 ? head.slice(0, end + 1) : `${head.slice(0, TEXT_MAX - 1).trimEnd()}…`;
};
const signed = (text) => Number(String(text).replace(/^\+/, ""));

// The item fields an item use may not carry: a spell's slot cost and its upcasting steps.
const SPELL_ONLY = [
  "cost",
  "perCostStep",
  "targetsPerCostStep",
  "check",
  "summons",
  "scales",
  "conjures",
  "standard",
  "rider",
  "components",
  "ritual",
  "material",
  "takes",
];

/** The save DC an item's spell is cast at: Foundry's number for that spell, else the item's words
 *  ("your spell save DC", or the one DC it prints), else undefined and the use is not built. */
function spellDifficulty(ref, it, foundry) {
  const cast = foundry?.activities?.find((one) => one.spell?.uuid === `@spell[${ref}]`);
  if (cast?.spell?.challenge?.save) return { saveDifficulty: Number(cast.spell.challenge.save) };
  const text = JSON.stringify(it.entries ?? []);
  if (/your spell save DC/i.test(text)) return { sheetDifficulty: { derived: "spell_save_dc" } };
  const printed = [...new Set([...text.matchAll(/\{@dc (\d+)\}/g)].map((match) => match[1]))];
  return printed.length === 1 ? { saveDifficulty: Number(printed[0]) } : undefined;
}

/** One attached spell as an item use: the spell catalog's own mechanics, cast from the item. */
function spellUse(ref, spells, it, foundry, budget = "action") {
  const spell = spells.get(spellId(ref));
  // A utility spell only reads cast from a sheet; an item gives it in words (the digest).
  if (!spell?.mechanics || spell.mechanics.kind === "utility") return undefined;
  const use = { ...spell.mechanics, budget, casts: "spells" };
  for (const key of SPELL_ONLY) delete use[key];
  // Targets spread within a distance only where more than one is aimed at, which upcasting gave.
  if (use.targetsWithin !== undefined && !((use.targetCount ?? 1) > 1)) delete use.targetsWithin;
  if (use.area?.sizePerCostStep !== undefined) {
    const { sizePerCostStep: _step, ...area } = use.area;
    use.area = area;
  }
  if (use.save || use.applies?.some((entry) => entry.saveEnds)) {
    const difficulty = spellDifficulty(ref, it, foundry);
    if (!difficulty) return undefined;
    Object.assign(use, difficulty);
  }
  // The spell's own words, which the catalog already holds to a line of 300.
  if (spell.summary) use.text = oneLine(spell.summary);
  return { label: spell.label, use };
}

/** Attunement as `binds`: a class list read off the sheet's class levels, any one of them. */
function bindsOf(it) {
  if (!it.reqAttune) return undefined;
  const binds = {};
  if (typeof it.reqAttune === "string") binds.restriction = `Requires attunement ${it.reqAttune}`.slice(0, 200);
  const classes = (it.reqAttuneTags ?? []).map((tag) => tag.class?.split("|")[0]).filter(Boolean);
  if (classes.length) {
    binds.needs = classes.map((cls) => ({ value: { field: `level_${cls}` }, atLeast: 1 }));
    if (classes.length > 1) binds.needsAny = true;
  } else if ((it.reqAttuneTags ?? []).some((tag) => tag.spellcasting)) {
    binds.needs = [{ value: { derived: "max_spell_level" }, atLeast: 1 }];
  }
  return binds;
}

/**
 * The Engine fields for one 5etools magic item. `base2014` is the 2014 catalog item of the same id
 * or undefined; `foundry` its foundry-items.json row (read only for a spell's save DC); `spells` the
 * 2024 spell catalog by id; `creatures` the ids of the 2024 bestiary. Returns `{ item, from2014, from5etools, gaps }`: `item` holds only the
 * mechanics (the caller keeps category, rarity, weight), the rest say where each field came from.
 */
export function itemMechanics(it, { base2014, foundry, spells, creatures }) {
  const item = {};
  const from2014 = [];
  const from5etools = [];
  const gaps = [];
  const set = (key, value, list) => {
    item[key] = value;
    if (!list.includes(key)) list.push(key);
    for (const other of [from2014, from5etools])
      if (other !== list && other.includes(key)) other.splice(other.indexOf(key), 1);
  };

  // 1. The 2014 structure, as a starting point. A use that calls a creature this edition's bestiary
  // lacks is left out (the 2014 Broom of Flying becomes a "flying broom"; 2024's does not).
  // Every mechanic key at once: 2014's fields lean on each other (absorbing spends charges, a rolled
  // use needs its table), so a part of them may not read.
  // All of it or none: its fields lean on each other, so a part of them may not read.
  const lacks = [...JSON.stringify(base2014 ?? {}).matchAll(/"creatures\/([a-z0-9-]+)"/g)]
    .map((match) => match[1])
    .filter((id) => !creatures?.has(id));
  if (lacks.length) gaps.push(`2014 rules not used: they call ${lacks.join(", ")}, not in this bestiary`);
  else
    for (const [key, value] of Object.entries(base2014 ?? {}))
      if (!SKIP_2014.includes(key)) set(key, structuredClone(value), from2014);
  if (base2014?.stats) {
    const { weight: _weight, ...bonuses } = base2014.stats;
    if (Object.keys(bonuses).length) set("stats", bonuses, from2014);
  }

  // 2. 5etools typed fields on the 2024 item.
  const binds = bindsOf(it);
  if (binds) set("binds", binds, from5etools);
  const stats = { ...(item.stats ?? {}) };
  if (it.bonusAc) stats.ac_bonus = signed(it.bonusAc);
  if (it.bonusSpellAttack) stats.spell_attack_bonus = signed(it.bonusSpellAttack);
  if (it.bonusSpellSaveDc) stats.spell_dc_bonus = signed(it.bonusSpellSaveDc);
  if (it.bonusAc || it.bonusSpellAttack || it.bonusSpellSaveDc) set("stats", stats, from5etools);
  const worn = { ...(item.worn ?? {}) };
  let wornChanged = false;
  const modifiers = [];
  if (it.bonusSavingThrow) modifiers.push({ to: "saves", flat: signed(it.bonusSavingThrow) });
  if (it.bonusAbilityCheck) modifiers.push({ to: "checks", flat: signed(it.bonusAbilityCheck) });
  if (modifiers.length) {
    worn.modifiers = modifiers;
    wornChanged = true;
  }
  const plain = (list) => (list ?? []).filter((entry) => typeof entry === "string");
  if (plain(it.resist).length) {
    worn.resist = plain(it.resist);
    wornChanged = true;
  }
  if (plain(it.immune).length) {
    worn.immune = plain(it.immune);
    wornChanged = true;
  }
  if (plain(it.conditionImmune).length) {
    worn.conditionImmunities = plain(it.conditionImmune);
    wornChanged = true;
  }
  if (it.ability?.static) {
    worn.abilities = Object.fromEntries(
      Object.entries(it.ability.static).map(([ability, score]) => [ability, { set: score }]),
    );
    wornChanged = true;
  } else if (it.ability && !it.ability.from && !it.ability.choose) {
    const adds = Object.entries(it.ability).filter(([, value]) => typeof value === "number");
    if (adds.length) {
      worn.abilities = Object.fromEntries(adds.map(([ability, add]) => [ability, { add }]));
      wornChanged = true;
    }
  }
  if (wornChanged) set("worn", worn, from5etools);
  if (it.charges) {
    const charges = { max: Number(it.charges) };
    const rests = RECHARGE_RESTS[it.recharge];
    if (rests)
      charges.recharge = { rests, amount: diceOf(it.rechargeAmount) ? { dice: diceOf(it.rechargeAmount) } : "max" };
    else if (it.recharge) gaps.push(`recharge "${it.recharge}"`);
    set("charges", { ...(item.charges ?? {}), ...charges }, from5etools);
    if (!item.stack) item.stack = 1;
  }

  // Attached spells: cast on charges, once a day, or at will.
  const uses = [];
  // A 2014 item's uses were built by hand from the same spells: kept, not doubled.
  const attached = item.use ? undefined : it.attachedSpells;
  if (attached && !Array.isArray(attached)) {
    for (const [cost, refs] of Object.entries(attached.charges ?? {}))
      for (const ref of refs) {
        const one = spellUse(ref, spells, it, foundry);
        // "0" charges: cast for free.
        if (one)
          uses.push({ label: one.label, use: Number(cost) > 0 ? { ...one.use, charges: Number(cost) } : one.use });
        else gaps.push(`spell ${ref} (no item mechanics)`);
      }
    for (const [per, refs] of Object.entries(attached.daily ?? {}))
      for (const ref of refs) {
        const one = spellUse(ref, spells, it, foundry);
        if (one)
          uses.push({
            label: one.label,
            use: one.use,
            uses: { max: Number.parseInt(per, 10), recharge: { rests: ["long"], amount: "max" } },
          });
        else gaps.push(`spell ${ref} (no item mechanics)`);
      }
    for (const ref of attached.will ?? []) {
      const one = spellUse(ref, spells, it, foundry);
      if (one) uses.push({ label: one.label, use: one.use });
      else gaps.push(`spell ${ref} (no item mechanics)`);
    }
  } else if (Array.isArray(attached)) {
    gaps.push(`spells without a cost: ${attached.join(", ")}`);
  }

  if (uses.length) {
    // The item's own use has no count of its own: a use with one goes among the further uses, unless
    // every use has one, and then the first one's count becomes the item's charges.
    // The Engine counts charges as spent only by the item's own use, so one that spends them leads.
    const order = (one) => (one.uses ? 2 : one.use.charges ? 0 : 1);
    uses.sort((a, b) => order(a) - order(b));
    const [first, ...rest] = uses;
    if (first.uses && !item.charges) {
      set("charges", { max: first.uses.max, recharge: first.uses.recharge }, from5etools);
      first.use = { ...first.use, charges: 1 };
      item.stack = 1;
    }
    if (!item.use) set("use", { ...first.use, ...(first.label ? { title: first.label } : {}) }, from5etools);
    else rest.unshift(first);
    if (rest.length)
      set(
        "moreUses",
        rest.map(({ label, use, uses: own }) => ({ label, use, ...(own ? { uses: own } : {}) })),
        from5etools,
      );
  }

  // Charges only a prose power spends stay prose: the Engine refuses charges no use spends.
  const spends = (use) => use?.charges !== undefined || use?.chargesPerRound;
  if (item.charges && !from2014.includes("charges") && !spends(item.use)) {
    gaps.push(`${item.charges.max} charges, spent in words`);
    delete item.charges;
    delete item.stack;
    for (const list of [from2014, from5etools]) if (list.includes("charges")) list.splice(list.indexOf("charges"), 1);
  }

  // Where it goes: rings and worn wondrous items take a worn slot, wands, rods and foci a hand.
  if (!item.slots && (item.binds || item.worn)) item.slots = HELD_TYPES.has(typeCode(it)) ? { hands: 1 } : { worn: 1 };
  if (it.modifySpeed && !from2014.includes("use")) gaps.push("speed change");
  return { item, from2014, from5etools, gaps };
}

/** An item's 2024 text as blocks: each named part ("Splash", a staff's spell) by its name, and the
 *  unnamed paragraphs, each rendered to one line. */
function textBlocks(it, render) {
  const blocks = [];
  const walk = (entry) => {
    if (typeof entry === "string") return blocks.push({ text: oneLine(render(entry)) });
    if (entry?.type === "list") return (entry.items ?? []).forEach(walk);
    if (entry?.name && (entry.entries || entry.entry))
      return blocks.push({ name: entry.name, text: oneLine(render(entry.entry ?? entry.entries)) });
    if (entry?.entries) return entry.entries.forEach(walk);
    const text = oneLine(render(entry));
    if (text) blocks.push({ text });
  };
  (it.entries ?? []).forEach(walk);
  return blocks.filter((block) => block.text);
}

/**
 * Words for an item's uses and what its summary keeps, from its 2024 text (`render` turns 5etools
 * entries into text). A use takes the named part it is called by, or, the item's only use, its whole
 * text where that fits; a spell's use already has the spell's words. The summary is what no use took,
 * on one line, and an item with rules that leaves some says `showsSummary`. Returns `{ item,
 * summary, gaps }`; a use or summary over 300 characters is a gap, its words cut at a sentence until a
 * hand trims them. An empty summary means its uses say it all.
 */
export function itemTexts(it, item, render) {
  const out = structuredClone(item);
  const gaps = [];
  const blocks = textBlocks(it, render);
  const taken = new Set();
  const uses = [
    ...(out.use ? [{ name: out.use.title ?? out.use.label, use: out.use }] : []),
    ...(out.moreUses ?? []).map((more) => ({ name: more.label, use: more.use })),
  ];
  for (const { name, use } of uses) {
    if (use.text) continue;
    const block = name && blocks.find((one) => one.name?.toLowerCase() === name.toLowerCase());
    if (block) {
      taken.add(block);
      use.text = cut(block.text);
      if (block.text.length > TEXT_MAX) gaps.push(`use "${name}" text is ${block.text.length} characters`);
    } else if (uses.length === 1) {
      const whole = oneLine(blocks.map((one) => one.text).join(" "));
      // The only use says the whole item, cut or not: the summary does not say it again.
      use.text = cut(whole);
      blocks.forEach((one) => taken.add(one));
      if (whole.length > TEXT_MAX) gaps.push(`use text: the item's ${whole.length} characters`);
    } else {
      use.text = cut(oneLine(blocks.map((one) => one.text).join(" ")));
      gaps.push(`use "${name ?? "(unnamed)"}" has no named part`);
    }
  }
  const rest = oneLine(
    blocks
      .filter((one) => !taken.has(one))
      .map((one) => (one.name ? `${one.name}: ${one.text}` : one.text))
      .join(" "),
  );
  if (rest.length > TEXT_MAX) gaps.push(`summary is ${rest.length} characters`);
  // What its rules leave out is read beside them (Engine custom-mods `showsSummary`).
  const ruled = ["use", "attack", "toggle", "worn", "carried", "requires"].some((key) => out[key] !== undefined);
  if (rest && ruled) out.showsSummary = true;
  return { item: out, summary: cut(rest), gaps };
}
