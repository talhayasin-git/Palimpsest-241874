const rows = [];
let seed = 9377;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let batch = 1; batch <= 120; batch++) {
  const offset = rand() - 0.5;
  for (let j = 0; j < 18; j++) {
    const ink = Math.floor(rand() * 101),
      fibres = Math.floor(rand() * 101),
      gap = Math.floor(rand() * 26);
    const p =
      1 /
      (1 +
        Math.exp(-(-3 + 0.043 * ink + 0.034 * fibres - 0.104 * gap + offset)));
    rows.push({ batch, ink, fibres, gap, joined: +(rand() < p) });
  }
}
require("fs").writeFileSync("data/archive.json", JSON.stringify(rows, null, 2));
