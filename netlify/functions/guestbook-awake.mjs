// Reads the guestbook wall and the Disc Snake leaderboard three times a day. Supabase pauses free databases that go a
// week with too little use, which takes both down. This only reads: it never writes, and it uses the site's public key.
const API = "https://mdpmfgewfelvvumldtrh.supabase.co/rest/v1";
const KEY = "sb_publishable_ELUfzX1gFHSOnBcsI0r3yA_0LFmnopH";
const READS = ["/notes?select=id,created_at&order=created_at.desc&limit=200", "/snake_scores?select=id,name,score&order=score.desc,created_at.asc&limit=10"];

export default async () => {
  for (const path of READS) {
    const r = await fetch(API + path, { headers: { apikey: KEY, "User-Agent": "yuusef-guestbook-awake" }, signal: AbortSignal.timeout(10000) });
    const rows = r.ok ? (await r.json()).length : 0;
    console.log(path.split("?")[0], r.status, rows + " rows");
    if (!r.ok) throw new Error("guestbook database answered " + r.status + ": is the Supabase project paused?");
  }
};

export const config = { schedule: "16 4,12,20 * * *" };      // UTC
