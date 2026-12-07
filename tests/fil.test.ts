import { test } from "node:test";
import assert from "node:assert/strict";
import { chaineAEssayer, chaineDabord, estChaineSure, fusionner, nettoyerMots, normaliser, versChaine, FIL_MAX } from "../src/lib/fil.ts";
import type { ScoredVideo } from "../src/lib/types.ts";

const NOW = Date.parse("2026-12-07T12:00:00Z");
const JOUR = 86400_000;
/** Une vidéo du fil : seuls l'identifiant, la date, le score et le format comptent ici. */
const v = (id: string, score: number, ilYaJours: number, isShort = false) =>
  ({ id, publishedAt: new Date(NOW - ilYaJours * JOUR).toISOString(), s: { score, isShort } }) as unknown as ScoredVideo;

test("nettoyerMots : espaces, doublons (casse ignorée), vides, 5 au plus", () => {
  assert.deepEqual(nettoyerMots(["  minecraft ", "Minecraft", "", "story  time", "a", "b", "c", "d"]), ["minecraft", "story time", "a", "b", "c"]);
  assert.equal(nettoyerMots(["x".repeat(80)])[0].length, 40);
});

test("versChaine : un nom seul devient le @ de la chaîne ; les liens et identifiants sont reconnus", () => {
  assert.deepEqual(versChaine("squeezie"), { kind: "handle", handle: "@squeezie" });
  assert.deepEqual(versChaine(" @Amixem "), { kind: "handle", handle: "@Amixem" });
  assert.deepEqual(versChaine("https://www.youtube.com/@amixem"), { kind: "handle", handle: "@amixem" });
  assert.deepEqual(versChaine("youtube.com/channel/UCWeg2Pkate69NFdBeuRFTAw"), { kind: "channelId", id: "UCWeg2Pkate69NFdBeuRFTAw" });
  assert.deepEqual(versChaine("UCWeg2Pkate69NFdBeuRFTAw"), { kind: "channelId", id: "UCWeg2Pkate69NFdBeuRFTAw" });
});

test("versChaine : un lien de vidéo, un autre site ou une phrase sont refusés avec une raison claire", () => {
  const video = versChaine("https://www.youtube.com/watch?v=Aib1DMKtjUI");
  assert.equal(video.kind, "invalid");
  assert.match((video as { reason: string }).reason, /lien d'une vidéo/);
  assert.equal(versChaine("https://www.twitch.tv/zerator").kind, "invalid");
  assert.equal(versChaine("les meilleurs youtubeurs").kind, "invalid");
});

test("fusionner : vidéos longues de moins de 30 jours, de la plus virale à la moins", () => {
  const fil = fusionner([
    { etiquette: "Amixem", videos: [v("a", 9.3, 1), v("vieille", 9.9, 45), v("short", 9.8, 1, true)] },
    { etiquette: "« minecraft »", videos: [v("b", 9.4, 3), v("c", 7.1, 10)] },
  ], NOW);
  assert.deepEqual(fil.map((e) => e.video.id), ["b", "a", "c"]);
});

test("fusionner : une vidéo ramenée par deux sources garde les deux étiquettes ; à score égal, la plus récente d'abord", () => {
  const fil = fusionner([
    { etiquette: "Squeezie", videos: [v("x", 8, 5), v("y", 8, 1)] },
    { etiquette: "« gta »", videos: [v("x", 8, 5)] },
  ], NOW);
  assert.deepEqual(fil.map((e) => [e.video.id, e.sources]), [["y", ["Squeezie"]], ["x", ["Squeezie", "« gta »"]]]);
});

test("fusionner : le fil est plafonné", () => {
  const beaucoup = Array.from({ length: FIL_MAX + 15 }, (_, i) => v(`v${i}`, i / 10, 1));
  assert.equal(fusionner([{ etiquette: "c", videos: beaucoup }], NOW).length, FIL_MAX);
});

test("barre unique : un @ ou un lien est forcément une chaîne ; un nom seul est essayé comme @", () => {
  assert.equal(estChaineSure("@squeezie"), true);
  assert.equal(estChaineSure("https://www.youtube.com/@amixem"), true);
  assert.equal(estChaineSure("minecraft"), false);
  assert.deepEqual(chaineAEssayer("Mister V"), { kind: "handle", handle: "@MisterV" });
  assert.deepEqual(chaineAEssayer("youtube.com/@amixem"), { kind: "handle", handle: "@amixem" });
  assert.equal(chaineAEssayer("les meilleurs storytime de la semaine"), null);
  assert.equal(chaineAEssayer("ab"), null);
});

test("barre unique : la chaîne passe avant le sujet seulement si on l'a clairement désignée", () => {
  assert.equal(chaineDabord("squeezie", "SQUEEZIE", 19_000_000), true);
  assert.equal(chaineDabord("Mister V", "Mister V", 6_000_000), true);
  assert.equal(chaineDabord("gta", "GTA", 120), false, "une petite chaîne au même nom ne vole pas le sujet");
  assert.equal(chaineDabord("storytime", "Storytime FR", 500_000), false, "un nom différent reste un sujet");
  assert.equal(chaineDabord("@gta", "GTA", 120), true, "un @ tapé, c'est une chaîne");
  assert.equal(normaliser("Léo - TechMaker"), "leotechmaker");
});
