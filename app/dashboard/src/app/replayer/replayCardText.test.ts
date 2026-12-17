import assert from "node:assert/strict";
import { test } from "node:test";
import { cardNote, fillEventFromNotes, replayCardText } from "./actorHighlights";

const slowing = "Ego begins decelerating with CuttingIn ahead-left and the gap closing.";

test("a verb-only note yields the short description", () => {
  assert.equal(replayCardText("Begins decelerating", slowing), slowing);
});

test("a note that already states the relation stays on the card", () => {
  assert.equal(replayCardText("Ahead-left as Ego closes", slowing), "Ahead-left as Ego closes");
  assert.equal(replayCardText("Contact with CuttingIn", slowing), "Contact with CuttingIn");
});

test("a because-sentence stays on the card", () => {
  const sentence = "Ego starts slowing because CuttingIn is still ahead-left";
  assert.equal(replayCardText(sentence, slowing), sentence);
});

test("a long legacy sentence does not replace a verb-only note", () => {
  const legacy = "Ego lightly slows to 6.8 m/s; CuttingIn is 0.2 m behind in longitudinal overlap, moving at 3.10 m/s as the gap closes at 0.7 m/s. Parking secondary, stationary: 29.4 m away. This paragraph stays off the car.";
  assert.ok(legacy.length > 180);
  assert.equal(replayCardText("Begins decelerating", legacy), "Begins decelerating");
});

test("a note that repeats the description is not a second sentence", () => {
  const sentence = "Ego decelerates because CuttingIn remains ahead-left as the center gap closes.";
  assert.equal(cardNote(sentence, sentence, true), sentence);
  assert.equal(cardNote(sentence, sentence, false), "");
  assert.equal(cardNote(undefined, sentence, true), sentence);
  assert.equal(cardNote("CuttingIn turns toward Ego because Ego is behind-right", sentence, false),
    "CuttingIn turns toward Ego because Ego is behind-right");
});

test("a notes-only event stores no description and no vehicle list", () => {
  const filled = fillEventFromNotes({
    timestamp: 8.2,
    agent_notes: [
      { agent: "Ego", note: "Ego decelerates because CuttingIn remains ahead-left." },
      { agent: "CuttingIn", note: "The scenario starts the lane change when the gap is under dx0." },
    ],
  });
  assert.equal(filled.description, undefined);
  assert.equal(filled.actor, undefined);
  assert.equal(filled.related_agents, undefined);
  assert.equal(fillEventFromNotes({
    description: "Saved sentence",
    actor: "CuttingIn",
    agent_notes: [{ agent: "Ego", note: "Ego accelerates because CuttingIn is ahead." }],
  }).actor, "CuttingIn");
});

test("an empty note and an empty description return an empty string", () => {
  assert.equal(replayCardText("", ""), "");
  assert.equal(replayCardText(), "");
});
