const canvas = document.getElementById("diagramCanvas");
const ctx = canvas.getContext("2d");

const alphaInput = document.getElementById("alphaInput");
const xDInput = document.getElementById("xDInput");
const xBInput = document.getElementById("xBInput");
const zFInput = document.getElementById("zFInput");
const qInput = document.getElementById("qInput");
const rInput = document.getElementById("rInput");

const simulateBtn = document.getElementById("simulateBtn");
const downloadBtn = document.getElementById("downloadBtn");
const copyBtn = document.getElementById("copyBtn");

const resultList = document.getElementById("resultList");
const stagesTable = document.getElementById("stagesTable");
const caseSelect = document.getElementById("caseSelect");
const caseContent = document.getElementById("caseContent");

const margin = 70;
let simulation = null;
let tableText = "";

const cases = [
  {
    id: "stripper",
    title: "Columna de agotamiento",
    html: `
      <h3>Columna de agotamiento</h3>
      <p>La alimentación entra por el domo y no existe sección de enriquecimiento. Se usa cuando se desea retirar pequeñas cantidades del componente más volátil desde una corriente rica en el menos volátil.</p>
      <p>El vapor ascendente extrae el componente más volátil mientras el líquido desciende.</p>
    `
  },
  {
    id: "enriching",
    title: "Columna enriquecedora",
    html: `
      <h3>Columna enriquecedora</h3>
      <p>La alimentación entra por la parte inferior, normalmente como vapor. Se utiliza cuando se busca obtener un producto superior rico en el componente más volátil.</p>
      <p>La sección de enriquecimiento mejora la concentración del destilado.</p>
    `
  },
  {
    id: "steam",
    title: "Inyección directa de vapor",
    html: `
      <h3>Rectificación con inyección directa de vapor</h3>
      <p>El vapor vivo se introduce directamente en el líquido del fondo de la torre. Este método puede aplicarse en sistemas acuosos donde el contacto directo facilita la transferencia de calor.</p>
      <p>El cálculo requiere balances de materia y energía.</p>
    `
  },
  {
    id: "side",
    title: "Corriente lateral",
    html: `
      <h3>Torre con corriente lateral</h3>
      <p>Una corriente lateral permite retirar un producto intermedio en una sección de la columna. Puede afectar los flujos internos y modifica los balances de materia de la región donde se extrae.</p>
    `
  },
  {
    id: "partial",
    title: "Condensador parcial",
    html: `
      <h3>Condensador parcial</h3>
      <p>Se utiliza cuando se desea retirar producto superior como vapor o cuando la condensación completa es complicada. Si vapor y líquido alcanzan equilibrio, puede considerarse una etapa teórica.</p>
    `
  },
  {
    id: "efficiency",
    title: "Eficiencia de platos",
    html: `
      <h3>Eficiencia de platos</h3>
      <p>El número de platos reales puede diferir del número de etapas teóricas. La eficiencia depende del diseño del plato, propiedades del fluido y patrón de flujo.</p>
      <p>Una forma general de expresarla es comparar etapas teóricas contra platos reales.</p>
    `
  },
  {
    id: "ponchon",
    title: "Ponchon-Savarit",
    html: `
      <h3>Método Ponchon-Savarit</h3>
      <p>Es un método gráfico más riguroso porque considera balances de materia y energía. Se utiliza cuando los cambios de entalpía son relevantes y no conviene asumir desbordamiento molar constante.</p>
    `
  }
];

function init() {
  cases.forEach(item => {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent = item.title;
    caseSelect.appendChild(option);
  });

  caseSelect.addEventListener("change", renderCase);
  simulateBtn.addEventListener("click", simulate);
  downloadBtn.addEventListener("click", downloadSummary);
  copyBtn.addEventListener("click", copyTable);

  renderCase();
  simulate();

  if (window.MathJax) {
    MathJax.typesetPromise();
  }
}

function readParams() {
  let alpha = Math.max(1.1, Number(alphaInput.value));
  let xD = clamp(Number(xDInput.value), 0.01, 0.99);
  let xB = clamp(Number(xBInput.value), 0.001, 0.9);
  let zF = clamp(Number(zFInput.value), 0.001, 0.999);
  let q = Number(qInput.value);
  let R = Math.max(0.1, Number(rInput.value));

  if (xB >= xD) {
    xB = Math.max(0.001, xD - 0.1);
    xBInput.value = xB;
  }

  alphaInput.value = alpha;
  xDInput.value = xD;
  xBInput.value = xB;
  zFInput.value = zF;
  qInput.value = q;
  rInput.value = R;

  return { alpha, xD, xB, zF, q, R };
}

function simulate() {
  const p = readParams();
  const feedPoint = findFeedIntersection(p);
  const stripping = buildStrippingLine(p, feedPoint);
  const stages = calculateStages(p, feedPoint, stripping);

  simulation = { p, feedPoint, stripping, stages };

  draw();
  renderResults();
  renderStagesTable();
}

function equilibriumY(x, alpha) {
  return (alpha * x) / (1 + (alpha - 1) * x);
}

function equilibriumX(y, alpha) {
  return y / (alpha - y * (alpha - 1));
}

function rectifyingY(x, p) {
  return (p.R / (p.R + 1)) * x + p.xD / (p.R + 1);
}

function qLineY(x, p) {
  if (Math.abs(p.q - 1) < 0.000001) return null;
  return (p.q / (p.q - 1)) * x - p.zF / (p.q - 1);
}

function findFeedIntersection(p) {
  if (Math.abs(p.q - 1) < 0.000001) {
    return {
      x: p.zF,
      y: rectifyingY(p.zF, p)
    };
  }

  const mR = p.R / (p.R + 1);
  const bR = p.xD / (p.R + 1);
  const mQ = p.q / (p.q - 1);
  const bQ = -p.zF / (p.q - 1);

  const x = (bQ - bR) / (mR - mQ);
  const y = mR * x + bR;

  return {
    x: clamp(x, 0, 1),
    y: clamp(y, 0, 1)
  };
}

function buildStrippingLine(p, feedPoint) {
  const x1 = p.xB;
  const y1 = p.xB;
  const x2 = feedPoint.x;
  const y2 = feedPoint.y;

  const m = (y2 - y1) / (x2 - x1);
  const b = y1 - m * x1;

  return { m, b };
}

function strippingY(x, stripping) {
  return stripping.m * x + stripping.b;
}

function operatingY(x, p, feedPoint, stripping) {
  if (x >= feedPoint.x) {
    return rectifyingY(x, p);
  }

  return strippingY(x, stripping);
}

function calculateStages(p, feedPoint, stripping) {
  const stages = [];
  let y = p.xD;
  let x = p.xD;
  let count = 0;
  const maxStages = 80;

  while (x > p.xB && count < maxStages) {
    const xEquilibrium = equilibriumX(y, p.alpha);

    if (!Number.isFinite(xEquilibrium)) break;

    const section = xEquilibrium >= feedPoint.x ? "Rectificación" : "Agotamiento";
    const yOperating = operatingY(xEquilibrium, p, feedPoint, stripping);

    stages.push({
      stage: count + 1,
      x: xEquilibrium,
      y,
      yOperating,
      section
    });

    x = xEquilibrium;
    y = yOperating;
    count++;

    if (x < p.xB) break;
  }

  return stages;
}

function draw() {
  const width = canvas.width;
  const height = canvas.height;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  drawGrid(width, height);
  drawAxes(width, height);
  drawEquilibrium(width, height);
  drawDiagonal(width, height);
  drawOperatingLines(width, height);
  drawStages(width, height);
  drawLabels();
}

function drawGrid(width, height) {
  ctx.save();
  ctx.strokeStyle = "#e5f1ed";
  ctx.lineWidth = 1;

  for (let i = 0; i <= 10; i++) {
    const value = i / 10;
    const sx = toScreenX(value, width);
    const sy = toScreenY(value, height);

    ctx.beginPath();
    ctx.moveTo(sx, margin);
    ctx.lineTo(sx, height - margin);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(margin, sy);
    ctx.lineTo(width - margin, sy);
    ctx.stroke();
  }

  ctx.restore();
}

function drawAxes(width, height) {
  ctx.save();
  ctx.strokeStyle = "#17342d";
  ctx.fillStyle = "#17342d";
  ctx.lineWidth = 2;
  ctx.font = "13px Segoe UI";

  ctx.strokeRect(margin, margin, width - 2 * margin, height - 2 * margin);

  for (let i = 0; i <= 10; i++) {
    const value = i / 10;
    const sx = toScreenX(value, width);
    const sy = toScreenY(value, height);

    ctx.fillText(value.toFixed(1), sx - 10, height - margin + 22);
    ctx.fillText(value.toFixed(1), margin - 40, sy + 4);
  }

  ctx.fillText("x líquido", width / 2 - 28, height - 18);
  ctx.save();
  ctx.translate(20, height / 2 + 40);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText("y vapor", 0, 0);
  ctx.restore();

  ctx.restore();
}

function drawEquilibrium(width, height) {
  ctx.save();
  ctx.strokeStyle = "#2563eb";
  ctx.lineWidth = 3;
  ctx.beginPath();

  for (let i = 0; i <= 500; i++) {
    const x = i / 500;
    const y = equilibriumY(x, simulation.p.alpha);
    const sx = toScreenX(x, width);
    const sy = toScreenY(y, height);

    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }

  ctx.stroke();
  ctx.restore();
}

function drawDiagonal(width, height) {
  ctx.save();
  ctx.strokeStyle = "#64748b";
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);

  ctx.beginPath();
  ctx.moveTo(toScreenX(0, width), toScreenY(0, height));
  ctx.lineTo(toScreenX(1, width), toScreenY(1, height));
  ctx.stroke();

  ctx.restore();
}

function drawOperatingLines(width, height) {
  const { p, feedPoint, stripping } = simulation;

  ctx.save();

  drawLineFunction(x => rectifyingY(x, p), "#15803d", width, height);
  drawLineFunction(x => strippingY(x, stripping), "#ea580c", width, height);

  if (Math.abs(p.q - 1) < 0.000001) {
    const sx = toScreenX(p.zF, width);
    ctx.strokeStyle = "#7c3aed";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(sx, margin);
    ctx.lineTo(sx, height - margin);
    ctx.stroke();
  } else {
    drawLineFunction(x => qLineY(x, p), "#7c3aed", width, height, true);
  }

  drawPoint(feedPoint.x, feedPoint.y, width, height, "#7c3aed", "alimentación");

  ctx.restore();
}

function drawLineFunction(fn, color, width, height, dashed = false) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;

  if (dashed) {
    ctx.setLineDash([8, 6]);
  }

  ctx.beginPath();
  let started = false;

  for (let i = 0; i <= 500; i++) {
    const x = i / 500;
    const y = fn(x);

    if (!Number.isFinite(y) || y < -0.1 || y > 1.1) {
      started = false;
      continue;
    }

    const sx = toScreenX(x, width);
    const sy = toScreenY(y, height);

    if (!started) {
      ctx.moveTo(sx, sy);
      started = true;
    } else {
      ctx.lineTo(sx, sy);
    }
  }

  ctx.stroke();
  ctx.restore();
}

function drawStages(width, height) {
  const stages = simulation.stages;

  if (!stages.length) return;

  ctx.save();
  ctx.strokeStyle = "#dc2626";
  ctx.lineWidth = 2;

  let currentX = simulation.p.xD;
  let currentY = simulation.p.xD;

  stages.forEach(stage => {
    const xEq = stage.x;
    const yEq = stage.y;
    const yOp = stage.yOperating;

    ctx.beginPath();
    ctx.moveTo(toScreenX(currentX, width), toScreenY(currentY, height));
    ctx.lineTo(toScreenX(xEq, width), toScreenY(yEq, height));
    ctx.lineTo(toScreenX(xEq, width), toScreenY(yOp, height));
    ctx.stroke();

    currentX = xEq;
    currentY = yOp;
  });

  ctx.restore();
}

function drawLabels() {
  ctx.save();
  ctx.fillStyle = "#10231e";
  ctx.font = "bold 18px Segoe UI";
  ctx.fillText("Diagrama McCabe-Thiele", 24, 34);

  ctx.font = "13px Segoe UI";
  ctx.fillStyle = "#2563eb";
  ctx.fillText("Curva de equilibrio", 24, 58);
  ctx.fillStyle = "#64748b";
  ctx.fillText("Línea 45°", 24, 78);
  ctx.fillStyle = "#15803d";
  ctx.fillText("Rectificación", 24, 98);
  ctx.fillStyle = "#ea580c";
  ctx.fillText("Agotamiento", 24, 118);
  ctx.fillStyle = "#7c3aed";
  ctx.fillText("Línea q", 24, 138);
  ctx.fillStyle = "#dc2626";
  ctx.fillText("Etapas", 24, 158);

  ctx.restore();
}

function drawPoint(x, y, width, height, color, label) {
  const sx = toScreenX(x, width);
  const sy = toScreenY(y, height);

  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(sx, sy, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#10231e";
  ctx.font = "13px Segoe UI";
  ctx.fillText(label, sx + 8, sy - 8);
  ctx.restore();
}

function renderResults() {
  const { p, feedPoint, stages } = simulation;

  resultList.innerHTML = "";

  const values = [
    `Etapas teóricas aproximadas: ${stages.length}`,
    `Punto de alimentación: (${fmt(feedPoint.x)}, ${fmt(feedPoint.y)})`,
    `Línea de rectificación: y = ${fmt(p.R / (p.R + 1))}x + ${fmt(p.xD / (p.R + 1))}`,
    Math.abs(p.q - 1) < 0.000001
      ? `Línea q: vertical en x = ${fmt(p.zF)}`
      : `Línea q: y = ${fmt(p.q / (p.q - 1))}x ${fmt(-p.zF / (p.q - 1), True)}`
  ];

  values.forEach(value => {
    const li = document.createElement("li");
    li.textContent = value;
    resultList.appendChild(li);
  });
}

function renderStagesTable() {
  stagesTable.innerHTML = "";

  const rows = ["Etapa\tx líquido\ty vapor\tSección"];

  simulation.stages.forEach(stage => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${stage.stage}</td>
      <td>${fmt(stage.x)}</td>
      <td>${fmt(stage.y)}</td>
      <td>${stage.section}</td>
    `;
    stagesTable.appendChild(tr);
    rows.push(`${stage.stage}\t${fmt(stage.x)}\t${fmt(stage.y)}\t${stage.section}`);
  });

  tableText = rows.join("\n");
}

function renderCase() {
  const selected = cases.find(item => item.id === caseSelect.value) || cases[0];
  caseContent.innerHTML = selected.html;
}

function downloadSummary() {
  const { p, feedPoint, stages } = simulation;

  const text = [
    "SIMULADOR DE DESTILACIÓN MCCABE-THIELE",
    "=======================================",
    "",
    `alpha: ${p.alpha}`,
    `xD: ${p.xD}`,
    `xB: ${p.xB}`,
    `zF: ${p.zF}`,
    `q: ${p.q}`,
    `R: ${p.R}`,
    "",
    `Punto de alimentación: (${fmt(feedPoint.x)}, ${fmt(feedPoint.y)})`,
    `Etapas teóricas aproximadas: ${stages.length}`,
    "",
    tableText
  ].join("\n");

  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = "resumen_mccabe_thiele.txt";
  link.click();

  URL.revokeObjectURL(url);
}

async function copyTable() {
  await navigator.clipboard.writeText(tableText);
  copyBtn.textContent = "Copiado";
  setTimeout(() => copyBtn.textContent = "Copiar tabla", 1200);
}

function toScreenX(x, width) {
  return margin + x * (width - 2 * margin);
}

function toScreenY(y, height) {
  return height - margin - y * (height - 2 * margin);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function fmt(value, withSign = false) {
  if (!Number.isFinite(value)) return "No definido";
  const rounded = Math.round(value * 1000) / 1000;
  const clean = Object.is(rounded, -0) ? 0 : rounded;

  if (withSign && clean >= 0) {
    return `+ ${clean}`;
  }

  if (withSign && clean < 0) {
    return `- ${Math.abs(clean)}`;
  }

  return String(clean);
}

init();
