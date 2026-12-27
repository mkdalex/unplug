/**
 * Unplug - Calm Titles
 *
 * Turns a shouted title back into a normal one, entirely on your device:
 *
 *   I SURVIVED 100 DAYS IN A BUNKER!!! 😱  ->  I Survived 100 Days in a Bunker!
 *   why you should NEVER do this ❌        ->  why you should never do this
 *
 * Only words written in capitals are changed, so names keep theirs (MrBeast,
 * iPhone). Capitals that belong - NASA, GTA 6, Part II - are recognised by a
 * short list, by having a digit in them, or by length.
 */

/* exported unplugCalmTitle */

const CALM_ACRONYMS = new Set((
  "AI AMD AMG AMA API AR ASMR ATM BBC BBQ BMW BTS CBS CEO CFO CIA CNBC CNN COVID CPU DC DIY DJ DLC DNA DVD " +
  "ESPN EU EV FAQ FBI FC FIFA FPS GMC GPS GPU GT GTA HBO HD HDR HIV HP HQ HTML IKEA IMAX IOS IPL IQ IRS ISS " +
  "JFK KFC KGB LED LEGO LG LGBT LLC LSD MC MIT MLB MMA MMO MSI MTV MVP NASA NASCAR NATO NBA NBC NCAA NFL NFT NHL " +
  "NPC NSFW NVIDIA NYC NYPD OLED OMG PC PDF PHD POV PR PS PSG PTSD PVE PVP RAM RC RGB RIP RPG RTX RV SAT SEO SNL " +
  "SUV SWAT TED TNT TV UAE UEFA UFC UFO UHD UK UN UNESCO UNICEF US USA USB USSR VFX VIP VPN VR WTF WWE XL"
).split(" "));

// In a title that isn't shouting overall, two or three capitals usually spell
// a name (LAL, KSI, UCL) - unless they spell one of these.
const CALM_SHORT_WORDS = new Set((
  "ACT AGE AGO ALL AN AND ANY ARE ART AS ASK AT BAD BAN BE BED BEG BET BIG BIT BOY BUG BUS BUT BUY BY CAN CAR CAT " +
  "CRY CUT DAD DAY DID DIE DO DOG DRY EAT EGG END EYE FAN FAR FAT FEW FIX FLY FOR FUN GAS GET GO GOD GOT GUN GUY " +
  "HAD HAS HE HER HEY HIM HIS HIT HOT HOW ICE IF ILL IN IS IT ITS JOB KID LET LIE LOT LOW MAD MAN MAP MAY ME MEN " +
  "MOM MUM MY NET NEW NO NOT NOW ODD OF OFF OH OIL OK OLD ON ONE OR OUR OUT OWN PAY PET PRO PUT RAN RED RUN SAD " +
  "SAY SEA SEE SET SHE SIX SO SON SPY SUN TEN THE TO TOO TOP TOY TRY TWO UP USE VAN VS WAR WAS WAY WE WET WHY WIN " +
  "WON WOW YES YET YOU"
).split(" "));

// Lower case inside a title, unless they start it.
const CALM_SMALL_WORDS = new Set("a an and as at but by for from in into nor of on onto or per than the to via vs with".split(" "));

const CALM_WORD = /[\p{L}\p{M}\p{N}]+(?:['\u2019][\p{L}\p{M}]+)*/gu;

// Emoji, with their skin tones, joiners and flags. Not (c), (r) and TM, which
// count as pictographs too.
const CALM_EMOJI = /(?:(?![\u00A9\u00AE\u2122])\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}]*(?:\u200D\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}]*)*|\p{Regional_Indicator}+)+/gu;

// Letters only, all of them capitals. Scripts without capitals never match.
function calmIsCaps(word) {
  return word === word.toUpperCase() && word !== word.toLowerCase();
}

function unplugCalmTitle(title) {
  const text = String(title || "");

  // ── Emoji and stacked punctuation ──
  let out = text;
  if (out.search(CALM_EMOJI) !== -1) {
    out = out
      .replace(CALM_EMOJI, " ")
      .replace(/[\uFE0F\u20E3]/g, "")
      .replace(/[([{]\s*[)\]}]/g, " ")
      .replace(/\s+(?=[!?.,:;)\]])/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }
  out = out.replace(/[!?]{2,}/g, (run) => (run.includes("?") ? "?" : "!")).replace(/\.{4,}/g, "...");

  // ── How much of it is shouting? ──
  // Hashtags and handles don't say anything about how the title is written.
  const words = out.replace(/[#@][^\s#@]+/g, " ").match(CALM_WORD) || [];
  const spelled = words.filter((w) => !/\p{N}/u.test(w) && [...w].length > 1);
  const caps = spelled.filter(calmIsCaps);
  if (caps.length) {
    const shouting = caps.length / spelled.length >= 0.7;
    // The rest of the title says how to write a calmed word: Like This, or
    // like this. The first word doesn't count, it has a capital either way.
    const others = words.slice(1).filter((w) => w.length > 3 && !/\p{N}/u.test(w) && !calmIsCaps(w) && w.toLowerCase() !== w.toUpperCase());
    const capitalised = others.filter((w) => w[0] !== w[0].toLowerCase()).length;
    const titleCase = shouting || !others.length || capitalised / others.length >= 0.5;
    // Dotted and dotless i are different letters in Turkish.
    const lower = /[İĞğı]/.test(out) ? (w) => w.toLocaleLowerCase("tr") : (w) => w.toLowerCase();

    out = out.replace(CALM_WORD, (word, at, whole) => {
      const before = whole.slice(0, at);
      if (/[#@]$/.test(before)) return word; // a hashtag or a handle
      if (/^\d+(?:ST|ND|RD|TH|[A-Z]{3,})$/.test(word)) return word.toLowerCase(); // 1st, 76ers
      if (/\p{N}/u.test(word) || !calmIsCaps(word)) return word;

      const [stem, ...rest] = word.split(/['\u2019]/);
      const tail = word.slice(stem.length);
      const possessive = rest.length === 1 && rest[0] === "S";
      const contraction = rest.length > 0 && !possessive;

      if (!contraction) {
        const small = shouting && CALM_SMALL_WORDS.has(word.toLowerCase());
        if (stem.length === 1 && !small) return stem + lower(tail);
        if (/^X{0,3}(?:IX|IV|V?I{0,3})$/.test(stem)) return stem + lower(tail); // Part II
        if (/^[AP]M$/.test(stem) && /\d\s?$/.test(before)) return word; // 3 AM
        const name = CALM_ACRONYMS.has(stem) || (!shouting && stem.length <= 3 && !CALM_SHORT_WORDS.has(stem));
        if (name) return stem + lower(tail);
      }

      const calm = lower(word);
      const starts = !/[\p{L}\p{N}]/u.test(before) || /[.:!?|"\u201C([\u2013\u2014-]\s*$/.test(before);
      const capital = starts || stem === "I" || (titleCase && !CALM_SMALL_WORDS.has(calm));
      return capital ? word[0] + calm.slice(lower(word[0]).length) : calm;
    });
  }

  // Nothing but emoji: better the original than an empty title.
  return /[\p{L}\p{N}]/u.test(out) ? out : text;
}
