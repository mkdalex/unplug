/**
 * Unplug - Clickbait Detection Engine
 *
 * Scores video titles using heuristic analysis (ALL CAPS, punctuation spam,
 * emoji density) and a large keyword/phrase database. Returns a numeric score;
 * the content script dims/hides videos that exceed the threshold.
 */

/* eslint-disable no-unused-vars */

// Threshold is now dynamic — set by clickbaitSensitivity in the popup.
// low = 35, medium = 25, high = 18
// The content script reads the setting and passes the threshold to comparisons.
const CLICKBAIT_SENSITIVITY_MAP = { low: 35, medium: 25, high: 18 };

// ─── Keyword / Phrase Database ──────────────────────────────────────────────
// Each entry: [lowercase phrase, score contribution]
// Organised by psychological trigger category.

const CLICKBAIT_PHRASES = [

  // ══════════════════════════════════════════════════════════════════════════
  //  1. SHOCK / SURPRISE BAIT
  // ══════════════════════════════════════════════════════════════════════════
  ["you won't believe", 30],
  ["you will not believe", 30],
  ["you wouldn't believe", 25],
  ["i can't believe", 20],
  ["i cannot believe", 20],
  ["i couldn't believe", 20],
  ["nobody expected", 20],
  ["no one expected", 20],
  ["nobody saw this coming", 25],
  ["no one saw this coming", 25],
  ["didn't see that coming", 15],
  ["didn't see it coming", 15],
  ["never saw it coming", 15],
  ["shocked everyone", 25],
  ["shocked the world", 25],
  ["shocked the internet", 25],
  ["the internet is shocked", 20],
  ["the world is shocked", 20],
  ["left everyone speechless", 25],
  ["left me speechless", 20],
  ["left us speechless", 20],
  ["i'm speechless", 20],
  ["we're speechless", 20],
  ["jaw dropping", 20],
  ["jaw-dropping", 20],
  ["my jaw dropped", 20],
  ["jaws dropped", 20],
  ["mind blowing", 20],
  ["mind-blowing", 20],
  ["blew my mind", 20],
  ["blew everyone's mind", 25],
  ["will blow your mind", 25],
  ["prepare to be amazed", 20],
  ["i was shocked", 20],
  ["we were shocked", 20],
  ["everyone was shocked", 20],
  ["shocking truth", 25],
  ["shocking reveal", 25],
  ["shocking revelation", 25],
  ["shocking discovery", 25],
  ["shocking news", 15],
  ["shocking moment", 15],
  ["shocking footage", 20],
  ["shocking video", 15],
  ["what happened next", 30],
  ["what happens next", 25],
  ["then this happened", 20],
  ["and then this happened", 20],
  ["you'll never guess what happened", 30],
  ["wait for it", 20],
  ["wait till you see", 25],
  ["wait until you see", 25],
  ["just wait", 10],
  ["you have to see this", 20],
  ["you need to see this", 20],
  ["you gotta see this", 20],
  ["watch till the end", 25],
  ["watch until the end", 25],
  ["watch to the end", 25],
  ["stay till the end", 25],
  ["stay until the end", 25],
  ["don't skip", 15],
  ["do not skip", 15],
  ["don't miss this", 15],
  ["do not miss this", 15],
  ["don't look away", 15],
  ["plot twist", 15],
  ["biggest plot twist", 20],
  ["i was not expecting", 15],
  ["we were not expecting", 15],
  ["totally unexpected", 15],
  ["completely unexpected", 15],
  ["caught off guard", 15],
  ["caught me off guard", 15],
  ["unbelievable", 10],
  ["absolutely unbelievable", 15],
  ["can't make this up", 20],
  ["you can't make this up", 20],
  ["couldn't make this up", 20],
  ["not clickbait", 30],
  ["this is not clickbait", 30],
  ["seriously not clickbait", 35],
  ["100% real", 15],
  ["this actually happened", 10],
  ["this is real", 10],
  ["i'm not joking", 15],
  ["i'm not kidding", 15],
  ["i am not joking", 15],
  ["no joke", 10],
  ["no cap", 8],
  ["dead serious", 10],
  ["for real", 5],
  ["i swear", 8],
  ["insane", 8],
  ["absolutely insane", 15],
  ["this is insane", 15],
  ["that's insane", 10],
  ["it's insane", 10],
  ["completely insane", 15],
  ["gone wrong", 20],
  ["went wrong", 15],
  ["goes wrong", 15],
  ["gone horribly wrong", 25],
  ["went horribly wrong", 25],
  ["gone too far", 15],
  ["went too far", 15],
  ["goes too far", 15],
  ["took it too far", 15],
  ["this went too far", 20],
  ["out of control", 10],
  ["got out of hand", 10],
  ["things got out of hand", 15],
  ["it got worse", 10],
  ["it gets worse", 10],
  ["and it gets worse", 15],

  // ══════════════════════════════════════════════════════════════════════════
  //  2. FEAR / URGENCY / CONSPIRACY
  // ══════════════════════════════════════════════════════════════════════════
  ["before it's too late", 20],
  ["before it gets deleted", 25],
  ["before they delete this", 25],
  ["before they take it down", 25],
  ["before youtube removes this", 25],
  ["this video will be deleted", 25],
  ["they will delete this", 25],
  ["they don't want you to know", 30],
  ["they don't want you to see", 30],
  ["they don't want you to watch", 30],
  ["they tried to hide this", 25],
  ["the government doesn't want", 25],
  ["the government is hiding", 25],
  ["youtube doesn't want", 25],
  ["youtube is hiding", 25],
  ["they're hiding", 20],
  ["they hid this from you", 25],
  ["what they're hiding", 25],
  ["what they're not telling you", 25],
  ["what they won't tell you", 25],
  ["what no one tells you", 20],
  ["what nobody tells you", 20],
  ["what you're not being told", 25],
  ["the media won't show you", 25],
  ["mainstream media", 5],
  ["the truth about", 10],
  ["the real truth", 15],
  ["the ugly truth", 15],
  ["the hidden truth", 20],
  ["the truth they", 20],
  ["truth revealed", 15],
  ["finally the truth", 15],
  ["exposed", 10],
  ["finally exposed", 20],
  ["gets exposed", 20],
  ["got exposed", 15],
  ["fully exposed", 20],
  ["is over", 8],
  ["it's over", 10],
  ["it's all over", 15],
  ["it's officially over", 15],
  ["this is the end", 10],
  ["this changes everything", 20],
  ["everything changes", 15],
  ["changed everything", 15],
  ["changed forever", 15],
  ["will change your life", 20],
  ["life changing", 10],
  ["life-changing", 10],
  ["game changer", 8],
  ["game-changer", 8],
  ["changes the game", 10],
  ["ruined", 8],
  ["destroyed", 8],
  ["devastating", 8],
  ["catastrophic", 10],
  ["apocalypse", 8],
  ["warning", 5],
  ["serious warning", 10],
  ["final warning", 15],
  ["urgent warning", 15],
  ["urgent", 8],
  ["emergency", 5],
  ["do this now", 15],
  ["do this immediately", 15],
  ["stop doing this", 15],
  ["stop doing this now", 20],
  ["you need to stop", 15],
  ["stop everything", 15],
  ["you need to know", 10],
  ["you need to hear this", 15],
  ["everyone needs to know", 15],
  ["everyone needs to see", 15],
  ["must watch", 15],
  ["must see", 15],
  ["you must watch", 15],
  ["you must see", 15],
  ["act now", 15],
  ["act fast", 10],
  ["time is running out", 15],
  ["running out of time", 15],
  ["last chance", 10],
  ["breaking", 5],
  ["breaking news", 8],
  ["just in", 5],
  ["just announced", 5],
  ["just revealed", 10],
  ["just confirmed", 8],
  ["just happened", 5],
  ["banned", 8],
  ["got banned", 10],
  ["permanently banned", 15],
  ["censored", 8],
  ["being censored", 10],
  ["they censored", 15],
  ["deleted", 5],
  ["got deleted", 8],
  ["leaked", 10],
  ["leak", 5],
  ["leaked footage", 15],
  ["leaked video", 15],
  ["leaked audio", 15],
  ["secret recording", 15],
  ["hidden camera", 10],
  ["cover up", 10],
  ["cover-up", 10],
  ["conspiracy", 5],
  ["wake up", 8],
  ["open your eyes", 10],
  ["sheep", 5],
  ["sheeple", 10],

  // ══════════════════════════════════════════════════════════════════════════
  //  3. EXAGGERATION / SUPERLATIVES
  // ══════════════════════════════════════════════════════════════════════════
  ["the best ever", 10],
  ["the worst ever", 10],
  ["the greatest ever", 10],
  ["best of all time", 8],
  ["worst of all time", 8],
  ["greatest of all time", 5],
  ["of all time", 5],
  ["in history", 5],
  ["in human history", 8],
  ["in the world", 5],
  ["on the planet", 8],
  ["on earth", 3],
  ["ever made", 5],
  ["ever seen", 5],
  ["ever created", 5],
  ["ever existed", 8],
  ["ever recorded", 5],
  ["ever attempted", 8],
  ["world record", 5],
  ["new world record", 8],
  ["broke the record", 8],
  ["broke the world record", 10],
  ["most expensive", 5],
  ["most dangerous", 8],
  ["most powerful", 5],
  ["most insane", 10],
  ["most epic", 10],
  ["most incredible", 8],
  ["most amazing", 8],
  ["most satisfying", 5],
  ["most terrifying", 8],
  ["most shocking", 10],
  ["most disturbing", 8],
  ["most beautiful", 3],
  ["most ridiculous", 8],
  ["most absurd", 8],
  ["most extreme", 8],
  ["most intense", 5],
  ["most brutal", 8],
  ["most savage", 8],
  ["most cringe", 8],
  ["craziest", 8],
  ["craziest ever", 12],
  ["biggest ever", 8],
  ["smallest ever", 8],
  ["fastest ever", 5],
  ["strongest ever", 5],
  ["scariest ever", 8],
  ["funniest ever", 5],
  ["dumbest ever", 8],
  ["wildest ever", 8],
  ["ultimate", 3],
  ["the ultimate", 5],
  ["the definitive", 3],
  ["legendary", 3],
  ["god tier", 10],
  ["god-tier", 10],
  ["god level", 10],
  ["god-level", 10],
  ["s tier", 5],
  ["s-tier", 5],
  ["next level", 5],
  ["next-level", 5],
  ["on another level", 8],
  ["on a whole other level", 10],
  ["built different", 5],
  ["hits different", 5],
  ["impossible", 5],
  ["the impossible", 8],
  ["literally impossible", 10],
  ["physically impossible", 10],
  ["scientifically impossible", 10],
  ["100%", 3],
  ["1000%", 10],
  ["literally", 3],
  ["absolutely destroyed", 10],
  ["completely destroyed", 10],
  ["totally destroyed", 10],
  ["obliterated", 10],
  ["annihilated", 10],
  ["demolished", 8],
  ["dominated", 5],
  ["humiliated", 8],
  ["embarrassed", 5],
  ["unstoppable", 5],
  ["unbeatable", 5],
  ["undefeated", 3],
  ["untouchable", 5],
  ["flawless", 3],
  ["perfect", 2],
  ["perfection", 3],
  ["masterpiece", 3],
  ["chef's kiss", 5],
  ["peak", 3],

  // ══════════════════════════════════════════════════════════════════════════
  //  4. MYSTERY / CURIOSITY GAP
  // ══════════════════════════════════════════════════════════════════════════
  ["the reason why", 10],
  ["the real reason", 15],
  ["the real reason why", 15],
  ["here's why", 5],
  ["here is why", 5],
  ["this is why", 5],
  ["and here's why", 8],
  ["and that's why", 5],
  ["you'll never guess", 25],
  ["you will never guess", 25],
  ["can you guess", 10],
  ["guess what", 10],
  ["guess what happened", 15],
  ["guess who", 8],
  ["bet you can't guess", 15],
  ["bet you didn't know", 15],
  ["the secret", 8],
  ["a secret", 5],
  ["my secret", 8],
  ["their secret", 8],
  ["secret method", 15],
  ["secret trick", 15],
  ["secret technique", 15],
  ["secret hack", 15],
  ["secret formula", 15],
  ["secret weapon", 10],
  ["secret ingredient", 8],
  ["secrets revealed", 15],
  ["dirty secret", 15],
  ["dirty little secret", 20],
  ["best kept secret", 15],
  ["they don't teach you", 15],
  ["school didn't teach you", 15],
  ["they never taught you", 15],
  ["no one talks about", 15],
  ["nobody talks about", 15],
  ["nobody knows about", 15],
  ["no one knows", 10],
  ["no one knows about", 15],
  ["that nobody knows", 15],
  ["most people don't know", 15],
  ["most people miss this", 15],
  ["most people get wrong", 10],
  ["99% of people don't know", 20],
  ["99% of people", 10],
  ["90% of people", 8],
  ["only 1% know", 20],
  ["hidden feature", 8],
  ["hidden features", 8],
  ["hidden secret", 15],
  ["hidden gem", 5],
  ["hidden gems", 5],
  ["little known", 5],
  ["little-known", 5],
  ["things you didn't know", 5],
  ["things you don't know", 5],
  ["facts you didn't know", 5],
  ["details you missed", 8],
  ["things you missed", 8],
  ["easter eggs", 3],
  ["easter eggs you missed", 8],
  ["what i found", 5],
  ["look what i found", 10],
  ["look what happened", 10],
  ["look what i discovered", 10],
  ["look at this", 5],
  ["check this out", 5],
  ["you have to hear this", 15],
  ["what i discovered", 8],
  ["i finally found", 8],
  ["i finally found out", 10],
  ["i found out", 5],
  ["i figured it out", 5],
  ["finally figured out", 8],
  ["the answer will surprise you", 20],
  ["the answer will shock you", 25],
  ["the results will shock you", 25],
  ["the result will surprise you", 20],
  ["and the result is", 10],
  ["the result was", 8],
  ["the results are in", 8],
  ["and it worked", 5],
  ["did it work", 5],
  ["does it work", 3],
  ["is it real", 5],
  ["is this real", 5],
  ["or is it", 5],
  ["is it worth it", 3],
  ["was it worth it", 3],
  ["i tested", 3],
  ["i tried", 3],
  ["so i tried", 5],
  ["so i tested", 5],
  ["we tried", 3],
  ["i put it to the test", 5],
  ["mystery", 3],
  ["unsolved mystery", 5],
  ["mysterious", 5],
  ["unexplained", 5],
  ["creepy", 3],
  ["haunted", 3],
  ["paranormal", 5],
  ["something strange", 8],
  ["something weird", 8],
  ["something is wrong", 10],
  ["what is this", 5],
  ["what is happening", 5],
  ["what's going on", 5],
  ["can someone explain", 8],

  // ══════════════════════════════════════════════════════════════════════════
  //  5. FAKE PERSONAL DRAMA / LIFE UPDATE BAIT
  // ══════════════════════════════════════════════════════════════════════════
  ["i'm done", 10],
  ["i'm finally done", 15],
  ["i quit", 10],
  ["i'm quitting", 15],
  ["i'm leaving", 10],
  ["i'm leaving youtube", 20],
  ["leaving youtube", 15],
  ["quitting youtube", 15],
  ["this is goodbye", 15],
  ["goodbye", 3],
  ["my last video", 15],
  ["my final video", 15],
  ["last video ever", 20],
  ["saying goodbye", 10],
  ["it's time to go", 10],
  ["time to move on", 8],
  ["moving on", 3],
  ["starting over", 5],
  ["new chapter", 3],
  ["new beginning", 3],
  ["we broke up", 15],
  ["we're breaking up", 15],
  ["we split up", 10],
  ["we separated", 8],
  ["it's complicated", 8],
  ["she left me", 10],
  ["he left me", 10],
  ["they left me", 10],
  ["got dumped", 10],
  ["left me for", 15],
  ["cheated on me", 15],
  ["kicked out", 8],
  ["got kicked out", 10],
  ["kicked me out", 10],
  ["thrown out", 8],
  ["i got fired", 10],
  ["they fired me", 10],
  ["i was fired", 10],
  ["i got arrested", 10],
  ["arrested", 5],
  ["went to jail", 8],
  ["i lost everything", 15],
  ["lost it all", 10],
  ["i lost it all", 15],
  ["we lost everything", 15],
  ["rock bottom", 8],
  ["hit rock bottom", 10],
  ["my darkest moment", 10],
  ["my darkest hour", 10],
  ["my lowest point", 10],
  ["worst day of my life", 10],
  ["worst day ever", 10],
  ["best day of my life", 5],
  ["best day ever", 5],
  ["worst mistake", 8],
  ["biggest mistake", 8],
  ["biggest regret", 8],
  ["my biggest mistake", 10],
  ["my biggest regret", 10],
  ["i ruined my life", 15],
  ["ruined my life", 10],
  ["ruined everything", 10],
  ["destroyed my life", 15],
  ["i cried", 5],
  ["made me cry", 8],
  ["i broke down", 10],
  ["broke down crying", 15],
  ["couldn't stop crying", 15],
  ["tears of joy", 5],
  ["in tears", 5],
  ["emotional", 3],
  ["emotional breakdown", 10],
  ["mental breakdown", 10],
  ["having a breakdown", 10],
  ["i snapped", 8],
  ["i finally snapped", 10],
  ["i lost it", 8],
  ["i lost my mind", 10],
  ["went crazy", 8],
  ["i'm going crazy", 10],
  ["went ballistic", 10],
  ["confronted", 5],
  ["i confronted", 8],
  ["we confronted", 8],
  ["confronting", 5],
  ["calling out", 8],
  ["called out", 8],
  ["i called them out", 10],
  ["calling them out", 10],
  ["apology video", 10],
  ["my apology", 8],
  ["i owe you an apology", 10],
  ["i need to apologize", 10],
  ["i'm sorry", 3],
  ["i need to talk", 5],
  ["we need to talk", 8],
  ["can we talk", 5],
  ["let's talk", 3],
  ["let's be honest", 5],
  ["let's be real", 5],
  ["real talk", 5],
  ["opening up", 5],
  ["getting personal", 5],
  ["story time", 5],
  ["storytime", 5],
  ["sit down for this", 10],
  ["you should sit down", 10],
  ["confession", 5],
  ["my confession", 10],
  ["confessing", 8],
  ["i have a confession", 10],
  ["addressing everything", 10],
  ["addressing the rumors", 10],
  ["clearing things up", 5],

  // ══════════════════════════════════════════════════════════════════════════
  //  6. ENGAGEMENT BAIT / CALLS TO ACTION
  // ══════════════════════════════════════════════════════════════════════════
  ["like and subscribe", 5],
  ["smash that like", 10],
  ["smash the like", 10],
  ["destroy that like", 10],
  ["hit the bell", 5],
  ["hit that bell", 5],
  ["hit that notification", 8],
  ["turn on notifications", 5],
  ["comment below", 3],
  ["let me know in the comments", 3],
  ["drop a comment", 3],
  ["share this", 3],
  ["share this video", 3],
  ["tag someone", 5],
  ["tag a friend", 5],
  ["who else", 3],
  ["am i the only one", 5],
  ["is it just me", 3],
  ["don't forget to", 3],
  ["make sure you", 3],
  ["you won't regret it", 10],
  ["trust me", 3],
  ["trust me on this", 5],
  ["hear me out", 3],
  ["just hear me out", 5],
  ["give me 5 minutes", 8],
  ["give me 10 minutes", 8],

  // ══════════════════════════════════════════════════════════════════════════
  //  7. MONEY / WEALTH / GET RICH
  // ══════════════════════════════════════════════════════════════════════════
  ["how i made", 5],
  ["how to make money", 5],
  ["make money online", 8],
  ["make money fast", 10],
  ["make money from home", 8],
  ["passive income", 3],
  ["side hustle", 3],
  ["side hustles", 3],
  ["made me rich", 10],
  ["making me rich", 10],
  ["get rich", 8],
  ["get rich quick", 15],
  ["get rich fast", 15],
  ["get wealthy", 8],
  ["build wealth", 3],
  ["millionaire", 3],
  ["billionaire", 3],
  ["millionaire lifestyle", 8],
  ["billionaire lifestyle", 8],
  ["free money", 15],
  ["money glitch", 15],
  ["infinite money", 15],
  ["unlimited money", 15],
  ["money hack", 10],
  ["money trick", 10],
  ["money secret", 10],
  ["make $", 5],
  ["earn $", 5],
  ["i made $", 5],
  ["$10,000", 3],
  ["$100,000", 5],
  ["$1,000,000", 8],
  ["$1 million", 8],
  ["how i earned", 5],
  ["financial freedom", 3],
  ["quit your job", 8],
  ["quit my job", 5],
  ["quit my 9 to 5", 8],
  ["quit my 9-5", 8],
  ["fire your boss", 10],
  ["be your own boss", 5],
  ["drop shipping", 3],
  ["dropshipping", 3],
  ["crypto", 2],
  ["to the moon", 5],
  ["bitcoin", 2],
  ["ethereum", 2],
  ["nft", 2],
  ["easy money", 10],
  ["instant money", 12],
  ["guaranteed income", 10],
  ["zero effort", 10],
  ["without working", 10],
  ["while you sleep", 8],
  ["money while sleeping", 10],

  // ══════════════════════════════════════════════════════════════════════════
  //  8. SEXUAL / RELATIONSHIP BAIT
  // ══════════════════════════════════════════════════════════════════════════
  ["gone sexual", 25],
  ["18+", 8],
  ["adults only", 8],
  ["she said yes", 5],
  ["caught cheating", 15],
  ["caught in the act", 15],
  ["caught on camera", 10],
  ["caught red handed", 15],
  ["caught red-handed", 15],
  ["not what it looks like", 15],
  ["it's not what you think", 15],
  ["walked in on", 10],
  ["in bed with", 10],
  ["gold digger", 8],
  ["gold digger prank", 15],
  ["prank on girlfriend", 5],
  ["prank on boyfriend", 5],
  ["prank on wife", 5],
  ["prank on husband", 5],
  ["prank on mom", 5],
  ["prank on dad", 5],
  ["prank gone wrong", 20],
  ["prank gone too far", 20],
  ["she freaked out", 10],
  ["he freaked out", 10],
  ["they freaked out", 10],
  ["she was furious", 10],
  ["he was furious", 10],
  ["she was so mad", 10],
  ["he was so mad", 10],
  ["she was pissed", 10],
  ["he was pissed", 10],
  ["she went crazy", 10],
  ["he went crazy", 10],
  ["she flipped out", 10],
  ["he flipped out", 10],
  ["her reaction", 3],
  ["his reaction", 3],
  ["their reaction", 3],
  ["tinder", 2],
  ["dating app", 2],
  ["blind date", 3],
  ["first date", 2],
  ["kissing prank", 10],
  ["kiss prank", 10],

  // ══════════════════════════════════════════════════════════════════════════
  //  9. OUTRAGE / CONTROVERSY / DRAMA
  // ══════════════════════════════════════════════════════════════════════════
  ["cancelled", 5],
  ["canceled", 5],
  ["gets cancelled", 10],
  ["gets canceled", 10],
  ["got cancelled", 10],
  ["got canceled", 10],
  ["is cancelled", 10],
  ["is canceled", 10],
  ["cancel culture", 5],
  ["should be cancelled", 10],
  ["needs to be cancelled", 10],
  ["drama", 3],
  ["drama alert", 8],
  ["the drama", 5],
  ["all the drama", 8],
  ["drama explained", 5],
  ["beef", 3],
  ["feud", 5],
  ["called out", 8],
  ["calling out", 8],
  ["claps back", 10],
  ["clapped back", 10],
  ["fires back", 10],
  ["fired back", 10],
  ["hits back", 8],
  ["responds to", 3],
  ["finally responds", 8],
  ["response to", 3],
  ["slams", 5],
  ["destroys", 8],
  ["absolutely destroys", 15],
  ["roasts", 5],
  ["gets roasted", 8],
  ["roasted", 5],
  ["burned", 3],
  ["exposes", 10],
  ["exposing", 10],
  ["rant", 3],
  ["epic rant", 10],
  ["goes off", 8],
  ["went off", 8],
  ["going off", 8],
  ["goes off on", 10],
  ["snaps at", 10],
  ["snapped at", 10],
  ["meltdown", 10],
  ["public meltdown", 15],
  ["epic meltdown", 15],
  ["freakout", 10],
  ["freak out", 8],
  ["tantrum", 8],
  ["fight", 3],
  ["fight broke out", 10],
  ["brawl", 5],
  ["heated argument", 8],
  ["screaming match", 10],
  ["confrontation", 5],
  ["public confrontation", 10],
  ["caught lying", 15],
  ["is a fraud", 15],
  ["is a scam", 10],
  ["scam exposed", 15],
  ["scam alert", 10],
  ["exposed as a fraud", 20],
  ["exposed as a scam", 20],
  ["problematic", 3],
  ["toxic", 3],
  ["so toxic", 8],
  ["disgusting", 5],
  ["unforgivable", 8],
  ["shameless", 5],
  ["hypocrite", 8],
  ["hypocrisy", 8],
  ["double standard", 5],
  ["backlash", 5],
  ["massive backlash", 10],
  ["controversy", 5],
  ["controversial", 3],
  ["outrage", 5],
  ["public outrage", 10],
  ["people are furious", 10],
  ["fans are angry", 8],
  ["the internet is angry", 10],
  ["twitter is mad", 8],

  // ══════════════════════════════════════════════════════════════════════════
  // 10. CHALLENGE / DARE / EXTREME
  // ══════════════════════════════════════════════════════════════════════════
  ["24 hours", 3],
  ["24 hour challenge", 8],
  ["48 hours", 5],
  ["72 hours", 5],
  ["for 24 hours", 5],
  ["for 48 hours", 8],
  ["for 72 hours", 8],
  ["overnight", 3],
  ["overnight challenge", 8],
  ["do not try this", 10],
  ["don't try this", 10],
  ["don't try this at home", 10],
  ["do not try this at home", 10],
  ["do not attempt", 10],
  ["almost died", 15],
  ["nearly died", 15],
  ["i almost died", 15],
  ["we almost died", 15],
  ["could have died", 10],
  ["thought i was going to die", 15],
  ["extreme", 3],
  ["extreme challenge", 8],
  ["impossible challenge", 10],
  ["hardest challenge", 8],
  ["last to leave", 8],
  ["last to leave wins", 10],
  ["first to", 3],
  ["last to", 3],
  ["first person to", 5],
  ["last person to", 5],
  ["whoever", 2],
  ["whoever wins", 3],
  ["winner gets", 3],
  ["loser has to", 5],
  ["$1 vs $", 5],
  ["vs $", 3],
  ["cheap vs expensive", 5],
  ["can i survive", 8],
  ["survival challenge", 5],
  ["i survived", 3],
  ["trapped", 5],
  ["locked in", 5],
  ["locked inside", 8],
  ["stranded", 5],
  ["abandoned", 3],
  ["haunted", 3],
  ["3am", 10],
  ["3 am", 10],
  ["at 3am", 15],
  ["at 3 am", 15],
  ["midnight", 3],
  ["at midnight", 5],
  ["ouija board", 8],
  ["do not call", 10],
  ["calling at 3am", 15],

  // ══════════════════════════════════════════════════════════════════════════
  // 11. REACTION / RESPONSE BAIT
  // ══════════════════════════════════════════════════════════════════════════
  ["reacting to", 2],
  ["my reaction", 2],
  ["reaction", 1],
  ["responds", 2],
  ["response", 2],
  ["finally responds", 8],
  ["finally responded", 8],
  ["breaks silence", 10],
  ["broke silence", 10],
  ["breaking silence", 10],
  ["speaks out", 5],
  ["spoke out", 5],
  ["finally speaks", 8],
  ["finally spoke", 8],
  ["speaks for the first time", 10],
  ["opens up", 3],
  ["opened up", 3],
  ["finally opens up", 8],
  ["finally opened up", 8],
  ["gets real", 5],
  ["got real", 5],
  ["gets honest", 5],
  ["got honest", 5],
  ["tells all", 8],
  ["reveals all", 8],
  ["reveals everything", 10],
  ["tells the truth", 8],
  ["spills the tea", 8],
  ["tea time", 5],
  ["the tea", 5],

  // ══════════════════════════════════════════════════════════════════════════
  // 12. FOMO / ARTIFICIAL SCARCITY
  // ══════════════════════════════════════════════════════════════════════════
  ["only today", 8],
  ["today only", 8],
  ["limited time", 5],
  ["limited edition", 3],
  ["ending soon", 5],
  ["going away", 3],
  ["going away forever", 10],
  ["won't last", 5],
  ["won't last long", 8],
  ["before it's gone", 10],
  ["before they sell out", 10],
  ["selling out fast", 8],
  ["almost sold out", 8],
  ["hurry", 5],
  ["hurry up", 5],
  ["right now", 3],
  ["do it right now", 8],
  ["immediately", 3],
  ["don't wait", 5],
  ["stop scrolling", 10],
  ["stop what you're doing", 10],
  ["drop everything", 10],
  ["you're missing out", 10],
  ["missing out", 5],
  ["fomo", 5],
  ["everyone is doing it", 8],
  ["everyone is talking about", 5],
  ["going viral", 5],
  ["went viral", 5],
  ["blowing up", 5],
  ["is blowing up", 8],

  // ══════════════════════════════════════════════════════════════════════════
  // 13. FAKE GENEROSITY / GIVEAWAY BAIT
  // ══════════════════════════════════════════════════════════════════════════
  ["free giveaway", 8],
  ["massive giveaway", 8],
  ["biggest giveaway", 10],
  ["giving away", 3],
  ["i'm giving away", 5],
  ["giving everything away", 10],
  ["surprise gift", 5],
  ["surprising fans", 5],
  ["surprising strangers", 5],
  ["tipping", 3],
  ["generous tip", 5],
  ["$10,000 tip", 8],
  ["i bought", 3],
  ["i bought my mom", 5],
  ["i bought my dad", 5],
  ["i bought my girlfriend", 5],
  ["i bought my boyfriend", 5],
  ["anything you want", 5],
  ["buy anything", 5],
  ["no budget", 8],
  ["unlimited budget", 10],
  ["no spending limit", 10],
  ["blank check", 8],

  // ══════════════════════════════════════════════════════════════════════════
  // 14. LIFE HACK / TRICK BAIT
  // ══════════════════════════════════════════════════════════════════════════
  ["life hack", 3],
  ["life hacks", 3],
  ["genius hack", 8],
  ["genius hacks", 8],
  ["simple trick", 8],
  ["simple tricks", 8],
  ["easy trick", 8],
  ["one simple trick", 15],
  ["one weird trick", 20],
  ["weird trick", 15],
  ["this one trick", 15],
  ["doctors hate", 15],
  ["dentists hate", 15],
  ["experts hate", 15],
  ["professionals hate", 15],
  ["companies don't want you to know", 20],
  ["industry secret", 10],
  ["trade secret", 8],
  ["cheat code", 5],
  ["cheat codes", 5],
  ["shortcut", 2],
  ["shortcuts", 2],
  ["loophole", 8],
  ["legal loophole", 10],
  ["exploit", 5],
  ["glitch", 5],

  // ══════════════════════════════════════════════════════════════════════════
  // 15. COMPARATIVE BAIT
  // ══════════════════════════════════════════════════════════════════════════
  ["bigger than ever", 8],
  ["worse than ever", 10],
  ["better than ever", 5],
  ["faster than ever", 5],
  ["stronger than ever", 5],
  ["bigger than you think", 10],
  ["worse than you think", 12],
  ["worse than we thought", 12],
  ["bigger than we thought", 10],
  ["more than you think", 8],
  ["more dangerous than", 8],
  ["more powerful than", 5],
  ["scarier than", 5],
  ["crazier than", 8],
  ["way worse", 8],
  ["way better", 5],
  ["way bigger", 5],
  ["even worse", 5],
  ["even crazier", 8],
  ["so much worse", 8],
  ["so much better", 5],

  // ══════════════════════════════════════════════════════════════════════════
  // 16. INVERSE PSYCHOLOGY / REVERSE BAIT
  // ══════════════════════════════════════════════════════════════════════════
  ["don't watch this", 15],
  ["do not watch this", 15],
  ["don't click", 15],
  ["do not click", 15],
  ["you shouldn't watch", 15],
  ["you shouldn't click", 15],
  ["stop watching", 8],
  ["don't look", 10],
  ["don't read the comments", 8],
  ["whatever you do", 10],
  ["please don't share", 15],
  ["i shouldn't be showing", 15],
  ["i wasn't supposed to", 15],
  ["they told me not to", 15],
  ["i'm not allowed to", 12],

  // ══════════════════════════════════════════════════════════════════════════
  // 17. NUMBERED / ORDINAL BAIT
  // ══════════════════════════════════════════════════════════════════════════
  ["number 1", 3],
  ["top 10", 3],
  ["top 5", 3],
  ["top 20", 3],
  ["top 50", 3],
  ["top 100", 3],
  ["the last one", 8],
  ["the first one", 5],
  ["the final one", 8],
  ["especially number", 15],
  ["especially #", 15],
  ["wait for number", 15],
  ["number 7", 5],
  ["number 5", 5],
  ["#1 is", 5],
  ["the list", 3],

  // ══════════════════════════════════════════════════════════════════════════
  // 18. SOCIAL PROOF / STATISTICAL BAIT
  // ══════════════════════════════════════════════════════════════════════════
  ["only 1% can", 20],
  ["only 5% can", 15],
  ["only 1% of people", 20],
  ["90% fail", 15],
  ["95% fail", 15],
  ["99% fail", 20],
  ["90% of people fail", 15],
  ["nobody can solve", 10],
  ["nobody can beat", 10],
  ["nobody can guess", 15],
  ["only geniuses", 15],
  ["only smart people", 12],
  ["are you smart enough", 10],
  ["can you solve", 5],
  ["can you beat", 5],
  ["can you spot", 5],
  ["can you find", 3],
  ["impossible to solve", 10],
  ["impossible quiz", 8],
  ["iq test", 5],

  // ══════════════════════════════════════════════════════════════════════════
  // 19. RHETORICAL HOOKS / QUESTIONS
  // ══════════════════════════════════════════════════════════════════════════
  ["what if i told you", 15],
  ["how is this possible", 10],
  ["how is this real", 10],
  ["how is this legal", 12],
  ["is this even legal", 12],
  ["is this even real", 10],
  ["how is this allowed", 10],
  ["how does this exist", 8],
  ["why does nobody", 10],
  ["why is nobody talking", 15],
  ["why is no one talking", 15],
  ["am i dreaming", 8],
  ["is this a dream", 8],
  ["did that just happen", 10],
  ["did this really happen", 10],
  ["i can't unsee", 10],
  ["you can't unsee", 12],
  ["once you see it", 10],

  // ══════════════════════════════════════════════════════════════════════════
  // 20. INTENSIFIERS / FILLER BAIT
  // ══════════════════════════════════════════════════════════════════════════
  ["literally crying", 10],
  ["literally shaking", 10],
  ["literally screaming", 10],
  ["literally died", 10],
  ["actually insane", 12],
  ["actually crying", 10],
  ["genuinely scary", 8],
  ["genuinely terrifying", 10],
  ["genuinely shocked", 10],
  ["legitimately", 3],
  ["lowkey", 3],
  ["highkey", 5],
  ["no way", 5],
  ["no freaking way", 10],
  ["oh my god", 5],
  ["omg", 3],
  ["wtf", 5],
  ["bruh", 3],
  ["bro", 2],
  ["send help", 8],
  ["i'm dead", 5],
  ["i'm literally dead", 10],
  ["help me", 3],
  ["save me", 5],
];


// ─── Heuristic Scoring Function ─────────────────────────────────────────────

// All-caps words that are names, not shouting. Every all-caps token of three
// letters or fewer (UK, NBC, NFL, GTA) is treated the same way.
const CLICKBAIT_ACRONYMS = new Set([
  "NASA", "NATO", "NEWS", "LIVE", "FIFA", "UEFA", "NCAA", "ASMR", "IMAX",
  "CNBC", "NASCAR", "OPEC", "COVID", "UNESCO", "UNICEF", "NVIDIA", "IKEA",
  "LEGO", "HDR", "SPACEX",
]);

function clickbaitIsAcronym(token) {
  const letters = token.replace(/[^A-Za-z]/g, "");
  return (
    letters.length > 0 &&
    letters === letters.toUpperCase() &&
    (letters.length <= 3 || CLICKBAIT_ACRONYMS.has(letters))
  );
}

// "… | Channel Name" or "… • Show Name" at the end is branding, not part of
// the pitch - news channels in particular tag every title "| NBC NEWS",
// which read as shouting.
function clickbaitCoreTitle(title) {
  const m = /^(.*\S)\s*[|\u2022\u00B7]\s*([^|\u2022\u00B7]{1,40})$/.exec(title);
  return m && m[1].length >= 10 ? m[1] : title;
}

// Phrases match whole words: "rant" mustn't fire on "restaurant", or "bro" on
// "browser". A trailing "s" still counts ("leaks", "reactions"). Boundaries
// are only added on sides that end in a letter or digit, so prefixes like
// "make $" keep matching "make $500". Compiled on first use.
let clickbaitPhraseMatchers = null;

function clickbaitMatchers() {
  if (clickbaitPhraseMatchers) return clickbaitPhraseMatchers;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const alnum = /[\p{L}\p{N}]/u;
  const seen = new Set();
  clickbaitPhraseMatchers = [];
  for (const [phrase, pts] of CLICKBAIT_PHRASES) {
    if (seen.has(phrase)) continue; // a few phrases are listed twice
    seen.add(phrase);
    const first = phrase[0];
    const last = phrase[phrase.length - 1];
    const before = alnum.test(first) ? "(?<![\\p{L}\\p{N}])" : "";
    const after = alnum.test(last) ? (/[a-z]/.test(last) ? "s?" : "") + "(?![\\p{L}\\p{N}])" : "";
    clickbaitPhraseMatchers.push({ phrase, pts, re: new RegExp(before + esc(phrase) + after, "u") });
  }
  return clickbaitPhraseMatchers;
}

function scoreClickbait(rawTitle) {
  if (!rawTitle || rawTitle.length < 5) return 0;

  // Curly quotes would stop "won’t believe" matching "won't believe".
  const normalized = rawTitle
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"');
  const title = clickbaitCoreTitle(normalized);

  let score = 0;
  const lower = title.toLowerCase();
  const words = title.split(/\s+/);

  // ── 1. ALL CAPS detection ──
  // Over the words that aren't acronyms - "NASA LIVE: Artemis launch" isn't
  // shouting.
  const prose = words.filter((w) => !clickbaitIsAcronym(w)).join(" ");
  const alphaChars = prose.replace(/[^a-zA-Z]/g, "");
  if (alphaChars.length > 5) {
    const capsChars = prose.replace(/[^A-Z]/g, "");
    const capsRatio = capsChars.length / alphaChars.length;
    if (capsRatio > 0.8) score += 40;
    else if (capsRatio > 0.5) score += 25;
    else if (capsRatio > 0.3) score += 10;
  }

  // ── 2. Excessive punctuation ──
  const exclCount = (title.match(/!/g) || []).length;
  const questCount = (title.match(/\?/g) || []).length;

  if (exclCount >= 3) score += 20;
  else if (exclCount >= 2) score += 10;

  if (questCount >= 3) score += 15;
  else if (questCount >= 2) score += 8;

  // Clusters like !!! or ??? or mixed ?!
  if (/[!?]{3,}/.test(title)) score += 15;
  if (/[?!][!?]/.test(title)) score += 10;

  // ── 3. Emoji density ──
  const emojiMatch = title.match(
    /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F900}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{FE00}-\u{FE0F}\u{200D}\u{20E3}\u{E0020}-\u{E007F}]/gu
  );
  const emojiCount = emojiMatch ? emojiMatch.length : 0;
  if (emojiCount >= 5) score += 25;
  else if (emojiCount >= 3) score += 15;
  else if (emojiCount >= 2) score += 8;

  // ── 4. Ellipsis bait ──
  if (/\.{3,}/.test(title)) score += 10;
  if (/\u2026/.test(title)) score += 10;

  // ── 5. Pipe / arrow separators (common in clickbait formatting) ──
  if (/\|/.test(title)) score += 3;
  if (/[➡→⬇⬆]/.test(title)) score += 5;

  // ── 6. Individual ALL CAPS words in mixed-case titles ──
  // Catches "This is INSANE and SHOCKING" style titles
  const capsWords = words.filter((w) => {
    const letters = w.replace(/[^A-Za-z]/g, "");
    return letters.length >= 4 && letters === letters.toUpperCase() && !CLICKBAIT_ACRONYMS.has(letters);
  });
  if (capsWords.length >= 4) score += 20;
  else if (capsWords.length >= 3) score += 12;
  else if (capsWords.length >= 2) score += 5;

  // ── 7. Numbered list clickbait ("Top 10...", "5 ways...", "7 secrets...") ──
  if (/^\d+\s+(things|ways|reasons|secrets|facts|tips|tricks|hacks|signs|mistakes|rules|steps|methods|foods|habits|lies|truths|people|items|products|tools|apps|games|movies|songs|places|countries|animals|cars|phones|jobs|skills|exercises|foods|drinks|brands|websites|channels|videos)/i.test(title)) {
    score += 8;
  }

  // ── 8. "Number X will shock you" pattern ──
  if (/number\s+\d+\s+(will|is|was|made|left|had)/i.test(title)) score += 20;

  // ── 9. Parenthetical bait - "(NOT CLICKBAIT)", "(GONE WRONG)", "(EMOTIONAL)" ──
  const paren = /\(([A-Z][A-Z\s!?]{3,})\)/.exec(title);
  if (paren && !paren[1].trim().split(/\s+/).every(clickbaitIsAcronym)) score += 15;

  // ── 10. Excessive title length (clickbait tends to be wordy) ──
  if (title.length >= 130) score += 10;
  else if (title.length >= 100) score += 5;

  // ── 11. Vague pronoun / curiosity gap detection ──
  const vagueMatches = lower.match(/\b(this|they|someone|something|everything|everyone|nobody|nothing)\b/g);
  const vagueCount = vagueMatches ? vagueMatches.length : 0;
  if (vagueCount >= 4) score += 18;
  else if (vagueCount >= 3) score += 10;

  // ── 12. Clickbait sentence structure patterns ──
  if (/\bi\s+\w+ed\s+.+and\s+(this|it|everything|something)\s+(happened|changed|broke|went|was)/i.test(title)) score += 15;
  if (/^pov[\s:]/i.test(title)) score += 8;
  if (/\bday\s+\d+\s+of\b/i.test(title)) score += 5;
  if (/\$[\d,]+\s+vs\.?\s+\$[\d,]+/i.test(title)) score += 8;
  if (/^when\s+(you|the|your|i|a|my)\b/i.test(title)) score += 5;
  if (/\bnobody:\s*/i.test(title)) score += 3;

  // ── 13. Title ending in a dramatic CAPS word ──
  const lastWord = /([A-Z]{4,})[.!?]*$/.exec(title);
  if (lastWord && !CLICKBAIT_ACRONYMS.has(lastWord[1])) score += 8;
  if (/[-\u2013\u2014]\s*$/.test(title)) score += 8;

  // ── 14. Hot word density ──
  const hotWords = new Set([
    "insane", "crazy", "epic", "shocking", "unbelievable", "incredible",
    "amazing", "impossible", "destroyed", "exposed", "leaked", "banned",
    "secret", "truth", "hidden", "urgent", "warning", "terrifying",
    "horrifying", "disgusting", "ruined", "devastating", "catastrophic",
    "explosive", "savage", "brutal", "deadly", "cursed", "blessed",
  ]);
  const lowerWords = lower.split(/\s+/).filter(w => w.length > 2);
  if (lowerWords.length > 3) {
    const hotCount = lowerWords.filter(w => hotWords.has(w.replace(/[^a-z]/g, ""))).length;
    const hotRatio = hotCount / lowerWords.length;
    if (hotRatio >= 0.3) score += 15;
    else if (hotRatio >= 0.2) score += 8;
  }

  // ── 15. Word repetition ("GONE GONE GONE", "NO NO NO") ──
  if (/\b(\w{2,})\s+\1\b/i.test(title)) score += 10;

  // ── 16. Keyword / phrase matching (with combo bonus) ──
  let phraseHits = 0;
  for (const m of clickbaitMatchers()) {
    // The substring test is a cheap filter before the regex.
    if (lower.includes(m.phrase) && m.re.test(lower)) {
      score += m.pts;
      phraseHits++;
    }
  }
  // Combo bonus: stacking multiple clickbait phrases is a strong signal
  if (phraseHits >= 5) score += 25;
  else if (phraseHits >= 3) score += 15;

  return score;
}


// ─── Thumbnail Visual Analysis ──────────────────────────────────────────────
// Fetches thumbnail image and analyzes pixel data for clickbait indicators:
//   1. Alert colors: red arrows/circles, yellow text overlays
//   2. Neon/hot colors: magenta, lime green, cyan borders/text
//   3. Oversaturation: artificially pumped-up colors
//   4. Face close-ups: skin-tone dominant regions
//   5. High contrast extremes: dramatic lighting / flashy compositions
// Returns a Promise that resolves to a score bonus (0-30).

// Scores are cached per image, so a thumbnail that reappears (scrolling
// back, a re-render, the same video on another page) isn't fetched again.
// Only YouTube's own image host is ever fetched, without cookies.
const CLICKBAIT_THUMB_CACHE = new Map();
const CLICKBAIT_THUMB_CACHE_MAX = 500;
const CLICKBAIT_THUMB_W = 96;
const CLICKBAIT_THUMB_H = 54;

function scoreThumbnail(imgSrc) {
  if (!imgSrc || !/^https:\/\/i\d*\.ytimg\.com\//.test(imgSrc)) return Promise.resolve(0);
  const key = imgSrc.split("?")[0];
  const cached = CLICKBAIT_THUMB_CACHE.get(key);
  if (cached) return cached;

  const pending = fetch(imgSrc, { credentials: "omit" })
    .then(function (res) {
      if (!res.ok) throw new Error("thumbnail " + res.status);
      return res.blob();
    })
    .then(function (blob) {
      return createImageBitmap(blob);
    })
    .then(function (bitmap) {
      // A small copy is plenty for colour ratios and costs a fraction of a
      // full-size decode and pixel walk.
      var w = CLICKBAIT_THUMB_W;
      var h = CLICKBAIT_THUMB_H;
      var canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      var ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0, w, h);
      if (bitmap.close) bitmap.close();

      var imageData = ctx.getImageData(0, 0, w, h);
      var data = imageData.data;
      var sampled = 0;
      var alertPixels = 0;    // red arrows, yellow text
      var neonPixels = 0;     // magenta, lime, cyan
      var highSatPixels = 0;  // oversaturated colors
      var skinPixels = 0;     // skin-tone regions (face close-ups)
      var veryBright = 0;     // near-white pixels
      var veryDark = 0;       // near-black pixels
      var brightnessSum = 0;
      var step = 1; // the downscaled copy is small enough to read every pixel

      for (var i = 0; i < data.length; i += step * 4) {
        var r = data[i];
        var g = data[i + 1];
        var b = data[i + 2];
        sampled++;

        var brightness = (r + g + b) / 3;
        brightnessSum += brightness;

        // ── Alert colors (red arrows/circles, yellow text) ──
        if (r > 200 && g < 80 && b < 80) alertPixels++;
        else if (r > 200 && g > 180 && b < 80) alertPixels++;

        // ── Neon/hot colors (magenta, lime green, bright cyan) ──
        // Magenta: high R, low G, high B
        if (r > 200 && g < 80 && b > 150) neonPixels++;
        // Lime green: low R, high G, low B
        else if (r < 80 && g > 200 && b < 80) neonPixels++;
        // Bright cyan: low R, high G, high B
        else if (r < 80 && g > 200 && b > 200) neonPixels++;

        // ── Oversaturation detection ──
        // High saturation = one channel dominates, big gap between max and min
        var maxC = Math.max(r, g, b);
        var minC = Math.min(r, g, b);
        var gap = maxC - minC;
        if (gap > 180 && maxC > 200) highSatPixels++;

        // ── Skin tone detection (face close-ups) ──
        // Broad skin tone range across ethnicities
        if (r > 80 && g > 50 && b > 30 &&
            r > g && g > b &&
            r - b > 30 && r - b < 150 &&
            brightness > 60 && brightness < 230) {
          skinPixels++;
        }

        // ── Brightness extremes ──
        if (brightness > 240) veryBright++;
        if (brightness < 15) veryDark++;
      }

      if (sampled === 0) return 0;

      var thumbScore = 0;

      // ── 1. Alert color score (red/yellow) ──
      var alertRatio = alertPixels / sampled;
      if (alertRatio > 0.08) thumbScore += 20;
      else if (alertRatio > 0.04) thumbScore += 10;
      else if (alertRatio > 0.02) thumbScore += 5;

      // ── 2. Neon color score (magenta/lime/cyan) ──
      var neonRatio = neonPixels / sampled;
      if (neonRatio > 0.06) thumbScore += 15;
      else if (neonRatio > 0.03) thumbScore += 8;
      else if (neonRatio > 0.015) thumbScore += 3;

      // ── 3. Oversaturation score ──
      var satRatio = highSatPixels / sampled;
      if (satRatio > 0.25) thumbScore += 12;
      else if (satRatio > 0.15) thumbScore += 6;

      // ── 4. Face close-up score (skin tone dominance) ──
      var skinRatio = skinPixels / sampled;
      if (skinRatio > 0.40) thumbScore += 10;  // huge face filling thumbnail
      else if (skinRatio > 0.30) thumbScore += 5;

      // ── 5. High contrast score (bright + dark extremes together) ──
      var brightRatio = veryBright / sampled;
      var darkRatio = veryDark / sampled;
      if (brightRatio > 0.05 && darkRatio > 0.15) thumbScore += 8;
      else if (brightRatio > 0.03 && darkRatio > 0.10) thumbScore += 4;

      // Cap thumbnail score at 30 to avoid over-penalizing
      return Math.min(thumbScore, 30);
    })
    .catch(function () {
      return 0; // network or decode error - skip thumbnail analysis
    });

  CLICKBAIT_THUMB_CACHE.set(key, pending);
  if (CLICKBAIT_THUMB_CACHE.size > CLICKBAIT_THUMB_CACHE_MAX) {
    CLICKBAIT_THUMB_CACHE.delete(CLICKBAIT_THUMB_CACHE.keys().next().value);
  }
  return pending;
}


// ─── Channel Reputation ─────────────────────────────────────────────────────
// Tracks average clickbait scores per channel. Channels that consistently
// produce clickbait get a score bonus applied to all their videos.

// Channel names come from the page, so the table has no prototype: a channel
// called "__proto__" or "constructor" must be just another key, not a way to
// write onto Object.prototype.
function clickbaitChannelTable(stored) {
  var table = Object.create(null);
  if (stored && typeof stored === "object") {
    for (var k of Object.keys(stored)) {
      var e = stored[k];
      if (e && Number.isFinite(e.total) && Number.isFinite(e.count) && e.count > 0) {
        table[k] = { total: e.total, count: e.count };
      }
    }
  }
  return table;
}

function getChannelBonus(channelName, channelScores) {
  if (!channelName || !channelScores) return 0;
  var entry = Object.prototype.hasOwnProperty.call(channelScores, channelName) ? channelScores[channelName] : null;
  if (!entry || entry.count < 3) return 0; // need at least 3 videos to judge
  var avg = entry.total / entry.count;
  if (avg > 60) return 20;
  if (avg > 45) return 10;
  if (avg > 35) return 5;
  return 0;
}

function updateChannelScore(channelName, score, channelScores) {
  if (!channelName || !channelScores) return;
  if (!Object.prototype.hasOwnProperty.call(channelScores, channelName)) {
    channelScores[channelName] = { total: 0, count: 0 };
  }
  channelScores[channelName].total += score;
  channelScores[channelName].count += 1;

  // Cap at 200 channels - evict least-seen channels
  var keys = Object.keys(channelScores);
  if (keys.length > 200) {
    var minKey = null;
    var minCount = Infinity;
    for (var k of keys) {
      if (channelScores[k].count < minCount) {
        minCount = channelScores[k].count;
        minKey = k;
      }
    }
    if (minKey) delete channelScores[minKey];
  }
}
