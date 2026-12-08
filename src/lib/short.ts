import "server-only";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import { ffmpeg, probe, scenesDe } from "./ai/ffmpeg";
import { logCost } from "./ai/events";
import { db } from "./db";
import { planParPlan } from "./ai/montage-ia";
import { filtreMontage, filtreWebcam, morceaux } from "./montage";
import type { Phrase } from "./sous-titres";
import { visagesDe, webcamDe } from "./visages";
import LIMITES from "@/config/limites.json";

// Export d'un Short à partir d'un passage d'une vidéo YouTube : yt-dlp télécharge seulement le passage (avec 1 s de
// marge), puis FFmpeg le monte et sort un MP4. Deux rendus :
// - vertical (1080×1920) : le montage auto, qui passe d'une zone de l'image à l'autre selon qui parle, ou la webcam
//   entière en haut et le jeu en dessous pour un stream (montage.ts) ;
// - horizontal (1920×1080) : l'image entière.
// Décision du fondateur (01/11/2026), contraire aux règles développeur YouTube (III.E.1) : voir docs/RECAP.md.
//
// Pour que YouTube ne bloque pas le serveur, on télécharge le moins possible : seulement le passage regardé ou monté,
// et un passage téléchargé sert à tout le monde pendant 7 jours. Si YouTube demande sa vérification anti-robot, on
// arrête de lui demander quoi que ce soit pendant 30 minutes (insister prolonge le blocage).

const YTDLP = process.env.YTDLP_PATH ?? path.join(process.cwd(), ".cache/ytdlp/bin/yt-dlp");
const DIR = path.join(process.cwd(), ".cache", "shorts");
const SOURCES = path.join(process.cwd(), ".cache", "sources");
const KEEP_MS = LIMITES.analyse.conservationJours * 86400_000;

export const hasDownloader = () => existsSync(YTDLP);

/** Le rendu choisi : vertical (montage auto) ou horizontal (l'image entière). */
export type Rendu = "vertical" | "horizontal";
/** Pour le montage auto : les sous-titres de la vidéo (qui parle, et quand). */
export type InfosMontage = () => Promise<Phrase[]>;
type Etat = "attente" | "telechargement" | "montage" | "pret" | "erreur";
export type ShortJob = {
  id: string; videoId: string; start: number; end: number; rendu: Rendu;
  etat: Etat; progression: number; erreur: string | null; createdAt: number; uid: string;
};
export type Passage = { start: number; end: number };

const g = globalThis as unknown as { __yvaJobs?: Map<string, ShortJob>; __yvaDl?: Map<string, { cles: Set<string>; fin: Promise<void> }>; __yvaBloque?: number };
const PAUSE_BLOCAGE_MS = 30 * 60_000;
const MSG_BLOCAGE = "YouTube bloque les téléchargements depuis ce serveur pour le moment (vérification anti-robot). Réessaie dans 30 minutes.";
/** YouTube bloque les téléchargements en ce moment (jusqu'à cette heure) : on ne lui demande rien. */
export const youtubeBloque = () => (g.__yvaBloque ?? 0) > Date.now();
const jobs = (g.__yvaJobs ??= new Map());
/** Téléchargements en cours, par vidéo : les passages qu'ils vont rapporter. */
const enCours = (g.__yvaDl ??= new Map());

export const fileOf = (id: string) => path.join(DIR, `${id}.mp4`);
/** Une image du Short (montrée tant qu'on ne l'a pas débloqué). */
export const imageOf = (id: string) => path.join(DIR, `${id}.jpg`);
const marge = (p: Passage) => ({ from: Math.max(0, p.start - 1), to: p.end + 1 });
const cle = (p: Passage) => { const { from, to } = marge(p); return `${from}-${to}`; };
const sourceOf = (videoId: string, p: Passage) => path.join(SOURCES, videoId, `${cle(p)}.mp4`);
/** Le passage téléchargé, s'il existe. Près de la fin de la vidéo, yt-dlp raccourcit la fin du nom du fichier
 *  (109-669 au lieu de 109-671) : on accepte un fichier qui commence au même endroit et finit plus tôt. */
function trouver(videoId: string, p: Passage): string | null {
  const f = sourceOf(videoId, p);
  if (existsSync(f)) return f;
  const { from, to } = marge(p);
  const dir = path.join(SOURCES, videoId);
  const nom = existsSync(dir) ? readdirSync(dir).find((n) => { const m = /^(\d+)-(\d+)\.mp4$/.exec(n); return m && +m[1] === from && +m[2] < to && +m[2] >= p.end - 5; }) : null;
  return nom ? path.join(dir, nom) : null;
}

/** `cadrage` en base : « horizontal », sinon vertical (« auto », et les anciens « centre », « bandes »). */
type Row = { id: string; user: string; video: string; start: number; end: number; cadrage: string; titre: string; video_titre: string; etat: Etat; erreur: string | null; at: number };
const versRendu = (cadrage: string): Rendu => (cadrage === "horizontal" ? "horizontal" : "vertical");
const versCadrage = (r: Rendu) => (r === "horizontal" ? "horizontal" : "auto");

/** L'export en mémoire, sinon celui de la base (après un redémarrage, un export pas fini est perdu). */
export function getJob(id: string): ShortJob | null {
  const j = jobs.get(id);
  if (j) return j;
  const r = db().prepare("SELECT * FROM shorts WHERE id = ?").get(id) as Row | undefined;
  if (!r) return null;
  const fini = r.etat === "pret" || r.etat === "erreur";
  return {
    id: r.id, videoId: r.video, start: r.start, end: r.end, rendu: versRendu(r.cadrage), uid: r.user, createdAt: r.at, progression: fini ? 1 : 0,
    etat: fini ? r.etat : "erreur", erreur: fini ? r.erreur : "L'export a été interrompu. Relance-le.",
  };
}

/** Date du dernier changement des règles du montage vertical : les verticaux plus anciens ne sont pas réutilisés. */
const MONTAGE_DEPUIS = Date.parse("2026-12-07T22:30:00Z");

/** Passages différents déjà exportés par la personne pour cette vidéo (les deux rendus d'un passage comptent pour un). */
export function exportesPour(uid: string, videoId: string): Passage[] {
  return db().prepare("SELECT DISTINCT start, end FROM shorts WHERE user = ? AND video = ? AND at > ? AND etat != 'erreur' AND partie IS NULL").all(uid, videoId, Date.now() - KEEP_MS) as Passage[];
}

/** Un même passage déjà demandé par la même personne, dans le même rendu, n'est pas refait. `autres` : les passages à
 *  télécharger dans la foulée. */
export function startShort(o: { videoId: string; start: number; end: number; rendu: Rendu; uid: string; titre: string; videoTitre: string; autres: Passage[]; montage?: InfosMontage }): { job: ShortJob; nouveau: boolean } {
  // Un vertical monté avant la règle des vues trop courtes (montage.ts, VUE_MIN) est refait.
  const depuis = Math.max(Date.now() - KEEP_MS, o.rendu === "vertical" ? MONTAGE_DEPUIS : 0);
  const row = db().prepare("SELECT id FROM shorts WHERE user = ? AND video = ? AND start = ? AND end = ? AND cadrage = ? AND sous_titres = '' AND at > ? AND etat != 'erreur'")
    .get(o.uid, o.videoId, o.start, o.end, versCadrage(o.rendu), depuis) as { id: string } | undefined;
  const same = row && getJob(row.id);
  if (same && same.etat !== "erreur" && (same.etat !== "pret" || existsSync(fileOf(same.id)))) return { job: same, nouveau: false };
  const job: ShortJob = { id: randomUUID(), videoId: o.videoId, start: o.start, end: o.end, rendu: o.rendu, uid: o.uid, etat: "attente", progression: 0, erreur: null, createdAt: Date.now() };
  jobs.set(job.id, job);
  db().prepare("INSERT INTO shorts (id, user, video, start, end, cadrage, titre, video_titre, etat, erreur, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'attente', NULL, ?)")
    .run(job.id, o.uid, o.videoId, o.start, o.end, versCadrage(o.rendu), o.titre.slice(0, 200), o.videoTitre.slice(0, 200), job.createdAt);
  run(job, o.autres, o.montage)
    .catch((e) => { job.etat = "erreur"; job.erreur = (e as Error).message; console.warn("[short]", (e as Error).message); })
    .finally(() => db().prepare("UPDATE shorts SET etat = ?, erreur = ? WHERE id = ?").run(job.etat, job.erreur, job.id));
  cleanup().catch(() => {});
  return { job, nouveau: true };
}

/** Horizontal : l'image entière en 1920×1080 (TikTok ajoute des bandes noires). */
const HORIZONTAL = "[0:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30[vout]";

/** Le passage brut, téléchargé une seule fois pour tout le monde. */
async function passageBrut(videoId: string, p: Passage, autres: Passage[]): Promise<string> {
  // Un téléchargement en cours qui rapporte ce passage : on l'attend.
  const dl = enCours.get(videoId);
  if (dl?.cles.has(cle(p))) await dl.fin.catch(() => {});
  const deja = trouver(videoId, p);
  if (deja) return deja;
  await telecharger(videoId, [p]);
  const f = trouver(videoId, p);
  if (!f) throw new Error("Le téléchargement du passage a échoué. Réessaie dans un instant.");
  void autres;
  return f;
}

async function telecharger(videoId: string, passages: Passage[]) {
  const dir = path.join(SOURCES, videoId);
  const cles = new Set(passages.map(cle));
  // Enregistré tout de suite (sans attendre) : un autre export du même passage attend ce téléchargement au lieu d'en lancer un second.
  const fin = (async () => {
    if (youtubeBloque()) throw new Error(MSG_BLOCAGE);
    await mkdir(dir, { recursive: true });
    const t0 = Date.now();
    // YouTube refuse parfois un passage sur le moment (ffmpeg sort en erreur) : une seconde tentative suffit en général.
    // yt-dlp a besoin d'un moteur JavaScript pour lire le lecteur YouTube comme un navigateur : on lui donne Node.
    const essai = () => ytdlp([
      "-q", "--no-warnings", "--no-playlist", "--js-runtimes", `node:${process.execPath}`,
      "-f", "bv*[height<=1080][vcodec^=avc1]+ba[ext=m4a]/bv*[height<=1080]+ba/b[height<=1080]/b",
      ...passages.flatMap((p) => { const { from, to } = marge(p); return ["--download-sections", `*${from}-${to}`]; }),
      "--merge-output-format", "mp4", "--remux-video", "mp4",
      "--ffmpeg-location", ffmpegPath as unknown as string,
      "-o", path.join(dir, "%(section_start)s-%(section_end)s.%(ext)s"), `https://www.youtube.com/watch?v=${videoId}`,
    ]);
    let { code, err } = await essai();
    if (code !== 0 && !/not a bot|sign in to confirm|private video|unavailable|members-only/i.test(err)) {
      await new Promise((r) => setTimeout(r, 3000));
      ({ code, err } = await essai());
    }
    logCost(videoId, "telechargement", { ms: Date.now() - t0, passages: passages.length, ok: code === 0 });
    if (code !== 0 && /confirm you.?re not a bot|sign in to confirm/i.test(err)) g.__yvaBloque = Date.now() + PAUSE_BLOCAGE_MS;
    if (code !== 0 && !passages.some((p) => trouver(videoId, p))) throw new Error(downloadError(err));
  })();
  const prev = enCours.get(videoId);
  const entree = { cles: new Set([...(prev?.cles ?? []), ...cles]), fin: Promise.all([prev?.fin, fin.catch(() => {})]).then(() => {}) };
  enCours.set(videoId, entree);
  entree.fin.then(() => { if (enCours.get(videoId) === entree) enCours.delete(videoId); });
  await fin;
}

async function run(job: ShortJob, autres: Passage[], montage?: InfosMontage) {
  const t0 = Date.now();
  await mkdir(DIR, { recursive: true });
  job.etat = "telechargement";
  const source = { start: job.start, end: job.end };
  const input = await passageBrut(job.videoId, source, autres);
  job.progression = 0.4;

  job.etat = "montage";
  const { duration, hasAudio } = await probe(input);
  // Le passage téléchargé commence ~1 s avant ; on recale précisément sur le début demandé.
  const len = job.end - job.start;
  const offset = Math.max(0, Math.min(job.start - marge(source).from, Math.max(0, duration - len)));
  const filtre = job.rendu === "horizontal" ? HORIZONTAL : await montageVertical(job, input, offset, len, montage);
  await ffmpeg([
    "-ss", offset.toFixed(2), "-i", input, "-t", String(len),
    "-filter_complex", filtre, "-map", "[vout]",
    ...(hasAudio ? ["-map", "0:a:0", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-c:a", "aac", "-b:a", "160k", "-ar", "48000"] : []),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
    fileOf(job.id),
  ], (sec) => { job.progression = 0.4 + 0.58 * Math.min(1, sec / len); });
  await imageDe(job.id).catch((e) => console.warn("[short] image :", (e as Error).message));
  job.progression = 1;
  job.etat = "pret";
  logCost(job.videoId, "short", { ms: Date.now() - t0, duree: len, rendu: job.rendu });
}

/** L'image du Short (prise au milieu : le début est souvent un plan noir), faite une fois. */
export async function imageDe(id: string): Promise<string> {
  if (existsSync(imageOf(id))) return imageOf(id);
  const { duration } = await probe(fileOf(id));
  const tmp = imageOf(id).replace(/\.jpg$/, ".tmp.jpg");
  await ffmpeg(["-ss", Math.max(0, duration / 2).toFixed(2), "-i", fileOf(id), "-frames:v", "1", "-vf", "scale=720:-2", "-q:v", "4", "-y", tmp]);
  await rename(tmp, imageOf(id));
  return imageOf(id);
}

/** L'aperçu d'un passage, pour le regarder avant de choisir : le passage exact, en petit (640 px), sans montage.
 *  Le passage brut téléchargé pour l'aperçu resservira au montage du Short. */
const apercusEnCours = new Map<string, Promise<string>>();
export function apercu(videoId: string, p: Passage, autres: Passage[]): Promise<string> {
  const f = path.join(SOURCES, videoId, `apercu-${p.start}-${p.end}.mp4`);
  if (existsSync(f)) return Promise.resolve(f);
  const deja = apercusEnCours.get(f);
  if (deja) return deja;
  const fait = (async () => {
    const input = await passageBrut(videoId, p, autres);
    const { duration, hasAudio } = await probe(input);
    const len = p.end - p.start;
    const offset = Math.max(0, Math.min(p.start - marge(p).from, Math.max(0, duration - len)));
    const tmp = f.replace(/\.mp4$/, ".tmp.mp4");
    await ffmpeg([
      "-ss", offset.toFixed(2), "-i", input, "-t", String(len), "-vf", "scale=640:-2,fps=30",
      ...(hasAudio ? ["-c:a", "aac", "-b:a", "96k"] : ["-an"]),
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "27", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-y", tmp,
    ]);
    await rename(tmp, f);
    return f;
  })().finally(() => apercusEnCours.delete(f));
  apercusEnCours.set(f, fait);
  return fait;
}

/** Le montage vertical : la webcam entière en haut si c'est un stream de jeu, sinon le montage auto par zones. */
async function montageVertical(job: ShortJob, input: string, offset: number, len: number, montage?: InfosMontage): Promise<string> {
  const cam = await webcamDe(input, offset, len);
  if (cam) {
    console.info(`[short] ${job.videoId} webcam en haut : ${cam.map((v) => v.toFixed(3)).join(" ")}`);
    const { largeur, hauteur } = await probe(input);
    return filtreWebcam(cam, { largeur, hauteur }).filtre;
  }
  // Montage auto : le détecteur trouve les personnes et qui parle, FFmpeg les changements de plan, Gemini départage.
  // Si Gemini ne répond pas, le montage se fait quand même.
  const phrases = (await (montage?.() ?? Promise.resolve([] as Phrase[])).catch(() => [] as Phrase[]))
    .filter((p) => p.end > job.start && p.start < job.end).map((p) => ({ ...p, start: p.start - job.start, end: p.end - job.start }));
  const [plans, scenes, visages] = await Promise.all([
    planParPlan(job.videoId, job.start, job.end, input, offset, phrases).catch((e) => { console.warn("[short] montage auto :", (e as Error).message); return []; }),
    scenesDe(input),
    visagesDe(input, offset, len).catch((e) => { console.warn("[short]", (e as Error).message); return []; }),
  ]);
  // Les nets changements de plan, et tous les petits (pour caler sur l'image exacte ceux que seuls les visages trahissent).
  const dansLePassage = scenes.map((x) => ({ ...x, t: x.t - offset })).filter((x) => x.t > 0 && x.t < len);
  const coupes = dansLePassage.filter((x) => x.score >= 0.15).map((x) => x.t).filter((t, i, l) => i === 0 || t - l[i - 1] > 0.3);
  const ms = morceaux(plans, len, coupes, phrases.map((p) => p.start), visages, dansLePassage.map((x) => x.t));
  console.info(`[short] ${job.videoId} montage auto : ${plans.length} notes de Gemini, ${coupes.length} plans, ${ms.length} morceaux (${ms.map((m) => `${m.a}:${m.mode}`).join(" ")})`);
  return filtreMontage(ms);
}

function downloadError(err: string): string {
  // On ne contourne aucune vérification anti-robot : on le dit clairement.
  if (/confirm you.?re not a bot|sign in to confirm/i.test(err)) return MSG_BLOCAGE;
  if (/private video|video unavailable|removed/i.test(err)) return "Cette vidéo n'est plus disponible sur YouTube.";
  if (/age|inappropriate/i.test(err)) return "Vidéo réservée aux adultes : YouTube ne la donne pas sans compte.";
  if (/members-only|join this channel/i.test(err)) return "Vidéo réservée aux membres de la chaîne.";
  if (/live/i.test(err)) return "Impossible d'exporter un direct en cours.";
  console.warn("[short] yt-dlp :", err.slice(-600));
  return "Le téléchargement du passage a échoué. Réessaie dans un instant.";
}

/** Lance yt-dlp. `out` : ce qu'il écrit sur sa sortie (les fiches JSON avec -j), `err` : la fin de son journal. */
export function ytdlp(args: string[]): Promise<{ code: number | null; err: string; out: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(YTDLP, args);
    let err = "", out = "";
    p.stdout.on("data", (d: Buffer) => { out += d.toString(); });
    p.stderr.on("data", (d: Buffer) => { err = (err + d.toString()).slice(-4000); });
    p.on("close", (code) => resolve({ code, err, out }));
    p.on("error", reject);
  });
}

/** Les Shorts et les passages téléchargés sont effacés au bout de 7 jours. */
async function cleanup() {
  const now = Date.now();
  for (const [id, j] of jobs) if (now - j.createdAt > KEEP_MS) jobs.delete(id);
  const vieux = async (p: string) => { const s = await stat(p).catch(() => null); return s && now - s.mtimeMs > KEEP_MS; };
  for (const f of await readdir(DIR).catch(() => [])) {
    if (await vieux(path.join(DIR, f))) await rm(path.join(DIR, f), { recursive: true, force: true }).catch(() => {});
  }
  for (const v of await readdir(SOURCES).catch(() => [])) {
    for (const f of await readdir(path.join(SOURCES, v)).catch(() => [])) {
      if (await vieux(path.join(SOURCES, v, f))) await rm(path.join(SOURCES, v, f), { force: true }).catch(() => {});
    }
  }
}
