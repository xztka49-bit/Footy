/* ============================================================================
 * Media, interviews, social feed and fan growth (spec §9).
 * ========================================================================== */
import type { GameSave, Interview, InterviewOption, NewsItem, SocialPost } from './types';
import { RNG, clamp, uid } from './util';

const OUTLETS = ['Sky Sports', 'The Athletic', 'Marca', 'Gazzetta dello Sport', 'Kicker', 'L’Équipe', 'BBC Sport', 'ESPN FC', 'Goal.com'];
const FAN_HANDLES = ['@ultras_2002', '@footyfan_92', '@thefootballdaily', '@tifosi_madrid', '@kopites_voice', '@vamos_laliga', '@calcio_king', '@serieA_moments', '@bundesliga_buzz', '@allez_ligue1', '@transfer_guru', '@matchday_vibes', '@goldenboy_watch', '@themanager_zone'];

export const INTERVIEW_QUESTIONS = [
  'How do you reflect on that performance?',
  'There are rumours linking you with a big move — what do you say?',
  'Your rivals are putting the pressure on. How do you respond?',
  'The fans are dreaming of silverware this season. Is it realistic?',
  'What did the manager say to you before the game?',
  'Who is the toughest opponent you have faced this season?',
];

export function makeInterview(day: number, rng: RNG, outlet?: string): Interview {
  const question = rng.pick(INTERVIEW_QUESTIONS);
  const options: InterviewOption[] = [
    { id: 'humble', label: 'Humble', quote: 'It is a team game. I just try to help the lads and we take it one match at a time.', effectText: '+10% Team Chemistry, manager trust up' },
    { id: 'bold', label: 'Confident / Bold', quote: 'We fear nobody. I am here to win trophies and I will drag this team to the top.', effectText: 'Faster Fame & fans, higher rival pressure' },
    { id: 'strategic', label: 'Strategic', quote: 'Our partners and the club deserve credit — the project is growing every year.', effectText: 'Sponsor interest & jersey sales boost' },
  ];
  return { id: uid('INT'), day, outlet: outlet ?? rng.pick(OUTLETS), question, options };
}

/** Apply the chosen interview answer to the career player + club. */
export function applyInterview(save: GameSave, interview: Interview, choice: 'humble' | 'bold' | 'strategic', rng: RNG): string {
  const p = save.player;
  if (!p) return 'No career player.';
  let result = '';
  if (choice === 'humble') {
    p.teamChemistry = clamp(p.teamChemistry + 10, 0, 100);
    p.trustManager = clamp(p.trustManager + 8, 0, 100);
    p.morale = clamp(p.morale + 3, 0, 100);
    result = 'The dressing room responds well to your humility. Team chemistry +10%, manager trust up.';
  } else if (choice === 'bold') {
    const gain = Math.round(1200 + p.fame * 25);
    p.followers += gain;
    p.fans += Math.round(gain * 0.35);
    p.fame = clamp(p.fame + 6, 0, 100);
    p.morale = clamp(p.morale + 5, 0, 100);
    p.trustManager = clamp(p.trustManager - 2, 0, 100);
    result = `The quotes go viral. Followers +${gain.toLocaleString()}, fame +6. Rival fans are circling.`;
    if (save.manager) pushSocial(save, { kind: 'fan', author: '@rival_ultras', text: 'Bold talk from the new boy… let’s see it when it matters. 👀', tone: 'negative', likes: rng.int(40, 400) }, rng);
  } else {
    p.sponsorInterest = clamp(p.sponsorInterest + 18, 0, 100);
    p.followers += 600;
    if (save.finance) save.finance.jerseyRevenueM = Math.round((save.finance.jerseyRevenueM + 0.4) * 10) / 10;
    result = 'Sponsors are impressed. Sponsor interest +18, jersey sales boost (+£0.4m), followers +600.';
  }
  interview.answered = choice;
  interview.resultText = result;
  addNews(save, { category: 'media', title: `${interview.outlet}: ${choice === 'humble' ? 'A humble tone' : choice === 'bold' ? 'A bold statement' : 'A commercial masterclass'}`, body: result });
  return result;
}

export function addNews(save: GameSave, n: { category: NewsItem['category']; title: string; body: string }): void {
  save.news.unshift({ id: uid('N'), day: save.dayIndex, ...n });
  if (save.news.length > 120) save.news.length = 120;
}

export function pushSocial(save: GameSave, post: { kind: SocialPost['kind']; author: string; text: string; tone: SocialPost['tone']; likes: number }, rng?: RNG): void {
  save.social.unshift({ id: uid('S'), day: save.dayIndex, ...post });
  if (save.social.length > 80) save.social.length = 80;
}

/** Daily social feed generation: follower growth and fan chatter. */
export function dailySocial(save: GameSave, rng: RNG): { followerGain: number; posts: SocialPost[] } {
  const p = save.player;
  const created: SocialPost[] = [];
  let followerGain = 0;
  if (p) {
    const base = Math.round((p.fame * 12 + p.fans * 0.0008 + 30) * rng.float(0.7, 1.3));
    followerGain = Math.max(0, base);
    p.followers += followerGain;
    p.fans += Math.round(followerGain * 0.15);
    // form-driven follower drift
    if (p.form >= 7.6) p.fame = clamp(p.fame + 0.35, 0, 100);
    else if (p.form <= 6.0) p.fame = clamp(p.fame - 0.15, 0, 100);
  }
  // 35% chance of a social post per day
  if (rng.chance(0.35)) {
    const tone: SocialPost['tone'] = p && p.form >= 7 ? 'positive' : p && p.form < 6.2 ? 'negative' : 'neutral';
    const texts = tone === 'positive'
      ? [`This lad is the real deal 🔥`, `Best player on the pitch today. No debate.`, `Give him the captaincy already!`, `Player of the month material ⭐`]
      : tone === 'negative'
        ? [`Not good enough today. Sort it out.`, `Overrated? I’m starting to wonder…`, `The fans deserve better than that.`, `Time for a big reaction next week.`]
        : [`Big game coming up. COME ON! 🙌`, `Matchday vibes. Let’s get the three points.`, `Who’s your prediction for the weekend?`, `Training ground photos look sharp 👀`];
    const post: SocialPost = { id: uid('S'), day: save.dayIndex, kind: rng.chance(0.5) ? 'fan' : 'pundit', author: rng.pick(FAN_HANDLES), text: rng.pick(texts), tone, likes: rng.int(20, 900) + (p ? Math.round(p.fame * 15) : 0) };
    save.social.unshift(post);
    if (save.social.length > 80) save.social.length = 80;
    created.push(post);
  }
  return { followerGain, posts: created };
}

/** Headline generated after a match. */
export function matchHeadline(save: GameSave, clubName: string, opponentName: string, gf: number, ga: number, playerName?: string, goals = 0): { title: string; body: string } {
  const rng = new RNG(save.dayIndex * 7919 + gf * 31 + ga);
  const win = gf > ga;
  const title = win ? `${clubName} ${gf}-${ga} ${opponentName}: ${playerName && goals >= 2 ? `${playerName} steals the show` : 'three points in the bag'}` : gf === ga ? `${clubName} ${gf}-${ga} ${opponentName}: honours even` : `${clubName} ${gf}-${ga} ${opponentName}: a night to forget`;
  const body = rng.pick([
    `${clubName} ${win ? 'claimed a deserved victory' : gf === ga ? 'were held' : 'fell to defeat'} against ${opponentName} in front of a packed house.`,
    `A ${win ? 'commanding' : gf === ga ? 'frustrating' : 'disappointing'} display from ${clubName} ends ${gf}-${ga} against ${opponentName}.`,
  ]);
  return { title, body };
}

/** Daily news headline generation (spec §3 social/news updates). */
export function dailyHeadline(save: GameSave, rng: RNG): NewsItem | null {
  if (!rng.chance(0.45)) return null;
  const p = save.player;
  const templates: { category: NewsItem['category']; title: string; body: string }[] = [
    { category: 'transfer', title: 'Transfer gossip: scouts spotted at the weekend', body: 'Several clubs sent scouts to watch the latest round of fixtures.' },
    { category: 'social', title: 'Fans trend the hashtag #Matchday', body: 'Supporters are filling timelines with predictions ahead of the next round.' },
    { category: 'media', title: 'Pundits debate the race for Europe', body: 'Analysts say the top-four race is the most open in years.' },
    { category: 'finance', title: 'Broadcast rights talks heat up', body: 'League officials are reportedly close to a new TV deal.' },
    { category: 'training', title: 'Training ground report: intensity rising', body: 'Coaches have stepped up the intensity ahead of a busy schedule.' },
  ];
  const t = rng.pick(templates);
  if (p && rng.chance(0.4)) {
    return { id: uid('N'), day: save.dayIndex, category: 'social', title: `${p.profile.name} is trending in ${p.profile.nationality}`, body: `Fans back home are following every touch of the ${p.profile.position}.` };
  }
  return { id: uid('N'), day: save.dayIndex, ...t };
}
