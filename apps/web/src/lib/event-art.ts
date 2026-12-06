/** Original compact illustrations for story cards in the source distribution. */
const drawings: Record<string, string> = {
  leak: '<rect width="320" height="150" fill="#acb6af"/><path d="M0 94h320v56H0z" fill="#777f78"/><path d="M0 120h320M55 94l-32 56m92-56-8 56m78-56 16 56m45-56 38 56" stroke="#c1c4b9"/><ellipse cx="174" cy="125" rx="64" ry="10" fill="#81b4bf"/><path d="M30 4v35h88v25h29m8 0h97V37" fill="none" stroke="#654d3c" stroke-width="14"/><path d="M30 4v35h88v25h29m8 0h97V37" fill="none" stroke="#bf9069" stroke-width="8"/><path d="M149 65q-3 22 5 52m-4-53q17 18 20 50m-21-48q6 14 5 28" fill="none" stroke="#e2f9fa" stroke-width="3"/><ellipse cx="156" cy="120" rx="13" ry="3" fill="none" stroke="#d2eff1"/>',
  coffee:
    '<g fill="#eee4cd" stroke="#5c493d" stroke-width="3"><ellipse cx="99" cy="112" rx="57" ry="10"/><ellipse cx="229" cy="105" rx="52" ry="9"/><path d="M122 62q42-13 33 17-5 14-31 12M248 55q39-11 34 14-4 14-30 14" fill="none" stroke-width="9"/><path fill="#708c79" d="M47 53h89l-9 43q-31 31-68 1z"/><path fill="#be8364" d="M180 48h80l-9 40q-32 28-63 0z"/><ellipse cx="91" cy="53" rx="44" ry="11" fill="#79553d"/><ellipse cx="220" cy="48" rx="40" ry="10" fill="#79553d"/></g>',
  game:
    '<g transform="translate(65 25) matrix(1 0 -.32 .72 35 0)"><rect width="160" height="160" rx="4" fill="#e2c695" stroke="#79583b" stroke-width="7"/>' +
    Array.from(
      { length: 32 },
      (_, i) =>
        '<rect x="' + ((i % 4) * 40 + (Math.floor(i / 4) % 2) * 20) + '" y="' + Math.floor(i / 4) * 20 + '" width="20" height="20" fill="#746251"/>',
    ).join('') +
    [12, 32, 52, 92, 112, 132]
      .map(
        (x, i) =>
          '<circle cx="' +
          x +
          '" cy="' +
          (i % 2 ? 48 : 28) +
          '" r="8" fill="#a64636"/><circle cx="' +
          x +
          '" cy="' +
          (i % 2 ? 109 : 131) +
          '" r="8" fill="#faf3db"/>',
      )
      .join('') +
    '</g>',
};
export function eventFallback(activity: string) {
  const shapes = drawings[activity];
  return shapes
    ? 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 150">' + shapes + '</svg>')
    : undefined;
}
