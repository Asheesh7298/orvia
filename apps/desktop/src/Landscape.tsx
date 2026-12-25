import { useEffect, useRef } from "react";

// Draw once on a small pixel grid. A seeded sequence keeps the scene stable on navigation.
function draw(ctx: CanvasRenderingContext2D) {
  let seed = 722;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const { width, height } = ctx.canvas;
  const sun = 429;
  function rect(x: number, y: number, w = 1, h = 1) {
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  function line(x: number, y: number, dx: number, dy: number) {
    const n = Math.max(Math.abs(dx), Math.abs(dy));
    for (let i = 0; i <= n; i++) rect(x + dx * i / n, y + dy * i / n);
  }
  const sky = ctx.createLinearGradient(0, 0, 0, 80);
  ["#262036", "#63344d", "#ba5555", "#ff8a51", "#ffcc78"].forEach((c, i) => sky.addColorStop(i / 4, c));
  ctx.fillStyle = sky;
  rect(0, 0, width, height);
  const glow = ctx.createRadialGradient(sun, 59, 10, sun, 59, 142);
  glow.addColorStop(0, "#ffac4e");
  glow.addColorStop(0.55, "#ff653029");
  glow.addColorStop(1, "#f0483500");
  ctx.fillStyle = glow;
  rect(0, 0, width, height);
  for (let i = 0; i < 110; i++) {
    const x = random() * width;
    const y = random() * 38;
    ctx.fillStyle = i % 7 ? "#ffc6b469" : "#ffdfa7";
    rect(x, y);
    if (i % 13 === 0) {
      ctx.fillStyle = "#ffc5a380";
      rect(x - 1, y, 3);
      rect(x, y - 1, 1, 3);
    }
  }
  for (let i = -22; i <= 22; i++) {
    const span = Math.round(Math.sqrt(22 ** 2 - i ** 2));
    ctx.fillStyle = i < 9 ? "#ffefaf" : "#ffdc86";
    rect(sun - span, 54 + i, span * 2 + 1);
  }
  for (let i = 0; i < 32; i++) {
    const x = random() * width;
    const y = 12 + random() * 56;
    ctx.fillStyle = y < 33 ? "#ffa29733" : "#ffc07588";
    for (let j = 0; j < 7; j++) rect(x + random() * 47, y + random() * 3, 2 + random() * 19);
  }

  function pine(x: number, y: number, size: number) {
    rect(x, y - size, 1, size);
    for (let i = 2; i < size * 0.87; i++) {
      const span = i * (0.09 + 0.11 * random());
      rect(x - span, y - size + i, span * 2 + 1);
      if (i % 4 === 0) rect(x - span - 1, y - size + i + 1, span * 2 + 3);
    }
  }
  // Interpolate ridgelines, adding fine detail and rows of trees in the foreground.
  function ridge(color: string, points: [number, number][], trees = 0) {
    ctx.fillStyle = color;
    let noise = 0;
    for (let i = 1; i < points.length; i++) {
      const [start, a] = points[i - 1]!;
      const [end, b] = points[i]!;
      for (let x = start; x < end; x++) {
        noise = noise * 0.84 + random() * 1.8 - 0.9;
        const y = a + (b - a) * (x - start) / (end - start) + noise;
        rect(x, y, 1, height);
        if (trees && random() < 0.34) pine(x, y + 2, trees * (0.2 + 0.8 * random()));
      }
    }
  }
  ridge("#d76445", [[0, 50], [300, 45], [360, 62], [379, 51], [410, 69], [432, 62],
    [449, 67], [475, 50], [496, 60], [528, 29], [580, 50], [620, 36]]);
  ridge("#a74643", [[0, 42], [244, 40], [310, 60], [346, 45], [381, 69], [403, 66],
    [437, 77], [488, 59], [501, 61], [550, 39], [620, 25]]);
  ridge("#713349", [[0, 40], [238, 40], [289, 55], [310, 38], [338, 62], [357, 59],
    [418, 80], [452, 80], [502, 64], [543, 45], [620, 38]]);
  const lake = ctx.createLinearGradient(0, 79, 0, height);
  lake.addColorStop(0, "#ff9a58");
  lake.addColorStop(1, "#883452");
  ctx.fillStyle = lake;
  rect(0, 79, width, 40);
  for (let i = 0; i < 230; i++) {
    const x = 340 + random() * 174;
    ctx.fillStyle = Math.abs(x - sun) < random() * 24 ? "#ffc66a" : "#993b4869";
    rect(x, 79 + random() * 33, 1 + random() * 12);
  }
  ridge("#49263c", [[0, 40], [260, 40], [305, 67], [342, 70], [376, 80], [406, 83]], 6);
  ridge("#4a2437", [[425, 109], [449, 84], [489, 73], [560, 57], [620, 45]], 6);
  ridge("#2e1c32", [[0, 38], [233, 40], [309, 68], [343, 80], [368, 81], [407, 96], [425, 119]], 10);
  ridge("#281a2b", [[441, 111], [465, 91], [520, 60], [556, 56], [590, 49], [620, 45]], 11);

  const ink = "#15131f";
  ridge(ink, [[442, 112], [481, 97], [497, 81], [532, 62], [558, 63], [620, 32]], 7);
  ridge(ink, [[0, 59], [260, 41], [308, 73], [340, 92], [385, 106], [406, 130]], 19);
  for (const [x, y, h] of [[305, 75, 37], [322, 88, 31], [352, 97, 23], [504, 84, 26],
    [513, 81, 34], [565, 62, 26], [578, 56, 38], [604, 44, 56], [592, 51, 41]] as const) pine(x, y, h);
  // Lookout tower, radio mast and lit windows.
  ctx.fillStyle = ink;
  for (const sign of [-1, 1]) {
    line(540 + sign * 7, 39, sign * 3, 26);
    line(540 + sign * 7, 40, -sign * 15, 11);
    line(540 + sign * 8, 51, -sign * 17, 12);
  }
  rect(532, 51, 17);
  rect(526, 38, 29, 2);
  rect(530, 29, 21, 9);
  rect(526, 28, 29, 2);
  for (let i = 0; i < 5; i++) rect(528 + i * 3, 28 - i, 25 - 6 * i);
  rect(547, 14, 1, 15);
  rect(525, 34, 30);
  for (let i = 0; i <= 7; i++) rect(526 + 4 * i, 34, 1, 5);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i < 3 ? "#ffbd56" : "#e26038";
    rect(531 + 4 * i, 31, 3, 4);
  }
  ctx.fillStyle = "#ff784a";
  rect(547, 13);
  ctx.fillStyle = "#412139";
  for (const [x, y] of [[373, 25], [383, 29], [394, 21], [389, 33]] as const) {
    line(x - 2, y - 1, 2, 1);
    line(x, y, 2, -1);
  }
}

export function Landscape() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (ctx) draw(ctx);
  }, []);
  return <canvas ref={canvas} aria-hidden width="620" height="112" />;
}
