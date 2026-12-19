/* ============================================================================
 * Light i18n: English + Burmese (Myanmar) UI labels.
 * Ability names also come from seed.burmeseLabels when language === 'my'.
 * ========================================================================== */
import type { AbilityKey } from '../core/types';

export type Lang = 'en' | 'my';

type Dict = Record<string, [string, string]>; // [en, my]

const D: Dict = {
  appName: ['Footy Master', 'ဘောလုံးမဟာ'],
  tagline: ['European Football Simulator 2002–2026', 'ဥရောပဘောလုံးအသင်း ၂၀၀၂–၂၀၂၆'],
  continueGame: ['Continue', 'ဆက်လက်ကစားရန်'],
  newGame: ['New Game', 'ဂိမ်းအသစ်'],
  loadGame: ['Load Game', 'ဂိမ်းဖွင့်ရန်'],
  dashboard: ['Dashboard', 'ပင်မစာမျက်နှာ'],
  squad: ['Squad', 'အသင်းသားများ'],
  lineup: ['Lineup', 'ပွဲထွက်အသင်း'],
  player: ['Player', 'ကစားသမား'],
  skills: ['Skills', 'ကျွမ်းကျင်မှုများ'],
  transfers: ['Transfers', 'ပြောင်းရွှေ့မှု'],
  tables: ['Tables', 'အဆင့်ဇယား'],
  fixtures: ['Fixtures', 'ပွဲစဉ်များ'],
  news: ['News', 'သတင်း'],
  social: ['Social', 'လူမှုကွန်ရက်'],
  history: ['History', 'မှတ်တမ်း'],
  finance: ['Finance', 'ဘဏ္ဍာရေး'],
  seed: ['Seed & Data', 'ဒေတာနှင့် စစ်ဆေးမှု'],
  settings: ['Settings', 'ဆက်တင်များ'],
  nextDay: ['Next Day', 'နောက်တစ်နေ့'],
  toMatch: ['To Match Day', 'ပွဲနေ့သို့'],
  week: ['1 Week', '၁ ပတ်'],
  month: ['1 Month', '၁ လ'],
  seasonEnd: ['Season End', 'ရာသီအဆုံး'],
  skipHint: ['Skip time — auto-stops on matches, offers, interviews & injuries', 'အချိန်ကျော်ပါ — ပွဲစဉ်၊ ကမ်းလှမ်းမှု၊ အင်တာဗျူး၊ ထိခိုက်ဒဏ်ရာတွင် အလိုအလျောက်ရပ်မည်'],
  balance: ['Balance', 'လက်ကျန်ငွေ'],
  nextMatch: ['Next Match', 'နောက်ပွဲ'],
  table: ['League Table', 'အဆင့်ဇယား'],
  position: ['Position', 'အဆင့်'],
  played: ['P', 'ပ'],
  won: ['W', 'အ'],
  drawn: ['D', 'သ'],
  lost: ['L', 'ရ'],
  pts: ['Pts', 'ပွိုင့်'],
  goalDiff: ['GD', 'ဂိုးကွာ'],
  accept: ['Accept', 'လက်ခံ'],
  reject: ['Reject', 'ငြင်း'],
  counter: ['Counter +15%', 'တန်ဖိုးတိုး +၁၅%'],
  close: ['Close', 'ပိတ်'],
  confirm: ['Confirm', 'အတည်ပြု'],
  cancel: ['Cancel', 'မလုပ်'],
  back: ['Back', 'နောက်သို့'],
  start: ['Start', 'စတင်'],
  modeCareer: ['Career', 'ကစားသမားဘဝ'],
  modeClub: ['Club', 'ကလပ်'],
  modeCareerClub: ['Career Club', 'ကစားသမား + ကလပ်'],
  save: ['Save', 'သိမ်း'],
  delete: ['Delete', 'ဖျက်'],
  loading: ['Loading…', 'ဖွင့်နေသည်…'],
  online: ['Cloud sync on', 'တိမ်တိုက်သိမ်းဆည်းမှု ဖွင့်'],
  offline: ['Local mode', 'ဒေသတွင်းသိမ်းဆည်းမှု'],
};

export function t(key: string, lang: Lang): string {
  const e = D[key];
  if (!e) return key;
  return lang === 'my' ? e[1] : e[0];
}

export function abilityLabel(key: AbilityKey, lang: Lang, burmese: Record<string, string>): string {
  if (lang === 'my') {
    const b = burmese?.[key];
    if (b && b !== 'Freekick') return b;
  }
  return key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export const POSITION_LABELS: Record<string, string> = {
  GK: 'Goalkeeper', CB: 'Centre Back', LB: 'Left Back', RB: 'Right Back', CDM: 'Defensive Mid', CM: 'Central Mid',
  CAM: 'Attacking Mid', LM: 'Left Mid', RM: 'Right Mid', LW: 'Left Wing', RW: 'Right Wing', SS: 'Second Striker', CF: 'Centre Forward', ST: 'Striker',
};
