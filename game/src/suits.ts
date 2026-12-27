/* Selectable wetsuit colourways (pure data, no rendering). The suit is
   the main body colour; accent drives the vest, cap, belt and panels. */
export interface SuitDef{
  id:string; name:string; suit:number; accent:number; dark:number;
}
export const SUITS:SuitDef[]=[
  {id:'ocean',   name:'Ocean / Coral',   suit:0x0e7490, accent:0xff5a4e, dark:0x083344},
  {id:'midnight',name:'Midnight / Sun',  suit:0x1e293b, accent:0xffd23f, dark:0x0f172a},
  {id:'crimson', name:'Crimson / White', suit:0xb91c1c, accent:0xf8fafc, dark:0x450a0a},
  {id:'forest',  name:'Forest / Lime',   suit:0x166534, accent:0xa3e635, dark:0x052e16},
  {id:'grape',   name:'Grape / Pink',    suit:0x6d28d9, accent:0xf472b6, dark:0x2e1065},
  {id:'charcoal',name:'Charcoal / Ember',suit:0x334155, accent:0xfb923c, dark:0x111827},
];
export function suitByIdx(idx:number):SuitDef{
  return SUITS[Math.max(0,Math.min(SUITS.length-1,Math.floor(idx)||0))];
}
export function suitCss(hex:number):string{
  return '#'+hex.toString(16).padStart(6,'0');
}
