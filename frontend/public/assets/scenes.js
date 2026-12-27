/* ShelfSense — animated kitchen scenes (SVG + CSS), shared by cook.html and short.html.
 *   ShelfSenseScenes.SCENES[kind]  kind: ing | prep | boil | sear | bake | mix | pack | serve
 *   Gradients and animation CSS are injected automatically once the page has a <body>.
 */
(function () {
  const CSS = `
  .steam { animation: steam 2.6s ease-in infinite; opacity: 0; transform-box: fill-box; transform-origin: center bottom; } .steam.s2 { animation-delay: .8s; } .steam.s3 { animation-delay: 1.6s; }
  .bub { animation: bubble 1.8s ease-in infinite; opacity: 0; transform-box: fill-box; transform-origin: center; } .bub.b2 { animation-delay: .5s; } .bub.b3 { animation-delay: 1s; } .bub.b4 { animation-delay: 1.4s; }
  .flame { animation: flame .5s ease-in-out infinite alternate; transform-box: fill-box; transform-origin: center bottom; } .flame.f2 { animation-delay: .15s; } .flame.f3 { animation-delay: .3s; }
  .spark { animation: spark 1.1s ease-out infinite; opacity: 0; } .spark.k2 { animation-delay: .3s; } .spark.k3 { animation-delay: .6s; } .spark.k4 { animation-delay: .85s; }
  .knife { animation: chop .7s ease-in-out infinite; transform-box: view-box; transform-origin: 232px 70px; }
  .pc { animation: piece .7s ease-out infinite; transform-box: fill-box; transform-origin: center; } .pc.p2 { animation-delay: .12s; } .pc.p3 { animation-delay: .24s; }
  .glow { animation: ovenGlow 2.2s ease-in-out infinite; } .wave { animation: wave 2s ease-in-out infinite; opacity: 0; } .wave.w2 { animation-delay: .6s; } .wave.w3 { animation-delay: 1.2s; }
  .spoon { animation: stir 2.2s linear infinite; transform-box: view-box; transform-origin: 160px 128px; }
  .lid { animation: lid 2.4s ease-in-out infinite; transform-box: fill-box; } .lid.l2 { animation-delay: .35s; } .lid.l3 { animation-delay: .7s; }
  .tick { animation: tick 2.4s ease-out infinite; opacity: 0; transform-box: fill-box; transform-origin: center; } .tick.t2 { animation-delay: .35s; } .tick.t3 { animation-delay: .7s; }
  .twinkle { animation: twinkle 1.6s ease-in-out infinite; transform-box: fill-box; transform-origin: center; } .twinkle.w2 { animation-delay: .5s; } .twinkle.w3 { animation-delay: 1s; }

  @keyframes steam { 0% { transform: translateY(0) scaleX(.8); opacity: 0; } 25% { opacity: .75; } 100% { transform: translateY(-38px) scaleX(1.25); opacity: 0; } }
  @keyframes bubble { 0% { transform: translateY(6px) scale(.5); opacity: 0; } 30% { opacity: .9; } 100% { transform: translateY(-16px) scale(1.15); opacity: 0; } }
  @keyframes flame { from { transform: scaleY(.8) skewX(-4deg); } to { transform: scaleY(1.18) skewX(4deg); } }
  @keyframes spark { 0% { transform: translate(0,0) scale(1); opacity: 0; } 15% { opacity: 1; } 100% { transform: translate(var(--dx,10px), -46px) scale(.3); opacity: 0; } }
  @keyframes chop { 0%,100% { transform: rotate(-14deg); } 45% { transform: rotate(8deg); } }
  @keyframes piece { 0%,40% { transform: translateY(0) rotate(0); } 60% { transform: translateY(-12px) rotate(25deg); } 100% { transform: translateY(0) rotate(0); } }
  @keyframes ovenGlow { 0%,100% { opacity: .75; } 50% { opacity: 1; } }
  @keyframes wave { 0% { transform: translateY(8px); opacity: 0; } 40% { opacity: .6; } 100% { transform: translateY(-14px); opacity: 0; } }
  @keyframes stir { to { transform: rotate(360deg); } }
  @keyframes lid { 0%,15% { transform: translateY(-34px); } 35%,100% { transform: translateY(0); } }
  @keyframes tick { 0%,35% { transform: scale(0); opacity: 0; } 50% { transform: scale(1.25); opacity: 1; } 65%,100% { transform: scale(1); opacity: 1; } }
  @keyframes twinkle { 0%,100% { transform: scale(.4) rotate(0); opacity: .3; } 50% { transform: scale(1.1) rotate(45deg); opacity: 1; } }
  `;
  const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
  <linearGradient id="cx-steel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F1F5F9"/><stop offset=".5" stop-color="#A8B4C4"/><stop offset="1" stop-color="#64748B"/></linearGradient>
  <linearGradient id="cx-pot" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#E2E8F0"/><stop offset=".4" stop-color="#94A3B8"/><stop offset="1" stop-color="#475569"/></linearGradient>
  <linearGradient id="cx-wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E2AE72"/><stop offset="1" stop-color="#B07A44"/></linearGradient>
  <linearGradient id="cx-flame" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#DC2626"/><stop offset=".55" stop-color="#F97316"/><stop offset="1" stop-color="#FDE047"/></linearGradient>
  <linearGradient id="cx-water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7DD3FC"/><stop offset="1" stop-color="#0284C7"/></linearGradient>
  <linearGradient id="cx-oven" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3B4658"/><stop offset="1" stop-color="#1E2735"/></linearGradient>
  <radialGradient id="cx-hot" cx=".5" cy=".6" r=".7"><stop offset="0" stop-color="#FFD27A"/><stop offset=".55" stop-color="#F97316"/><stop offset="1" stop-color="#9A2A0A"/></radialGradient>
  <radialGradient id="cx-food" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#F4B183"/><stop offset=".6" stop-color="#C9733E"/><stop offset="1" stop-color="#7A3E1B"/></radialGradient>
  <radialGradient id="cx-plate" cx=".4" cy=".3" r=".9"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#CBD5E1"/></radialGradient>
  <linearGradient id="cx-glass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#E0F2FE" stop-opacity=".9"/><stop offset="1" stop-color="#7DD3FC" stop-opacity=".45"/></linearGradient>
  <linearGradient id="cx-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FEF08A"/><stop offset=".5" stop-color="#FBBF24"/><stop offset="1" stop-color="#B45309"/></linearGradient>
</defs></svg>`;
  const SCENES = {
    ing: `<svg viewBox="0 0 320 220" aria-hidden="true"><ellipse cx="160" cy="206" rx="120" ry="9" fill="#000" opacity=".3"/>
      <path d="M70 100h180l-14 100H84z" fill="url(#cx-wood)"/><path d="M70 100h180l-3 18H73z" fill="#fff" opacity=".18"/><path d="M62 96c0-14 10-20 22-20h152c12 0 22 6 22 20z" fill="#C98F55"/>
      <g class="pc"><circle cx="108" cy="78" r="22" fill="#EF4444"/><path d="M108 56l-8 9 8-3 8 3z" fill="#22C55E"/><ellipse cx="100" cy="72" rx="6" ry="3.4" fill="#fff" opacity=".5" transform="rotate(-30 100 72)"/></g>
      <g class="pc p2"><path d="M150 60c22-6 32 10 30 30l-3 6h-34l-4-6c-4-14 0-26 11-30z" fill="#F59E0B"/><path d="M158 56v-10" stroke="#16A34A" stroke-width="5" stroke-linecap="round"/></g>
      <g class="pc p3"><path d="M208 100l14-52c1-3 5-3 6 0l8 52z" fill="#F97316"/><path d="M222 46c-6-10-2-18 4-22M228 48c6-10 10-16 18-16" stroke="#22C55E" stroke-width="5" stroke-linecap="round" fill="none"/></g>
      <g class="twinkle"><path d="M262 60l4 9 9 4-9 4-4 9-4-9-9-4 9-4z" fill="#FDE68A"/></g><g class="twinkle w2"><path d="M60 52l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#fff"/></g></svg>`,

    prep: `<svg viewBox="0 0 320 220" aria-hidden="true"><ellipse cx="160" cy="207" rx="132" ry="9" fill="#000" opacity=".3"/>
      <rect x="46" y="128" width="228" height="70" rx="12" fill="url(#cx-wood)"/><rect x="46" y="128" width="228" height="10" rx="5" fill="#fff" opacity=".2"/>
      <path d="M70 152h70M158 168h96M84 184h56" stroke="#8A5A2B" stroke-width="2.4" opacity=".35" stroke-linecap="round"/>
      <circle cx="84" cy="112" r="19" fill="#EF4444"/><path d="M84 94l-7 8 7-3 7 3z" fill="#22C55E"/><ellipse cx="77" cy="106" rx="5" ry="3" fill="#fff" opacity=".5" transform="rotate(-30 77 106)"/>
      <g class="pc"><rect x="118" y="106" width="16" height="22" rx="4" fill="#F97316"/></g><g class="pc p2"><rect x="138" y="108" width="14" height="20" rx="4" fill="#FB923C"/></g><g class="pc p3"><rect x="156" y="110" width="12" height="18" rx="4" fill="#F97316"/></g>
      <path d="M176 128v-14c0-8 6-14 14-14s14 6 14 14v14z" fill="#F97316" opacity="0"/>
      <g class="knife"><path d="M168 98l78-30 4 12-74 36z" fill="url(#cx-steel)"/><path d="M168 98l78-30" stroke="#fff" stroke-width="2" opacity=".55"/><rect x="244" y="58" width="48" height="16" rx="8" fill="#7C4A22" transform="rotate(-21 244 66)"/></g></svg>`,

    boil: `<svg viewBox="0 0 320 220" aria-hidden="true"><ellipse cx="160" cy="206" rx="118" ry="9" fill="#000" opacity=".3"/>
      <path d="M118 188l-4-10h92l-4 10z" fill="#334155"/><g><path class="flame" d="M136 188c-8-8-4-16 0-22 4 8 10 10 8 22z" fill="url(#cx-flame)"/><path class="flame f2" d="M160 188c-9-10-5-20 0-28 5 10 11 12 9 28z" fill="url(#cx-flame)"/><path class="flame f3" d="M184 188c-8-8-4-16 0-22 4 8 10 10 8 22z" fill="url(#cx-flame)"/></g>
      <rect x="82" y="88" width="156" height="90" rx="16" fill="url(#cx-pot)"/><rect x="82" y="88" width="156" height="12" rx="6" fill="#fff" opacity=".28"/><rect x="54" y="104" width="30" height="10" rx="5" fill="#475569"/><rect x="236" y="104" width="30" height="10" rx="5" fill="#475569"/>
      <ellipse cx="160" cy="92" rx="76" ry="15" fill="#475569"/><ellipse cx="160" cy="94" rx="68" ry="11" fill="url(#cx-water)"/>
      <circle class="bub" cx="124" cy="94" r="6" fill="#E0F2FE"/><circle class="bub b2" cx="150" cy="92" r="5" fill="#E0F2FE"/><circle class="bub b3" cx="176" cy="95" r="7" fill="#E0F2FE"/><circle class="bub b4" cx="198" cy="93" r="4.5" fill="#E0F2FE"/>
      <path class="steam" d="M130 76c-10-12 10-20 0-34" stroke="#E2E8F0" stroke-width="6" stroke-linecap="round" fill="none"/><path class="steam s2" d="M160 74c-10-12 10-20 0-34" stroke="#E2E8F0" stroke-width="6" stroke-linecap="round" fill="none"/><path class="steam s3" d="M190 76c-10-12 10-20 0-34" stroke="#E2E8F0" stroke-width="6" stroke-linecap="round" fill="none"/></svg>`,

    sear: `<svg viewBox="0 0 320 220" aria-hidden="true"><ellipse cx="160" cy="207" rx="122" ry="9" fill="#000" opacity=".3"/>
      <g><path class="flame" d="M96 196c-10-10-5-22 0-30 6 10 13 12 10 30z" fill="url(#cx-flame)"/><path class="flame f2" d="M130 196c-11-12-6-26 0-36 7 12 15 14 12 36z" fill="url(#cx-flame)"/><path class="flame f3" d="M164 196c-10-10-5-22 0-30 6 10 13 12 10 30z" fill="url(#cx-flame)"/><path class="flame f2" d="M198 196c-11-12-6-26 0-36 7 12 15 14 12 36z" fill="url(#cx-flame)"/></g>
      <rect x="236" y="116" width="72" height="14" rx="7" fill="#3B2F2A"/><path d="M60 112h176l-14 52c-2 8-8 12-16 12H90c-8 0-14-4-16-12z" fill="url(#cx-pot)"/><path d="M60 112h176l-4 14H64z" fill="#fff" opacity=".22"/>
      <ellipse cx="148" cy="116" rx="86" ry="12" fill="#1F2937"/>
      <g fill="url(#cx-food)"><rect x="92" y="98" width="62" height="22" rx="11" transform="rotate(-12 92 98)"/><rect x="144" y="100" width="62" height="22" rx="11" transform="rotate(8 144 100)"/><rect x="112" y="108" width="58" height="20" rx="10" transform="rotate(-3 112 108)"/></g>
      <path d="M100 108c12-6 26-8 40-4M156 106c12-2 26 0 38 6" stroke="#FFD9A8" stroke-width="3" stroke-linecap="round" fill="none" opacity=".7"/>
      <circle class="spark" cx="110" cy="96" r="3" fill="#FDE047" style="--dx:-12px"/><circle class="spark k2" cx="150" cy="92" r="3.4" fill="#FDBA74" style="--dx:8px"/><circle class="spark k3" cx="188" cy="96" r="3" fill="#FDE047" style="--dx:14px"/><circle class="spark k4" cx="130" cy="94" r="2.6" fill="#fff" style="--dx:-4px"/>
      <path class="steam" d="M120 84c-8-10 8-16 0-28" stroke="#CBD5E1" stroke-width="5" stroke-linecap="round" fill="none"/><path class="steam s2" d="M160 82c-8-10 8-16 0-28" stroke="#CBD5E1" stroke-width="5" stroke-linecap="round" fill="none"/><path class="steam s3" d="M196 84c-8-10 8-16 0-28" stroke="#CBD5E1" stroke-width="5" stroke-linecap="round" fill="none"/></svg>`,

    bake: `<svg viewBox="0 0 320 220" aria-hidden="true"><ellipse cx="160" cy="208" rx="124" ry="9" fill="#000" opacity=".3"/>
      <rect x="62" y="40" width="196" height="160" rx="16" fill="url(#cx-oven)"/><rect x="62" y="40" width="196" height="30" rx="14" fill="#2A3342"/>
      <circle cx="96" cy="55" r="8" fill="#94A3B8"/><circle cx="124" cy="55" r="8" fill="#94A3B8"/><circle cx="96" cy="55" r="2" fill="#1E293B"/><rect x="170" y="46" width="74" height="18" rx="5" fill="#0F172A"/><text x="207" y="60" text-anchor="middle" font-family="Rubik, sans-serif" font-size="14" font-weight="700" fill="#F97316">200°</text>
      <rect x="84" y="86" width="152" height="92" rx="10" fill="#0B0F17"/><rect class="glow" x="90" y="92" width="140" height="80" rx="7" fill="url(#cx-hot)"/>
      <path d="M98 150h124" stroke="#1E293B" stroke-width="4"/><path d="M98 126h124" stroke="#1E293B" stroke-width="3" opacity=".6"/>
      <g><ellipse cx="130" cy="144" rx="24" ry="8" fill="#7A3E1B"/><ellipse cx="130" cy="138" rx="22" ry="9" fill="url(#cx-food)"/><ellipse cx="178" cy="144" rx="24" ry="8" fill="#7A3E1B"/><ellipse cx="178" cy="138" rx="22" ry="9" fill="url(#cx-food)"/><ellipse cx="208" cy="146" rx="14" ry="6" fill="#4D7C0F"/></g>
      <rect x="84" y="86" width="152" height="92" rx="10" fill="none" stroke="#475569" stroke-width="4"/><path d="M96 92l50 0-30 80h-20z" fill="#fff" opacity=".07"/>
      <path class="wave" d="M110 80c-8-8 8-12 0-20" stroke="#FDBA74" stroke-width="5" stroke-linecap="round" fill="none"/><path class="wave w2" d="M160 78c-8-8 8-12 0-20" stroke="#FDBA74" stroke-width="5" stroke-linecap="round" fill="none"/><path class="wave w3" d="M210 80c-8-8 8-12 0-20" stroke="#FDBA74" stroke-width="5" stroke-linecap="round" fill="none"/></svg>`,

    mix: `<svg viewBox="0 0 320 220" aria-hidden="true"><ellipse cx="160" cy="206" rx="112" ry="9" fill="#000" opacity=".3"/>
      <path d="M68 118h184c0 44-30 82-92 82s-92-38-92-82z" fill="url(#cx-plate)"/><path d="M68 118h184l-2 12H70z" fill="#fff" opacity=".4"/><ellipse cx="160" cy="118" rx="92" ry="14" fill="#94A3B8"/><ellipse cx="160" cy="122" rx="82" ry="10" fill="#C2410C"/>
      <path d="M96 122c20-8 36 8 56 0s36-8 56 0" stroke="#FDBA74" stroke-width="4" stroke-linecap="round" fill="none" opacity=".8"/><circle cx="120" cy="122" r="5" fill="#22C55E"/><circle cx="196" cy="124" r="5" fill="#FDE047"/><circle cx="160" cy="126" r="5" fill="#EF4444"/>
      <g class="spoon"><path d="M160 128l66-74" stroke="#CBD5E1" stroke-width="8" stroke-linecap="round"/><ellipse cx="156" cy="132" rx="14" ry="9" fill="#E2E8F0" transform="rotate(-48 156 132)"/></g>
      <circle class="spark" cx="110" cy="100" r="3" fill="#FDBA74" style="--dx:-10px"/><circle class="spark k3" cx="208" cy="100" r="3" fill="#FDE047" style="--dx:10px"/></svg>`,

    pack: `<svg viewBox="0 0 320 220" aria-hidden="true"><ellipse cx="160" cy="206" rx="134" ry="9" fill="#000" opacity=".3"/>
      <g><rect x="38" y="106" width="68" height="84" rx="12" fill="url(#cx-glass)" stroke="#BAE6FD" stroke-width="3"/><rect x="48" y="130" width="48" height="48" rx="8" fill="#FDBA74"/><circle cx="62" cy="144" r="9" fill="#EF4444"/><circle cx="80" cy="150" r="8" fill="#22C55E"/><rect class="lid" x="34" y="94" width="76" height="16" rx="7" fill="#0F766E"/></g>
      <g><rect x="126" y="106" width="68" height="84" rx="12" fill="url(#cx-glass)" stroke="#BAE6FD" stroke-width="3"/><rect x="136" y="130" width="48" height="48" rx="8" fill="#FDBA74"/><circle cx="150" cy="144" r="9" fill="#EF4444"/><circle cx="168" cy="150" r="8" fill="#22C55E"/><rect class="lid l2" x="122" y="94" width="76" height="16" rx="7" fill="#0F766E"/></g>
      <g><rect x="214" y="106" width="68" height="84" rx="12" fill="url(#cx-glass)" stroke="#BAE6FD" stroke-width="3"/><rect x="224" y="130" width="48" height="48" rx="8" fill="#FDBA74"/><circle cx="238" cy="144" r="9" fill="#EF4444"/><circle cx="256" cy="150" r="8" fill="#22C55E"/><rect class="lid l3" x="210" y="94" width="76" height="16" rx="7" fill="#0F766E"/></g>
      <g class="tick"><circle cx="72" cy="72" r="15" fill="#22C55E"/><path d="M65 72l5 6 10-12" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g>
      <g class="tick t2"><circle cx="160" cy="72" r="15" fill="#22C55E"/><path d="M153 72l5 6 10-12" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g>
      <g class="tick t3"><circle cx="248" cy="72" r="15" fill="#22C55E"/><path d="M241 72l5 6 10-12" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g></svg>`,

    serve: `<svg viewBox="0 0 320 220" aria-hidden="true"><ellipse cx="160" cy="204" rx="128" ry="10" fill="#000" opacity=".3"/>
      <ellipse cx="160" cy="168" rx="122" ry="30" fill="url(#cx-plate)"/><ellipse cx="160" cy="164" rx="92" ry="20" fill="#E2E8F0"/>
      <path d="M92 160c0-34 30-52 68-52s68 18 68 52c0 12-30 20-68 20s-68-8-68-20z" fill="url(#cx-food)"/><path d="M110 140c10-14 28-20 48-18" stroke="#FFD9A8" stroke-width="4" stroke-linecap="round" fill="none" opacity=".7"/>
      <circle cx="136" cy="128" r="9" fill="#22C55E"/><circle cx="188" cy="134" r="8" fill="#EF4444"/><circle cx="164" cy="120" r="7" fill="#FDE047"/>
      <path class="steam" d="M130 100c-8-10 8-16 0-28" stroke="#E2E8F0" stroke-width="5" stroke-linecap="round" fill="none"/><path class="steam s2" d="M162 96c-8-10 8-16 0-28" stroke="#E2E8F0" stroke-width="5" stroke-linecap="round" fill="none"/><path class="steam s3" d="M192 100c-8-10 8-16 0-28" stroke="#E2E8F0" stroke-width="5" stroke-linecap="round" fill="none"/>
      <g class="twinkle"><path d="M258 70l4 9 9 4-9 4-4 9-4-9-9-4 9-4z" fill="#FDE68A"/></g><g class="twinkle w2"><path d="M64 84l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#fff"/></g><g class="twinkle w3"><path d="M222 40l3 6 6 3-6 3-3 6-3-6-6-3 6-3z" fill="#FDE68A"/></g></svg>`
  };
  function mount() {
    if (document.getElementById("ss-scenes-css")) return;
    const s = document.createElement("style"); s.id = "ss-scenes-css"; s.textContent = CSS; document.head.appendChild(s);
    document.body.insertAdjacentHTML("afterbegin", DEFS);
  }
  if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);
  window.ShelfSenseScenes = { SCENES, mount };
})();
