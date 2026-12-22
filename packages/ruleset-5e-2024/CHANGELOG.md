# 5e (2024 Edition)

## 1.2.1 - 2026-12-22

- The "Wish is lost" and Plane Shift conditions no longer name 16 spell variants that only the 2014 spell list has. Play is unchanged.

## 1.2.0 - 2026-12-04

Needs a custom-mods Engine with item use `text` and `showsSummary`.

- Magic items carry rules the Engine runs: attunement (class-restricted too), charges and recharge, AC, save and spell bonuses, resistances, condition immunities, set ability scores, and spells cast from an item with their save DCs.
- Each item use carries its own words for the narrator, such as the Pearl of Power's "regain one expended spell slot of level 3 or lower", and further uses reach the narrator too. The summary keeps what the uses leave out.
- Item families (Armor of Resistance, the tattoos, grenades) show their text instead of a raw `{#itemEntry}` tag, and named list entries such as the Decanter's Splash, Fountain and Geyser are no longer blank.
- 191 items use the 5e 2014 package's rules, which 2024 changed for some. These and over-long words are listed in `fork/reports/5e-2024-magic-items.json` for review.

## 1.1.8 - 2026-12-02

- Feature, invocation and pact boon descriptions hold up to 4000 characters, up from 800, so a whole feat pasted from D&D Beyond fits.
- Magic items are back to the 1.1.6 catalog. 1.1.7's whole-text summaries run past the Engine's 300-character, one-line limit for a catalog summary, so 1.1.7 could not be installed.

## 1.1.7 - 2026-12-01

- Magic items keep their whole rules text. The catalog kept only an item's first paragraph, cut at 300 characters, so later rules never reached the narrator: the All-Purpose Tool lost its +1 to artificer spells and its daily borrowed cantrip. 513 of 708 items had text cut.

## 1.1.6 - 2026-11-29

- Armor and shields can be equipped: the 2024 catalog's Padded, Leather, Studded Leather, Hide, Chain Shirt, Scale Mail, Breastplate, Half Plate, Ring Mail, Chain Mail, Splint and Plate Armor are worn armor (body slot, base AC, Dexterity cap, Strength and Stealth where the table has them, training required), and the Shield wears in a hand for +2 AC. They were plain gear with no slot, so the inventory offered no Equip button.
- The Artificer trains light armor, medium armor and shields, so its armor no longer counts as worn untrained.
- Thieves' tools proficiency counts a Proficiencies row however it is spelled ("Tools: Thieves' Tools" from the tools catalog, "Thieves' Tools" from an imported sheet); only one exact spelling counted before.

## 1.1.5 - 2026-11-22

- Fixed `Poison Spray` in the spells catalog: removed the leftover 2014 Constitution save and set its range to 30 ft for the 2024 ranged spell attack.

## 1.1.4 - 2026-11-22

- Added check-tag examples to the GM check guidance for skill checks (`Stealth`), saving throws (`Dexterity save`, noting bare `Dexterity` rolls an ability check), ability checks (`Strength`), and tool checks (`Thieves' tools` with `Dexterity`).

## 1.1.3 - 2026-11-21

- Bestiary attacks keep their damage: 2,057 of 2,089 now carry dice, bonus and damage type, up from 678. A bonus written with spaces ("1d4 + 3") or a d10/d12/d100 die lost the damage, and some attacks took a rider's die as their own.

## 1.1.2 - 2026-11-21

- The narrator is told it plays the 2024 rules (SRD 5.2.1), not SRD 5.1.

## 1.1.1 - 2026-11-15

- Fixed install: 1.1.0 again had Detect Poison and Disease see through a potion-of-poison fake this ruleset doesn't make, and 2014's ritualNeeds. The 1.0.5 fixes are now part of the build.

## 1.1.0 - 2026-11-15

- The guided builder builds a 2024 character; before, the catalogs carried no grants.
- Classes grant level, saves, skill choices, hit die, weapon training and casting ability, with multiclass entries gated on 13. The Artificer (EFA) is a full 13th class.
- Class features arrive by level. Subclass is a pick at 3rd level. A Feats step asks for a general feat at each feat level, and feats apply their +1.
- Species set size, speed and darkvision, with lineages and their cantrips. Backgrounds give +2/+1, skills, origin feat and tools.
- Spells sit on their class's own list, with a wizard spellbook.
- Each class lists its ability priority, for a suggested build.
- Fixed "XPHB" in text, and 2014 entries beside their 2024 reprints.

## 1.0.6 - 2026-11-12

- Restored the base Armor of Vulnerability magic item: the 2024 catalogs carried only the three typed variants, but `ruleset.json`'s fences_odd_lot loot table (and its low-magic layer copy) references the base item, which failed package install with `No item "armor-of-vulnerability" in catalog "magic_items"`.
- Carried the base item over from the 2014 SRD catalog during the 2024 build (added to `specialMiIds`), with the 2014-only seller-theater fields (`passesFor`, `tells`, `foolsReveal`) removed so the package honesty check passes; the 2024 package has no `armor-of-resistance-plate` for the fake to pass for.
- Bumped to 1.0.6.

## 1.0.5 - 2026-11-12

- Fixed revealsFakes validation error during package install by removing unconfigured fake reference on Detect Poison and Disease.
- Removed obsolete 2014 ritualNeeds feature requirements to match 2024 universal prepared ritual casting rules.

## 1.0.4 - 2026-11-09

- Added Relentless Rage and Relentless Endurance counter rows to fulfill combat hangsOn pool requirements.

## 1.0.3 - 2026-11-09

- Aligned all 12 catalog assets with strict engine catalog schemas (filters, mechanics, text limits, rarities, and challenge numbers).
- Integrated verified 2014 SRD combat mechanics onto 2024 spell catalog entries.

## 1.0.2 - 2026-11-09

- Aligned starting gear, condition behavior, and catalog layer schema with engine requirements.

## 1.0.1 - 2026-11-09

- Compact ruleset envelope encoding to adhere to Engine 512 KiB asset limit.
- Enriched 147 subclasses, 839 subclass features, and spell class filters from 5etools lookup data.

## 1.0.0 - 2026-11-08

- Initial release of the 2024 D&D 5e Ruleset (`5e-2024`), built from a local 5etools dump with owned-book filtering (`fork/config/5e-2024-sources.json`).
- 13 classes with first-class Artificer (`level_artificer`) and half-caster slot progression starting at 1st level (`ceil(level / 2)`).
- 2024 Half-Casters: Paladin and Ranger gain Spellcasting at 1st level and round up for multiclassing.
- 2024 Progression: Subclasses standardized to 3rd level; Backgrounds grant Ability Score Increases and Origin Feats.
- 2024 Exhaustion track with -2 per level penalty to all d20 tests and -5 ft speed reduction per level; Level 6 causes death.
- 2024 Alert feat adds Proficiency Bonus to Initiative.
- 2024 Monk martial arts die starting at 1d6 and Focus Points.
- Potions usable as a Bonus Action.
- All 8 2024 Weapon Masteries integrated into weapon properties and catalog filters.
- Runtime campaign layers: `core_2024_only`, `no_setting_books`, and `low_magic`.
