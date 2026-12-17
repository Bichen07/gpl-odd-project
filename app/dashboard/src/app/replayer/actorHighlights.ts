const RELATION_WORD = /\b(because|ahead|behind|alongside|left|right|closing|opening|overlap|near|contact|pass)\b/i;

export function replayCardText(note?: string, description?: string) {
  const card = note?.trim() ?? "";
  const sentence = description?.trim() ?? "";
  if (card && RELATION_WORD.test(card)) return card;
  if (sentence && sentence.length <= 180) return sentence;
  return card;
}

function sameSentence(a: string, b: string) {
  return a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();
}

export function fillEventFromNotes<T extends {
  description?: string;
  actor?: string | null;
  related_agents?: string[];
  agent_notes?: { agent?: string; note?: string }[];
}>(row: T): T {
  if (typeof row.description === "string" && row.description.trim()) return row;
  const notes = Array.isArray(row.agent_notes) ? row.agent_notes : [];
  const ego = notes.find((entry) => entry?.agent === "Ego" && typeof entry.note === "string" && entry.note.trim());
  if (!ego || typeof ego.note !== "string") return row;
  const next = { ...row };
  delete next.description;
  delete next.actor;
  delete next.related_agents;
  return next;
}

export function cardNote(note: string | undefined, description: string | undefined, isActor: boolean) {
  const card = note?.replace(/\s+/g, " ").trim() ?? "";
  const sentence = description?.replace(/\s+/g, " ").trim() ?? "";
  if (card && !sameSentence(card, sentence)) return replayCardText(card, sentence);
  if (isActor && sentence) return sentence;
  return "";
}

type ActorEvent = {
  label: string;
  actor?: string | null;
  related_agents?: string[];
};

export function actorHighlights(event: ActorEvent | undefined, names: string[], contactActors: string[]) {
  const roles = new Map<string, "primary" | "related">();
  const visibleContactActors = contactActors.filter((name) => names.includes(name));
  if (new Set(visibleContactActors).size > 1) {
    visibleContactActors.forEach((name) => roles.set(name, "primary"));
    return roles;
  }
  if (!event) return roles;

  if (event.actor !== undefined || event.related_agents !== undefined) {
    if (event.actor && names.includes(event.actor)) roles.set(event.actor, "primary");
    for (const name of event.related_agents ?? []) {
      if (names.includes(name) && !roles.has(name)) roles.set(name, event.actor ? "related" : "primary");
    }
    return roles;
  }

  // Older prose can identify an actor at the start of the sentence and a
  // single counterpart in its conclusion. Leave ambiguous references alone.
  const escaped = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const actor = names.find((name) => new RegExp(`^${escaped(name)}\\b`, "i").test(event.label.trim()));
  if (!actor) return roles;
  roles.set(actor, "primary");
  const mentions = (text: string) => names.filter((name) =>
    name !== actor && new RegExp(`\\b${escaped(name)}\\b`, "i").test(text));
  const conclusion = event.label.split("⇒")[1]?.split(";")[0];
  const namedInConclusion = conclusion ? mentions(conclusion) : [];
  const counterparts = namedInConclusion.length ? namedInConclusion : mentions(event.label);
  if (counterparts.length === 1) roles.set(counterparts[0], "related");
  return roles;
}
