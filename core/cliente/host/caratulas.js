// Carátulas del menú: un dibujo por juego, hecho aquí (sin imágenes de fuera ni emojis).
// 320 × 215; la franja de abajo la tapa el nombre, así que lo importante va arriba y en el centro.
const DIBUJOS = {
  'buzzi': `<defs><linearGradient id="car-buzzi" x2="0" y2="1"><stop stop-color="#2a1364"/><stop offset="1" stop-color="#7b1f6e"/></linearGradient></defs>
<path fill="url(#car-buzzi)" d="M0 0h320v215H0z"/><path fill="#fff" opacity=".13" d="M70 0h30l70 215H-20zM220 0h30l90 215H150z"/>
<path fill="#c2264a" d="M0 0h46q-4 90-46 150zM320 0h-46q4 90 46 150z"/><path fill="#8f1736" d="M16 0h12Q24 70 0 110V60Q14 30 16 0zM304 0h-12q4 70 28 110V60q-14-30-16-60z"/>
<ellipse cx="160" cy="168" rx="92" ry="24" fill="#1b0d3f"/><path fill="#8f9bc8" d="M78 138h164v22q0 24-82 24t-82-24z"/><ellipse cx="160" cy="138" rx="82" ry="22" fill="#c9d1f2"/>
<path fill="#c22820" d="M104 128q0-66 56-66t56 66q0 18-56 18t-56-18z"/><path fill="#ff5a4e" d="M104 122q0-60 56-60t56 60q0 17-56 17t-56-17z"/><path fill="#fff" opacity=".65" d="M124 98q6-22 28-26 8 0 4 6-18 6-22 24-10 4-10-4z"/>
<g fill="#ffd447"><path d="M56 60l5 12 13 1-10 9 3 13-11-7-11 7 3-13-10-9 13-1zM264 52l5 12 13 1-10 9 3 13-11-7-11 7 3-13-10-9 13-1z"/><path d="M160 14l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z"/></g>`,
  'bingo': `<defs><radialGradient id="car-bingo"><stop stop-color="#a8405f"/><stop offset="1" stop-color="#3b1440"/></radialGradient></defs>
<path fill="url(#car-bingo)" d="M0 0h320v215H0z"/>
<g fill="none" stroke="#ffd98a" stroke-width="5"><circle cx="126" cy="90" r="72"/><ellipse cx="126" cy="90" rx="30" ry="72"/><path d="M54 90h144M66 52h120M66 128h120"/></g><path stroke="#ffd98a" stroke-width="7" stroke-linecap="round" fill="none" d="M126 162l-40 40h80zM198 90h26v-22"/><circle cx="224" cy="62" r="8" fill="#ff6b63"/>
<g stroke="#3b1440" stroke-width="3" font-family="Fredoka,sans-serif" font-weight="700" text-anchor="middle"><circle cx="102" cy="122" r="19" fill="#ffd447"/><circle cx="142" cy="126" r="19" fill="#5fe3f0"/><circle cx="122" cy="92" r="19" fill="#ff8f6b"/><circle cx="156" cy="92" r="17" fill="#9be88f"/><circle cx="92" cy="86" r="16" fill="#fff"/></g>
<g font-family="Fredoka,sans-serif" font-weight="700" text-anchor="middle" fill="#3b1440" font-size="17"><text x="102" y="128">22</text><text x="142" y="132">7</text><text x="122" y="98">15</text><text x="156" y="98">3</text><text x="92" y="92">9</text></g>
<g transform="rotate(9 256 128)"><rect x="206" y="84" width="100" height="84" rx="8" fill="#fff4dc"/><g fill="#e8cfa0"><path d="M213 91h26v20h-26zM243 91h26v20h-26zM273 91h26v20h-26zM213 116h26v20h-26zM273 116h26v20h-26zM243 141h26v20h-26z"/></g><g fill="#ff6b63"><path d="M243 116h26v20h-26zM213 141h26v20h-26zM273 141h26v20h-26z"/></g></g>`,
  'quien-es-quien': `<path fill="#114a52" d="M0 0h320v215H0z"/><path fill="#0c343c" d="M0 150h320v65H0z"/><g opacity=".25" fill="#7fe0cf"><circle cx="40" cy="26" r="4"/><circle cx="280" cy="20" r="4"/><circle cx="160" cy="14" r="4"/></g><g transform="translate(22 42)"><rect width="74" height="96" rx="9" fill="#8fd3f4" stroke="#0c2f38" stroke-width="4"/><path fill="#f1b98a" d="M18 44q0-24 19-24t19 24v10q0 22-19 22T18 54z"/><path fill="#5a2d1a" d="M14 44q-2-32 23-32t23 32q-6-14-14-16-10 6-22 4-6 4-10 12z"/><g fill="#1b1836"><circle cx="30" cy="48" r="3"/><circle cx="45" cy="48" r="3"/></g><path d="M30 61q7 7 15 0" fill="none" stroke="#1b1836" stroke-width="3" stroke-linecap="round"/><path d="M22 48h13m5 0h13M35 48h5" stroke="#1b1836" stroke-width="2.5" fill="none"/><circle cx="29" cy="48" r="8" fill="none" stroke="#1b1836" stroke-width="2.5"/><circle cx="46" cy="48" r="8" fill="none" stroke="#1b1836" stroke-width="2.5"/></g><g transform="translate(110 34)"><rect width="74" height="96" rx="9" fill="#ffd98a" stroke="#0c2f38" stroke-width="4"/><path fill="#8a5533" d="M18 44q0-24 19-24t19 24v10q0 22-19 22T18 54z"/><path fill="#201626" d="M14 44q-2-32 23-32t23 32q-6-14-14-16-10 6-22 4-6 4-10 12z"/><g fill="#1b1836"><circle cx="30" cy="48" r="3"/><circle cx="45" cy="48" r="3"/></g><path d="M30 61q7 7 15 0" fill="none" stroke="#1b1836" stroke-width="3" stroke-linecap="round"/><path fill="#e5506a" d="M8 26h58l-10-16H18z"/></g><g transform="translate(198 42)"><rect width="74" height="96" rx="9" fill="#f5a3bd" stroke="#0c2f38" stroke-width="4"/><path fill="#ffd9b8" d="M18 44q0-24 19-24t19 24v10q0 22-19 22T18 54z"/><path fill="#d9822b" d="M14 44q-2-32 23-32t23 32q-6-14-14-16-10 6-22 4-6 4-10 12z"/><g fill="#1b1836"><circle cx="30" cy="48" r="3"/><circle cx="45" cy="48" r="3"/></g><path d="M30 61q7 7 15 0" fill="none" stroke="#1b1836" stroke-width="3" stroke-linecap="round"/><path fill="#d9822b" d="M22 58q15 26 30 0l-3 14q-12 12-24 0z"/><path d="M31 61q6 5 12 0" fill="none" stroke="#fff" stroke-width="3"/></g><g transform="rotate(-38 236 128)"><rect x="228" y="150" width="17" height="58" rx="8" fill="#ffb54a" stroke="#0c2f38" stroke-width="4"/><circle cx="236" cy="114" r="37" fill="#dff8ff" fill-opacity=".4" stroke="#0c2f38" stroke-width="14"/><circle cx="236" cy="114" r="37" fill="none" stroke="#ffd447" stroke-width="7"/><path d="M214 106q6-16 22-17" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/></g>`,
  'penaltis': `<defs>
<linearGradient id="car-penaltis" x2="0" y2="1"><stop stop-color="#293a81"/><stop offset="1" stop-color="#fd987c"/></linearGradient>
<pattern id="car-hinchada" width="32" height="22" patternUnits="userSpaceOnUse"><path fill="#9d1833" d="M0 0h32v22H0z"/><path stroke="#f55054" stroke-width="8" stroke-dasharray="7 4" d="M1 7h32M6 18h32"/><path stroke="#ffe8be" stroke-width="7" d="M18 18h6"/></pattern>
</defs>
<path fill="url(#car-penaltis)" d="M0 0h320v150H0z"/>
<path fill="#cad6de" d="M0 13Q160 74 320 13v63H0z"/>
<path fill="none" stroke="#586884" stroke-width="4" d="M0 67L14 23l24 44 14-32 19 32 18-26 20 26 19-22 32 22 32-22 19 22 20-26 18 26 19-32 14 32 24-44 14 44"/>
<path fill="url(#car-hinchada)" d="M0 46Q160 85 320 46v98H0z"/>
<path fill="none" stroke="#fff9db" stroke-width="7" d="M0 16Q160 77 320 16"/><path fill="none" stroke="#ffe6ad" stroke-width="5" stroke-dasharray="9 5" d="M0 43Q160 82 320 43"/>
<path fill="#258a56" d="M0 138h320v77H0z"/><path fill="#156c4d" d="M0 161h320v21H0zM0 203h320v12H0z"/>
<path fill="#132443" fill-opacity=".72" stroke="#fffdee" stroke-width="7" d="M103 151V66h195v85"/><path fill="none" stroke="#c7eaf8" opacity=".58" stroke-width="2" d="M106 86h190M106 107h190M106 128h190M124 69v80M146 69v80M168 69v80M190 69v80M212 69v80M234 69v80M256 69v80M278 69v80"/>
<path stroke="#edffdd" fill="none" stroke-width="3" d="M0 150h320M106 151l-19 20h233"/>
<g transform="translate(191 112) rotate(47)" stroke-linecap="round" stroke="#14203a" stroke-width="4">
<path fill="none" stroke-width="12" d="M-6 10l-8 22M6 10l8 24"/><path fill="none" stroke="#33d6aa" stroke-width="12" d="M-10-6l-19-14M10-6l13-21"/>
<path fill="#fed85d" stroke-width="3" d="M-35-16q-14-14-2-15l11 5q7 8-2 12zM18-28q6-19 15-10l-2 11q-5 8-13-1z"/>
<rect fill="#2ad7ac" x="-14" y="-13" width="28" height="33" rx="9"/>
<circle cy="-23" r="13" fill="#e69a72"/><path fill="#322339" d="M-12-26q-1-18 17-11 13-1 7 12l-13-2z"/>
<path d="M-5-21h.1M5-21h.1"/></g>
<ellipse cx="70" cy="181" rx="45" ry="7" fill="#173955" opacity=".55"/>
<g transform="translate(66 113) rotate(-12)" stroke-linecap="round" stroke-linejoin="round">
<path stroke="#16223b" stroke-width="20" d="M-10 18l-15 40M10 19l21 8 19-19"/><path stroke="#fff6da" stroke-width="13" d="M-18 39l-7 19M33 25l13-13"/>
<path stroke="#15213c" stroke-width="13" d="M-27 61l12 2M47 6l12 5"/>
<path fill="none" stroke="#f4b77a" stroke-width="13" d="M-19-16l-24 13M19-17l18 11 13-16"/>
<path fill="#f34153" stroke="#202040" stroke-width="4" d="M-16-29l-20 13 9 15 7-4 1 32h40l-1-32 9 4 7-15-21-13Z"/>
<path stroke="#fff9e7" stroke-width="7" d="M-13-21v43M13-21v43"/>
<path stroke="#fff9da" fill="none" stroke-width="4.5" d="M5-3H-5v-10H5v22H-5"/>
<circle cy="-42" r="23" fill="#ffbe84" stroke="#24233c" stroke-width="3"/>
<path fill="#432439" d="M-21-36q-12-21 4-24 6-14 20-6 26-5 20 26l-8 11q-18 8-33 0z"/></g>
<path fill="none" stroke="#fff8d9" stroke-width="5" stroke-linecap="round" stroke-dasharray="10 10" d="M125 165Q189 170 243 124"/>
<g transform="translate(263 112) rotate(-14)"><circle r="26" fill="#fffdf3" stroke="#191d38" stroke-width="4"/><path fill="#171c39" d="M0-12L12-4 7 9H-7L-12-4ZM-10-23H10L1-17ZM23-10L17-4 19 6 25 7ZM-23-10L-17-4-19 6-25 7ZM-18 18L-8 15-5 24ZM18 18L8 15 5 24Z"/></g>`,
  'parchis': `<path fill="#5b2e63" d="M0 0h320v215H0z"/><path fill="#7a4180" opacity=".5" d="M0 0l320 215H200L0 80zM120 0h100l100 68v66z"/>
<g transform="rotate(-12 140 108)"><rect x="42" y="12" width="190" height="190" rx="22" fill="#f7e7c7" stroke="#c4a372" stroke-width="6"/><g stroke-width="5"><circle cx="86" cy="56" r="27" fill="#ffe9a6" stroke="#e7bd30"/><circle cx="188" cy="56" r="27" fill="#b9dcf7" stroke="#328ce0"/><circle cx="188" cy="158" r="27" fill="#f7bdbc" stroke="#e75250"/><circle cx="86" cy="158" r="27" fill="#bfe6cb" stroke="#43a869"/></g>
<g fill="#fffaf0" stroke="#b9a784" stroke-width="2"><circle cx="137" cy="28" r="9"/><circle cx="137" cy="50" r="9"/><circle cx="137" cy="72" r="9"/><circle cx="58" cy="107" r="9"/><circle cx="80" cy="107" r="9"/><circle cx="102" cy="107" r="9"/><circle cx="216" cy="107" r="9"/><circle cx="194" cy="107" r="9"/><circle cx="172" cy="107" r="9"/><circle cx="137" cy="186" r="9"/><circle cx="137" cy="164" r="9"/><circle cx="137" cy="142" r="9"/></g><circle cx="137" cy="107" r="19" fill="#ffd447" stroke="#aa8154" stroke-width="4"/>
<g stroke="#fff" stroke-width="3"><circle cx="78" cy="52" r="10" fill="#e7bd30"/><circle cx="97" cy="62" r="10" fill="#e7bd30"/><circle cx="188" cy="56" r="10" fill="#328ce0"/><circle cx="180" cy="162" r="10" fill="#e75250"/><circle cx="198" cy="152" r="10" fill="#e75250"/><circle cx="102" cy="107" r="10" fill="#43a869"/></g></g>
<g transform="rotate(14 258 134)"><rect x="216" y="92" width="84" height="84" rx="18" fill="#fff" stroke="#2b1638" stroke-width="5"/><g fill="#e5453d"><circle cx="237" cy="113" r="9"/><circle cx="279" cy="113" r="9"/><circle cx="258" cy="134" r="9"/><circle cx="237" cy="155" r="9"/><circle cx="279" cy="155" r="9"/></g></g>`,
  'obstaculos': `<defs><linearGradient id="car-obst" x2="0" y2="1"><stop stop-color="#50bee4"/><stop offset="1" stop-color="#edfff9"/></linearGradient></defs>
<path fill="url(#car-obst)" d="M0 0h320v124H0z"/><path fill="#f3ffff" d="M-5 58q7-15 19-9 13-24 34-3 15-1 20 12zM165 47q10-14 22-10 15-18 33 0 11-2 16 10z"/>
<path fill="#498093" d="M0 110V91l38-29 17 17 31-31 45 43 27-16 31 16 48-37 34 29 36-25 13 9v43z"/>
<path fill="#265b72" d="M0 87l46 14 61-28 85 36 42-29 48 16 38-21v68H0z"/>
<path fill="#715387" d="M80 96h160l220 119H-140z"/><path fill="#9573a9" d="M56 110h208l31 17H25zM0 151h320v32H0z"/>
<path stroke="#ffbf52" fill="none" stroke-width="10" d="M-8 135l91-42h154l94 42"/><path stroke="#fff2bb" stroke-width="4" d="M0 125l82-37M320 125l-82-37"/>
<path stroke="#f4def4" stroke-dasharray="14 12" stroke-width="4" d="M133 100L53 215M188 100l80 115"/>
<path fill="#f54158" d="M43 68V34l35 9-35 13M212 89V55l32 9-32 13"/><path stroke="#fff8dc" stroke-width="4" d="M43 88V34M212 93V55"/>
<g transform="translate(257 82) rotate(25)" stroke="#192745" stroke-width="5"><path d="M0-76V0" stroke-width="12"/><rect x="-41" y="-16" width="82" height="41" rx="11" fill="#ff863b"/><path stroke="#ffe8ac" stroke-width="8" d="M-22-13v36M22-13v36"/><circle cy="3" r="7" fill="#182744"/></g>
<path d="M295 125q18-12 21-32M301 135q11-7 18-17" stroke="#fff9cc" fill="none" stroke-width="4" stroke-linecap="round"/>
<ellipse cx="135" cy="179" rx="90" ry="12" fill="#352454" opacity=".55"/>
<g transform="translate(140 162) rotate(6)"><rect x="-95" y="-18" width="190" height="36" rx="17" fill="#ff7237" stroke="#242740" stroke-width="5"/><path stroke="#fff2c7" stroke-width="10" d="M-66 15l15-30M-31 15l15-30M4 15l15-30M39 15l15-30"/><ellipse cx="78" rx="16" ry="18" fill="#f3ac3a" stroke="#242740" stroke-width="4"/><circle cx="78" r="7" fill="#242740"/></g>
<g transform="translate(125 94) rotate(-12)" stroke-linejoin="round" stroke-linecap="round">
<path fill="none" stroke="#1b2144" stroke-width="23" d="M-12 16l-19 11-14-5M9 15l28-7 8 18"/>
<path fill="none" stroke="#f44761" stroke-width="14" d="M-12 16l-19 11-14-5M9 15l28-7 8 18"/>
<path stroke="#152140" stroke-width="14" d="M-45 19l-5 11M44 26l11 2"/>
<path fill="none" stroke="#222443" stroke-width="21" d="M-15-8l-33-23M15-8l32-21"/><path fill="none" stroke="#ff5165" stroke-width="13" d="M-15-8l-33-23M15-8l32-21"/>
<g fill="#fff2c4" stroke="#212346" stroke-width="4"><circle cx="-49" cy="-32" r="10"/><circle cx="48" cy="-30" r="10"/></g>
<rect x="-20" y="-16" width="40" height="45" rx="15" fill="#f64560" stroke="#222443" stroke-width="5"/>
<rect x="-13" y="-4" width="26" height="24" rx="7" fill="#202c50"/><path stroke="#fff5c9" stroke-width="5" d="M-6 8H6"/>
<rect x="-33" y="-56" width="66" height="49" rx="23" fill="#ff455e" stroke="#1b2144" stroke-width="5"/>
<path d="M-19-42q5-7 15-6" fill="none" stroke="#ffb193" stroke-width="5"/><rect x="-24" y="-30" width="48" height="12" rx="6" fill="#1b2840"/><path stroke="#fff8d7" stroke-width="4" d="M-16-24h32"/>
<path d="M0-70l11 10L0-50l-11-10z" fill="#fff6c7" stroke="#1b2144" stroke-width="4"/></g>
<path d="M44 138q-8-16 5-33M31 133q-4-11 1-19" stroke="#fff4c4" stroke-width="5" stroke-linecap="round" fill="none"/>`,
  'carriles': `<defs><linearGradient id="car-carril" x2="0" y2="1"><stop stop-color="#278bce"/><stop offset="1" stop-color="#a8f0fc"/></linearGradient></defs>
<path fill="url(#car-carril)" d="M0 0h320v112H0z"/><circle fill="#fff4b6" cx="187" cy="48" r="20"/>
<path fill="#fff" d="M80 53q6-14 20-10 10-24 34-3 15-3 22 13zM246 39q6-11 20-10 8-10 21 0 15-3 24 10z"/>
<path fill="#438791" d="M0 72l55 9 44-18 37 15 27-9 49 14 29-20 41 13 38-15v53H0z"/>
<path fill="#1e96ad" d="M0 90h320v125H0z"/><path stroke="#87ead9" stroke-width="4" d="M215 106h11m38 12h38m-13 13h31"/>
<path fill="#435671" d="M210 108l14-17 24-7 20 9 8 15z"/>
<g transform="translate(246 58)"><path fill="#fffae4" d="M-10-12h20l6 52h-32z"/><path fill="#e4404c" d="M-11 1h22l2 13h-26zM-15 28h30l1 12h-32z"/><path fill="#1a3055" d="M-15-23h30v17h4v6h-38v-6h4z"/><path fill="#ffe17e" d="M-10-18h20v12h-20z"/><path fill="#d63145" d="M-18-22L0-35l18 13z"/></g>
<path fill="#ffe1a3" d="M0 33h45v40h27v34H0z"/><path fill="#f59059" d="M35 55h37v45H35zM74 66h27v34H74z"/>
<path fill="#b8413b" d="M0 36l25-19 27 19zM32 57l22-18 22 18zM70 68l16-12 17 12z"/>
<path fill="#233656" d="M7 43h10v15H7zM27 43h10v15H27zM46 63h10v12H46zM61 63h8v12h-8zM80 77h11v11H80z"/>
<path fill="#233650" d="M112 92h75l175 112v11H-83z"/>
<path fill="#435978" d="M130 92h46l86 123H39z"/>
<path d="M134 94L37 215M167 94l83 121" stroke="#fff1d4" stroke-width="4" stroke-dasharray="14 12"/>
<path d="M186 92l158 102M111 92L-33 213" stroke="#fff2cd" stroke-width="10"/><path d="M186 92l158 102M111 92L-33 213" stroke="#ef504a" stroke-width="10" stroke-dasharray="16 14"/>
<path fill="none" stroke="#1b3450" stroke-width="5" d="M201 91l128 66M288 135v21M228 102v12"/>
<g transform="translate(55 117)" stroke="#152641" stroke-width="4"><rect x="-30" y="-35" width="60" height="70" rx="8" fill="#227bd3"/><path fill="#f9bf4c" d="M-31-32q0-9 10-9h42q10 0 10 9z"/><rect x="-24" y="-24" width="48" height="22" rx="4" fill="#94def1"/><path d="M0-24v22M-23 27h46"/><circle cx="-16" cy="13" r="6" fill="#ffedac"/><circle cx="16" cy="13" r="6" fill="#ffedac"/></g>
<ellipse cx="145" cy="183" rx="49" ry="8" fill="#1d2645"/>
<g transform="translate(144 129) rotate(7)" stroke="#172443" stroke-linecap="round" stroke-linejoin="round">
<path stroke-width="18" d="M-10 17l-15 23M11 16l12 29"/><path stroke-width="11" stroke="#fff6da" d="M-31 38h15M17 49h17"/>
<path fill="#ff4559" stroke-width="5" d="M-26-17q26-13 52 0l-5 39q-19 7-42 0Z"/>
<path stroke="#ff5465" stroke-width="16" d="M-22-9l-19 20M21-8l21-18"/><circle fill="#fff6da" stroke-width="3" cx="-42" cy="12" r="9"/><circle fill="#fff6da" stroke-width="3" cx="44" cy="-27" r="9"/>
<rect fill="#182944" x="-17" y="-9" width="34" height="31" rx="6"/><path d="M-9 10L0 2l9 8" stroke="#fff0ca" stroke-width="6" fill="none"/>
<path fill="#ff4356" stroke-width="5" d="M-33-46l2-30 20 14q12-3 22 0l20-14 2 32q8 33-33 33t-33-35z"/>
<path fill="#fff7df" stroke="none" d="M-26-64l11 8-11 6zm52 0l-11 8 11 6z"/><rect x="-28" y="-40" width="56" height="14" rx="5" fill="#172443"/><path d="M-13-33h26" stroke-width="6" stroke="#fff4d7"/></g>
<g fill="#ffc030" stroke="#78380d"><circle cx="213" cy="118" r="13" stroke-width="3"/><circle cx="255" cy="156" r="28" stroke-width="4"/></g>
<circle fill="none" stroke="#fff3a1" stroke-width="5" cx="255" cy="156" r="22"/><path fill="#975211" d="M255 140l13 16-13 16-13-16zM213 110l6 8-6 8-6-8z"/><path d="M277 121l3 9 10 3-10 3-3 10-3-10-9-3 9-3z" fill="#fffade"/>`,
  'karts': `<path fill="#65c6ea" d="M0 0h320v215H0z"/>
<path fill="#fff8da" d="M-8 43q12-17 24-12 16-15 30 1 11-2 17 11zM128 50q11-16 23-10 11-24 33 0 19-4 26 10z"/>
<path fill="#3b8c83" d="M0 72l42-16 23 7 28-13 38 25 86-15 45 12 58-19v37H0z"/>
<path fill="#148ba5" d="M0 75h320v96H0z"/><path fill="#ffe2aa" d="M0 113q52-24 113-21t147-13l60 13v123H0Z"/>
<path fill="#254064" d="M0 135Q50 94 200 89Q306 85 226 70L320 68V215H0Z"/>
<path d="M0 129Q62 87 213 87M250 70Q305 82 345 120" stroke="#fff6cd" stroke-width="10" fill="none"/><path d="M0 129Q62 87 213 87M250 70Q305 82 345 120" stroke="#f3404b" stroke-width="10" stroke-dasharray="17 15" fill="none"/>
<path d="M-9 198Q90 96 234 95M224 220l109-67" stroke="#e5edf5" stroke-width="6" stroke-dasharray="28 18" fill="none"/>
<path stroke="#663821" stroke-width="8" fill="none" d="M20 111q1-38 15-56"/><path fill="#09866c" d="M33 51Q2 38-8 66L19 58Q2 71 8 85l26-25q2 15 20 20L40 55l31 5Q63 43 43 46l16-18Q42 22 33 51"/><path fill="#87c645" d="M32 54Q19 27 7 38l16 16zM36 51Q68 33 72 56Z"/>
<g transform="translate(244 29) rotate(-8)" stroke="#1a2141"><path d="M0 0v86" stroke-width="6"/><path fill="#fff4d3" stroke-width="3" d="M0 2h60v39H0z"/><path fill="#182440" stroke="none" d="M0 2h15v13H0zm30 0h15v13H30zM15 15h15v13H15zm30 0h15v13H45zM0 28h15v13H0zm30 0h15v13H30z"/></g>
<g transform="translate(236 119) rotate(9)" stroke="#182341" stroke-width="4">
<rect x="-52" y="-3" width="22" height="38" rx="7" fill="#182341"/><rect x="30" y="-3" width="22" height="38" rx="7" fill="#182341"/>
<rect x="-31" y="-44" width="62" height="56" rx="24" fill="#3784f7"/>
<ellipse cy="-44" rx="18" ry="8" fill="#91d9ff"/><path fill="#172446" d="M-27-23h54l-5 18h-44z"/><path stroke="#fff9db" d="M-25-30h50"/>
<path fill="#2483ff" d="M-36 19l11-22h50l11 22z"/><path d="M0 1v18" stroke="#d7f0ff" stroke-width="9"/>
<rect x="-41" y="17" width="82" height="13" rx="5" fill="#5ed2fa"/></g>
<g transform="translate(119 135) rotate(-8)" stroke="#161d39" stroke-width="5" stroke-linejoin="round">
<ellipse cx="0" cy="48" rx="92" ry="12" fill="#14172d" opacity=".47" stroke="none"/>
<path fill="#de303f" d="M-76-17H76v14H-76z"/>
<rect x="-88" y="-5" width="36" height="51" rx="11" fill="#111934"/><rect x="52" y="-5" width="36" height="51" rx="11" fill="#111934"/>
<path stroke="#52617b" stroke-width="6" d="M-77 6v26M74 6v26"/>
<rect x="-41" y="-65" width="82" height="77" rx="34" fill="#ff404f"/><path d="M-39-45h78" stroke="#fff7df" stroke-width="8"/>
<path fill="#181f3f" d="M-37-35q37-8 74 0l-4 24q-33 10-66 0z"/><path stroke="#7ee1fc" stroke-width="5" d="M-27-28l-2 9M-14-31l-4 14"/>
<g fill="#ff4e53"><circle cx="-23" cy="-69" r="14"/><circle cx="0" cy="-73" r="15"/><circle cx="23" cy="-69" r="14"/></g>
<path fill="#fe3542" d="M-62 23l14-26h25l9-10h28L24-3h24l14 26z"/>
<path fill="#fff7e1" stroke="none" d="M-8-9H8l7 34h-30z"/>
<rect x="-70" y="20" width="140" height="19" rx="7" fill="#f14c50"/>
<path stroke="#ffe0a6" stroke-width="6" d="M-54 29h32M22 29h32"/>
<g fill="#ffde6e" stroke-width="3"><circle cx="-42" cy="9" r="9"/><circle cx="42" cy="9" r="9"/></g></g>`,
  'barracas': `<defs><linearGradient id="car-feria" x2="0" y2="1"><stop stop-color="#16174e"/><stop offset="1" stop-color="#a23369"/></linearGradient></defs>
<path fill="url(#car-feria)" d="M0 0h320v215H0z"/>
<g fill="#fff3c2"><path d="M78 40l3 9 10 3-10 3-3 10-3-10-10-3 10-3zM265 28l3 8 8 3-8 3-3 8-3-8-8-3 8-3zM300 75l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>
<circle cx="15" cy="41" r="3"/><circle cx="38" cy="30" r="3"/><circle cx="219" cy="30" r="3"/></g>
<g transform="translate(53 100)" fill="none" stroke="#ffb871" stroke-width="4">
<circle r="44"/><path d="M-21 77L0 0l21 77M-44 0h88M0-44V0M-31-31l62 62M-31 31l62-62"/>
<g fill="#70e7e6" stroke="#262346" stroke-width="3"><circle r="9" fill="#ffdb49"/><rect x="-10" y="-52" width="20" height="16" rx="5"/><rect x="-41" y="-39" width="20" height="16" rx="5" fill="#ff5c73"/><rect x="-53" y="-7" width="20" height="16" rx="5" fill="#ffc94e"/><rect x="-41" y="24" width="20" height="16" rx="5"/></g></g>
<path fill="#f3515b" stroke="#2b1d42" stroke-width="4" d="M63 83l103-53 109 53v96H63z"/>
<path fill="#fff0cb" d="M74 81l92-51-53 51zM145 81l21-51 26 51zM225 81l-59-51 98 51z"/>
<path fill="#311e44" d="M67 87h204v88H67z"/>
<path stroke="#ffbf59" stroke-width="8" d="M65 83v92m207-92v92"/>
<path fill="#fff3c3" d="M53 79h228v11q-14 25-32 0-17 25-33 0-16 25-32 0-18 25-34 0-15 25-32 0-17 25-33 0-16 25-32 0z"/>
<path fill="#f44959" d="M53 79h32v11q-16 25-32 0zM118 79h32v11q-15 25-32 0zM184 79h32v11q-16 25-32 0zM249 79h32v11q-14 25-32 0z"/>
<path stroke="#ffda59" stroke-width="8" stroke-linecap="round" stroke-dasharray=".1 17" d="M62 75h218"/>
<g transform="translate(224 135)"><circle r="30" fill="#fff6d8"/><circle r="24" fill="#ff4c53"/><circle r="16" fill="#fff6d8"/><circle r="8" fill="#2b293f"/>
<path stroke="#191d40" stroke-width="7" d="M0 0l54-36"/><path stroke="#fff5c3" stroke-width="3" d="M0 0l54-36"/><path fill="#48dcdb" d="M33-22l4-16 24-14-4 14 16 3-22 14z"/></g>
<path fill="#422044" d="M0 161h320v54H0z"/><path stroke="#ffbe47" stroke-width="6" d="M0 168h320M0 190h320"/>
<g fill="#ffc858" stroke="#41203c" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
<path d="M75 143l-19 18-21-6M94 150l-18 15 13 13M131 149l32 11 13-15M124 145l9 23 23 4" fill="none" stroke="#df8446" stroke-width="12"/>
<path d="M68 145l-22-9-9 5M68 125q18-20 27-9 15-42 38-9l9 6 5-33q2-12 15-10l11 6 14 2q10 12-3 17l-15 1-4 31q0 26-30 30H90q-27-1-22-32z"/>
<path fill="#ed4a5b" d="M88 115l49-3-2 21q-25 16-45-1z"/><path fill="none" stroke="#fff6c7" stroke-width="5" d="M95 121l16 10 17-11"/>
<circle cx="164" cy="81" r="3.5" fill="#361a31" stroke="none"/><path d="M173 89l11-2" stroke-width="3"/></g>
<path stroke="#fff0b0" stroke-linecap="round" stroke-width="4" d="M19 143h22M7 153h15M209 180h79"/>`,
}

// Devuelve el dibujo de un juego, o null si aún no tiene (el menú pone entonces su icono).
export function caratulaDe(id) {
  if (!Object.hasOwn(DIBUJOS, id)) return null
  return `<svg viewBox="0 0 320 215" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${DIBUJOS[id]}</svg>`
}
