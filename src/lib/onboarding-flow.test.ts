import { test } from "node:test";
import assert from "node:assert/strict";
import {
  stepsFor,
  setAnswer,
  blockedReason,
  roleFor,
  briefFor,
  channelOwners,
  weeklyFrom,
  badHours,
  isBookingLink,
  DEFAULT_DAYS,
  type Day,
} from "./onboarding-flow.ts";

const ctx = { agentId: 1, sourcesPicked: 1, channelConnected: true };

test("stepsFor: parcours par défaut", () => {
  assert.deepEqual(stepsFor({}), [
    "sector", "starter", "mission", "booking", "website", "today",
    "channel", "meet", "followups", "test", "launch",
  ]);
});

test("stepsFor: calendrier et disponibilités après booking quand l'IA réserve", () => {
  const s = stepsFor({ booking: "ai" });
  const i = s.indexOf("booking");
  assert.deepEqual(s.slice(i + 1, i + 3), ["calendar", "availability"]);
});

test("stepsFor: contacts après today selon mission ou volume", () => {
  for (const a of [{ mission: "reactivation" as const }, { volume: "lt10" as const }]) {
    const s = stepsFor(a);
    assert.equal(s[s.indexOf("today") + 1], "contacts");
  }
  assert.ok(!stepsFor({ volume: "gt50", mission: "support" }).includes("contacts"));
});

test("setAnswer: efface la mission devenue impossible", () => {
  assert.equal(setAnswer({ starter: "customer", mission: "support" }, "starter", "me").mission, undefined);
});

test("blockedReason: mission bientôt", () => {
  assert.notEqual(blockedReason("mission", { starter: "customer", mission: "comment_dm" }, ctx), null);
});

test("blockedReason: lien de réservation", () => {
  assert.notEqual(blockedReason("booking", { booking: "link", bookingLink: "" }, ctx), null);
  assert.equal(blockedReason("booking", { booking: "link", bookingLink: "https://cal.com/x" }, ctx), null);
});

test("blockedReason: website sans agent ni source", () => {
  assert.notEqual(blockedReason("website", {}, { agentId: null, sourcesPicked: 0, channelConnected: false }), null);
});

test("blockedReason: channel sans canal", () => {
  assert.equal(
    blockedReason("channel", {}, { ...ctx, channelConnected: false }),
    "Connecte au moins un canal pour continuer.",
  );
});

test("roleFor", () => {
  assert.equal(roleFor("support"), "support");
  assert.equal(roleFor("reviews"), "sales");
  assert.equal(roleFor(undefined), "sales");
});

test("briefFor", () => {
  const b = briefFor({ sector: "realestate", starter: "me", mission: "reactivation" });
  assert.ok(b.includes("immobilier"));
  assert.ok(b.includes("réactiver"));
});

test("briefFor: jamais le lien de réservation (donné à chaque réponse)", () => {
  const b = briefFor({ mission: "support", booking: "link", bookingLink: "https://cal.com/x" });
  assert.ok(!b.includes("cal.com"));
  assert.ok(!b.includes("lien de réservation"));
  assert.equal(briefFor({ booking: "link", bookingLink: "https://cal.com/x" }), "");
});

test("channelOwners", () => {
  assert.deepEqual(channelOwners({ whatsapp: null, instagram: 0, web: 7 }, 3, 9), { whatsapp: 3, instagram: null, web: 7 });
  assert.deepEqual(channelOwners({ whatsapp: null, instagram: 9, web: null }, 9, 9), { whatsapp: null, instagram: null, web: null });
});

test("weeklyFrom", () => {
  const off = { on: false, start: "10:00", end: "16:00" };
  const days = { mon: { on: true, start: "09:00", end: "18:00" }, tue: off, wed: off, thu: off, fri: off, sat: off, sun: off } as Record<Day, { on: boolean; start: string; end: string }>;
  const w = weeklyFrom(days);
  assert.deepEqual(w["1"], [["09:00", "18:00"]]);
  assert.deepEqual(w["0"], []);
});

test("blockedReason: lien de réservation qui n'est pas un lien web", () => {
  assert.equal(blockedReason("booking", { booking: "link", bookingLink: "calendly.com/moi" }, ctx), "Colle un lien qui commence par https://");
  assert.equal(blockedReason("booking", { booking: "link", bookingLink: "  http://cal.com/x " }, ctx), null);
  assert.equal(isBookingLink("https://cal.com/x"), true);
  assert.equal(isBookingLink("cal.com/x"), false);
});

test("blockedReason: disponibilités", () => {
  // Sans jours enregistrés : les valeurs par défaut, donc pas bloqué.
  assert.equal(blockedReason("availability", {}, ctx), null);
  assert.equal(blockedReason("availability", { days: DEFAULT_DAYS }, ctx), null);
  const off = Object.fromEntries(Object.entries(DEFAULT_DAYS).map(([d, v]) => [d, { ...v, on: false }])) as typeof DEFAULT_DAYS;
  assert.equal(blockedReason("availability", { days: off }, ctx), "Ouvre au moins un jour pour continuer.");
  const wrong = { ...DEFAULT_DAYS, tue: { on: true, start: "18:00", end: "09:00" } };
  assert.equal(blockedReason("availability", { days: wrong }, ctx), "Vérifie les horaires de mardi : la fin doit être après le début.");
  // Un jour fermé avec des heures incohérentes ne bloque pas.
  assert.equal(blockedReason("availability", { days: { ...DEFAULT_DAYS, sun: { on: false, start: "18:00", end: "09:00" } } }, ctx), null);
  assert.equal(badHours({ on: true, start: "10:00", end: "10:00" }), true);
  assert.equal(badHours({ on: false, start: "10:00", end: "10:00" }), false);
});
