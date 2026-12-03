import test from "node:test";
import assert from "node:assert/strict";
import { buildRepetitionGuardBlock, detectTics, mergeEffectiveTics, stripTags } from "../detector.mjs";
import { isActive, resolveTargetRole } from "../server.mjs";

const sampleImpersonateMessages = [
  {
    role: "user",
    content:
      "He finds her knuckles and runs his thumb over her knuckles twice. *Still holding on.* His ears go flat. The human kind.",
  },
  {
    role: "user",
    content:
      "His thumb goes over them twice. *Still holding on.* The compass rose smells of cut grass. His ears are already flat, the human kind.",
  },
  {
    role: "user",
    content:
      "He crosses to her, crouches, and runs his thumb over her knuckles twice. *Still holding on.* The rose smells of cut grass. His ears go flat, the human kind.",
  },
  {
    role: "user",
    content:
      "He keeps well clear of the ash and runs his thumb over her knuckles twice. *Still holding on.* It smells of cut grass.",
  },
  {
    role: "user",
    content: 'Standing well clear of the chalk, his ears go flat, the human kind. [time: pass="1" now="Day 1, 14:15"]',
  },
  {
    role: "user",
    content: 'He stays well clear of the brazier and checks the shutter. [time: pass="1" now="Day 1, 14:16"]',
  },
];

test("detectTics catches repeated character tics and collapses overlapping n-grams", () => {
  const detected = detectTics(sampleImpersonateMessages, { role: "user", window: 10, minCount: 3 });
  const norms = detected.map((d) => d.normalized);

  // Should catch the thumb/holding-on tic, the ears-flat tic, and smells of cut grass
  assert.ok(
    norms.some((n) => n.includes("still holding on")),
    `expected still holding on in ${JSON.stringify(norms)}`,
  );
  assert.ok(
    norms.some((n) => n.includes("ears") && n.includes("human kind")),
    `expected ears flat in ${JSON.stringify(norms)}`,
  );
  assert.ok(
    norms.some((n) => n.includes("smells of cut grass")),
    `expected smells of cut grass in ${JSON.stringify(norms)}`,
  );

  // Should NOT emit multiple overlapping fragments of the same tic
  const holdingMatches = norms.filter((n) => n.includes("holding on"));
  assert.equal(holdingMatches.length, 1, `expected collapsed single entry, got ${JSON.stringify(holdingMatches)}`);
});

test("stripTags removes inline engine tags and markdown", () => {
  const cleaned = stripTags('Hello *world* [time: pass="1" now="Day 1"] <tag>ok</tag>');
  assert.ok(!cleaned.includes("[time:"));
  assert.ok(!cleaned.includes("<tag>"));
  assert.ok(cleaned.includes("Hello world"));
});

test("dismissed phrases are excluded from auto-detection and manual phrases are always included", () => {
  const detected = detectTics(sampleImpersonateMessages, {
    role: "user",
    window: 10,
    minCount: 3,
    dismissed: ["smells of cut grass"],
  });
  assert.ok(!detected.some((d) => d.normalized.includes("smells of cut grass")));

  const merged = mergeEffectiveTics({
    detected,
    manual: ["pushes the silver streak out of his eye"],
    dismissed: ["smells of cut grass"],
  });
  assert.equal(merged[0].source, "manual");
  assert.equal(merged[0].phrase, "pushes the silver streak out of his eye");

  const block = buildRepetitionGuardBlock(merged, "xml");
  assert.ok(block.startsWith("<repetition_guard>"));
  assert.ok(block.includes("pushes the silver streak out of his eye"));
  assert.ok(block.includes("used in "));
});

test("buildRepetitionGuardBlock returns null when empty", () => {
  assert.equal(buildRepetitionGuardBlock([], "xml"), null);
});

test("isActive is dormant unless tic-guard is in activeAgentIds with enableAgents", () => {
  assert.equal(isActive({}, "roleplay"), false);
  assert.equal(isActive({ enableAgents: true, activeAgentIds: ["aside"] }, "roleplay"), false);
  assert.equal(isActive({ enableAgents: false, activeAgentIds: ["tic-guard"] }, "roleplay"), false);
  assert.equal(isActive({ enableAgents: true, activeAgentIds: ["tic-guard"] }, "roleplay"), true);
  assert.equal(isActive({ enableAgents: true, activeAgentIds: ["tic-guard"] }, "game"), true);
});

test("resolveTargetRole picks user for impersonate and assistant for narrator", () => {
  assert.equal(resolveTargetRole([{ role: "user" }, { role: "assistant" }]), "user");
  assert.equal(resolveTargetRole([{ role: "assistant" }, { role: "user" }]), "assistant");
});
