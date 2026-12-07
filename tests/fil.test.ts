import { test } from "node:test";
import assert from "node:assert/strict";
import { chaineAEssayer, createursPour, estChaineSure, fusionner, nettoyerMots, normaliser, sujetsDe, versChaine, videosDuCreateur, FIL_MAX, type Createur } from "../src/lib/fil.ts";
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

test("fusionner : sans Short, de la plus virale à la moins", () => {
  const fil = fusionner([
    { etiquette: "Amixem", videos: [v("a", 9.3, 1), v("ancienne", 9.9, 45), v("short", 9.8, 1, true)] },
    { etiquette: "« minecraft »", videos: [v("b", 9.4, 3), v("c", 7.1, 10)] },
  ]);
  assert.deepEqual(fil.map((e) => e.video.id), ["ancienne", "b", "a", "c"]);
});

test("fusionner : une vidéo ramenée par deux sources garde les deux étiquettes ; à score égal, la plus récente d'abord", () => {
  const fil = fusionner([
    { etiquette: "Squeezie", videos: [v("x", 8, 5), v("y", 8, 1)] },
    { etiquette: "« gta »", videos: [v("x", 8, 5)] },
  ]);
  assert.deepEqual(fil.map((e) => [e.video.id, e.sources]), [["y", ["Squeezie"]], ["x", ["Squeezie", "« gta »"]]]);
});

test("fusionner : le fil est plafonné", () => {
  const beaucoup = Array.from({ length: FIL_MAX + 15 }, (_, i) => v(`v${i}`, i / 10, 1));
  assert.equal(fusionner([{ etiquette: "c", videos: beaucoup }]).length, FIL_MAX);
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

test("créateur + sujet : seulement ses vidéos qui en parlent (titre ou tags), toutes dates ; sans sujet, sa dernière année", () => {
  const brute = (title: string, ilYaJours: number, duration = 1200, tags?: string[]) => ({ title, tags, duration, publishedAt: new Date(NOW - ilYaJours * JOUR).toISOString() });
  const chaine = [
    brute("QUI EST L'IMPOSTEUR ? (ft Amixem)", 900),
    brute("24H POUR SURVIVRE DANS GTA 6", 19),
    brute("Imposteur en 60 secondes", 5, 50),
    brute("Le grand jeu", 30, 1500, ["imposteur", "jeu"]),
    brute("Vieux vlog", 500),
  ];
  assert.deepEqual(videosDuCreateur(chaine, ["imposteur"], NOW).map((x) => x.title), ["QUI EST L'IMPOSTEUR ? (ft Amixem)", "Le grand jeu"]);
  assert.deepEqual(videosDuCreateur(chaine, [], NOW).map((x) => x.title), ["24H POUR SURVIVRE DANS GTA 6", "Le grand jeu"]);
  assert.deepEqual(sujetsDe(chaine[0], ["imposteur", "gta"]), ["imposteur"]);
});

test("barre : les créateurs connus dont le nom commence par ce qui est tapé, les plus gros d'abord", () => {
  const c = (titre: string, handle: string, abonnes: number): Createur => ({ id: handle, titre, handle, avatar: null, abonnes });
  const liste = [c("SQUEEZIE", "@squeezie", 20_000_000), c("Squeezie Gaming", "@squeeziegaming", 1_000_000), c("McFly & Carlito", "@mcflyetcarlito", 8_000_000), c("Amixem", "@amixem", 9_000_000)];
  assert.deepEqual(createursPour("squee", liste).map((x) => x.titre), ["SQUEEZIE", "Squeezie Gaming"]);
  assert.deepEqual(createursPour("carl", liste).map((x) => x.titre), ["McFly & Carlito"]);
  assert.deepEqual(createursPour("s", liste), [], "une seule lettre ne propose rien");
  assert.deepEqual(createursPour("imposteur", liste), []);
  assert.equal(normaliser("Léo - TechMaker"), "leotechmaker");
});
