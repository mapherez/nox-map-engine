import type { Kind } from "./world";

// Each illustration has the same 100 × 100 view box and a ground anchor at (50, 86).
const pillar = `
<defs><radialGradient id="fire"><stop stop-color="#ff481a"/><stop offset="1" stop-color="#b32714" stop-opacity="0"/></radialGradient></defs>
<ellipse cx="50" cy="79" rx="50" ry="20" fill="url(#fire)"/>
<path fill="#21131b" stroke="#eca570" stroke-width="1.5" d="M8 88 23 78 21 65 31 73 37 45 37 10 43 15 47 5 53 2 59 10 64 6 65 34 68 29 67 49 72 65 80 54 79 76 94 87 69 92 44 90 23 93Z"/>
<path fill="#633944" d="M39 13 43 19 52 6 45 38 39 47Z"/>
<path fill="#100f18" d="M54 33 61 10 64 26 61 49Z"/>
<path stroke="#e44d22" fill="none" stroke-width="1.6" d="M61 11 57 19 62 25 57 31 57 42M44 23 47 32 41 39 42 47 39 53M50 54 57 60 51 75M59 44 67 50 66 66 76 79 58 86"/>
<path fill="#53404a" d="M40 23 48 32 41 61 39 80 32 85 37 52ZM53 6 55 27 47 50 51 24ZM25 70 33 81 30 88Z"/>
<path fill="#0f1018" d="M52 32 57 53 61 32 69 66 64 84 78 89 47 84Z"/>
<path fill="#a13429" d="M54 9 49 37 54 50 44 78 50 70 56 48 54 35 58 22ZM64 24 61 50 64 62 68 42ZM77 62 67 78 76 73ZM31 77 25 86 43 82Z"/>
<g fill="none" stroke="#ff5c23" stroke-width="2" stroke-linejoin="round"><path d="M53 14 47 38 51 48 42 71 43 78 34 85M25 77 32 86 16 88M57 83 66 68 62 57 65 45M72 85 81 83 75 78"/></g>
<path stroke="#ffda59" stroke-width="1.2" fill="none" d="M47 36 52 49 45 64M64 64 66 68 61 76M34 84 48 83 53 87"/>
<path fill="#ee4622" d="M54 59 56 68 51 72ZM38 36 40 43 37 51Z"/>
<path stroke="#f56327" stroke-width="1.5" d="M13 88 32 88 48 84 54 89 68 87 80 89 87 86M40 77 30 80 27 72 30 85" fill="none"/>`;

const tree = `
<defs><radialGradient id="canopy" cx=".35" cy=".35"><stop stop-color="#b3c352"/><stop offset=".46" stop-color="#588030"/><stop offset="1" stop-color="#153e32"/></radialGradient></defs>
<path fill="#143a29" stroke="#f1dc8f" stroke-width="2" d="M35 88 43 75 42 61Q25 70 23 58Q5 60 10 46Q-1 35 15 28Q10 16 30 16Q38 3 52 12Q70 5 76 23Q94 19 90 38Q104 56 82 56Q76 70 58 60L59 74 75 88 56 85 45 90Z"/>
${[
  [20, 42, 13],
  [25, 28, 12],
  [68, 27, 17],
  [53, 25, 15],
  [38, 22, 12],
  [78, 40, 14],
  [32, 47, 15],
  [58, 45, 19],
  [38, 33, 12],
  [50, 32, 14],
]
  .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#canopy)"/>`)
  .join("")}
<path fill="#342b21" stroke="#c49d49" stroke-width="1.4" d="M15 88Q49 81 42 62L20 39 40 52 32 34 48 53 52 29 55 52 74 31 63 51 83 41 59 61Q53 74 81 88L58 83 60 89 47 83 33 90 35 84Z"/>
<path d="M35 83Q58 67 40 52M51 79 52 60 72 45M49 57 50 45" stroke="#ffde58" fill="none" stroke-width="2"/>
<path fill="#fff19a" d="M51 41 53 53 61 55 53 58 50 69 48 58 40 56 48 53Z"/>
<g fill="#fff598">${Array.from({ length: 42 }, (_, i) => `<circle cx="${17 + ((i * 53) % 65)}" cy="${21 + ((i * 17) % 32)}" r="${0.9 + (i % 3) * 0.35}"/>`).join("")}</g>`;

const city = `
<g stroke="#473522" stroke-width="2.6" stroke-linejoin="round">
<path fill="#efcf91" d="M18 86V43H34V57H39V28H58V55H64V40H80V86Z"/>
<path fill="#c17843" d="M18 86V55H27V84ZM50 81V28H58V81ZM73 86V44H80V86Z"/>
<path fill="#813725" d="M12 45 26 19 39 45ZM33 30 49 5 64 30ZM59 43 72 17 86 43Z"/>
<path stroke="#ffcf70" d="M17 42 25 25M39 27 48 10M64 40 72 22"/>
<path fill="#e1c18b" d="M7 86V59H18V66H29V59H40V66H52V59H64V66H75V59H89V86Z"/>
<path fill="#352723" d="M39 86V79Q49 64 59 79V86ZM24 49H27V56H24ZM46 36H50V45H46ZM71 47H74V54H71Z"/>
<path d="M4 88H94" stroke-width="4"/></g>`;
const cave = `
<g stroke-linejoin="round" stroke-width="2.5">
<path fill="#847865" stroke="#fae2a2" d="M4 84 15 61 18 42 35 32 42 21 59 26 73 18 79 51 89 57 95 83 78 89 18 87Z"/>
<path fill="#514437" d="M71 23 64 40 46 42 25 64 16 85 78 86 90 78 75 54Z"/>
<path fill="#d2bd8e" d="M16 66 21 44 35 36 27 53ZM37 39 44 24 56 30ZM69 25 74 47 60 38Z"/>
<path fill="#141b1d" stroke="#cfa963" d="M23 83Q26 51 49 46Q74 47 77 84Z"/>
<path fill="#3ba5a0" stroke="#f3d9a1" d="M14 86 37 82H73L91 87 62 89 44 93Z"/>
<path fill="#f3cc75" d="M51 50V74H35Q48 62 51 50M54 57 67 73H54Z"/>
<path stroke="#cc8b45" d="M31 76H72L63 83H42Z"/></g>`;
const drawings: Partial<Record<Kind, string>> = { pillar, tree, city, cave };
export function symbol(kind: Kind) {
  const shape = drawings[kind];
  if (!shape) return;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 100 100"><ellipse fill="#170f09" fill-opacity="0.62" cx="52" cy="87" rx="45" ry="9"/>${shape}</svg>`;
}
