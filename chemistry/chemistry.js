'use strict';

const byId = id => document.getElementById(id);
const levels = document.querySelector('.levels');
const depthInput = byId('depth');
const sections = document.querySelectorAll('[data-level]');

function showDepth() {
  const depth = Number(depthInput.value);
  for (const section of sections) section.hidden = Number(section.dataset.level) > depth;
}

levels.hidden = false;
depthInput.addEventListener('change', showDepth);
showDepth();

const symbols = (
  'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr ' +
  'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu ' +
  'Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db ' +
  'Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'
).split(' ');
const periods = [
  [1, ...Array(16).fill(0), 2],
  [3, 4, ...Array(10).fill(0), 5, 6, 7, 8, 9, 10],
  [11, 12, ...Array(10).fill(0), 13, 14, 15, 16, 17, 18],
  Array.from({length: 18}, (_, i) => 19 + i),
  Array.from({length: 18}, (_, i) => 37 + i),
  [55, 56, '57–71', ...Array.from({length: 15}, (_, i) => 72 + i)],
  [87, 88, '89–103', ...Array.from({length: 15}, (_, i) => 104 + i)],
  [0, 0, ...Array.from({length: 15}, (_, i) => 57 + i)],
  [0, 0, ...Array.from({length: 15}, (_, i) => 89 + i)],
];

function textNode(tag, className, content) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = content;
  return node;
}

const periodic = byId('periodic');
for (let group = 1; group <= 18; group++) {
  const header = textNode('span', 'group-number', group);
  header.style.gridColumn = group + 1;
  header.style.gridRow = 1;
  periodic.append(header);
}
const activeElements = new Map([[11, ['sodium', 'Натрий']], [17, ['chlorine', 'Хлор']]]);
for (const [row, period] of periods.entries()) {
  const heading = textNode('span', 'period-name', [1, 2, 3, 4, 5, 6, 7, 'Ln', 'An'][row]);
  heading.style.gridColumn = 1;
  heading.style.gridRow = row + 2;
  periodic.append(heading);
  for (const [column, number] of period.entries()) {
    if (!number) continue;
    const item = activeElements.get(number);
    const cell = textNode(item ? 'a' : 'span', 'cell', '');
    cell.style.gridColumn = column + 2;
    cell.style.gridRow = row + 2;
    if (item) {
      cell.href = '#' + item[0];
      cell.classList.add(item[0]);
      cell.setAttribute('aria-label', `${number} ${symbols[number - 1]}, ${item[1]}`);
    }
    if (typeof number === 'string') {
      cell.classList.add('series');
      cell.textContent = number;
    } else {
      cell.append(textNode('sup', '', number), textNode('b', '', symbols[number - 1]));
    }
    periodic.append(cell);
  }
}
byId('table-scroll').hidden = false;

const questions = [
  {
    prompt: 'Сколько ближайших Cl⁻ окружает выделенный Na⁺ в плоском слое?',
    choices: [2, 4, 6],
    answer: 4,
    retry: 'Посмотри на четыре направления вдоль строк и столбцов. Диагонали дальше.',
    explanation: 'Четыре. По одному слева, справа, сверху и снизу на схеме.',
  },
  {
    prompt: 'Сколько ближайших Cl⁻ у Na⁺ внутри кристалла, если учесть соседние слои?',
    choices: [4, 6, 8],
    answer: 6,
    retry: 'Начни с четырёх в плоскости. Добавь по одному соседу по обе стороны слоя.',
    explanation: 'Шесть. К четырём в плоскости добавляются два по оси, перпендикулярной слою.',
  },
];
let step = 0;
const completed = new Set();
const next = byId('next');
const back = byId('back');
const answers = byId('answers');
const question = byId('question');
const feedback = byId('feedback');

function showQuestion(moveFocus = false) {
  const current = questions[step];
  byId('step-count').textContent = current ? `Шаг ${step + 1} из ${questions.length}` : 'Урок пройден';
  question.textContent = current?.prompt ?? 'В плоскости четыре соседа, а в объёме шесть.';
  question.tabIndex = -1;
  answers.replaceChildren();
  feedback.textContent = completed.has(step) ? current.explanation : '';
  feedback.dataset.result = completed.has(step) ? 'correct' : '';
  back.disabled = step === 0;
  next.disabled = Boolean(current && !completed.has(step));
  next.textContent = current ? 'Дальше' : 'Начать заново';
  for (const number of current?.choices ?? []) {
    const button = textNode('button', 'answer', number);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(completed.has(step) && number === current.answer));
    button.addEventListener('click', () => {
      const correct = number === current.answer;
      for (const option of answers.children) option.setAttribute('aria-pressed', String(option === button));
      if (correct) completed.add(step);
      else completed.delete(step);
      feedback.textContent = correct ? current.explanation : current.retry;
      feedback.dataset.result = correct ? 'correct' : 'retry';
      next.disabled = !correct;
    });
    answers.append(button);
  }
  if (moveFocus) question.focus();
}

back.addEventListener('click', () => {
  step--;
  showQuestion(true);
});
next.addEventListener('click', () => {
  if (step === questions.length) {
    completed.clear();
    step = 0;
  } else {
    step++;
  }
  showQuestion(true);
});
document.querySelector('.quiz').hidden = false;
showQuestion();

const layer = byId('diagram');
const model = byId('model');
const orbit = document.querySelector('.model-controls');
const flatButton = byId('mode-2d');
const modelButton = byId('mode-3d');
const modelStatus = byId('model-status');
let latticeView;
let activeMode = '2d';
let request = 0;

function showLayer(message = 'Срез решётки. Обведены четыре ближайших соседа Na⁺ в слое.') {
  if (model.contains(document.activeElement) || orbit.contains(document.activeElement)) flatButton.focus();
  activeMode = '2d';
  latticeView?.stopLift();
  layer.hidden = false;
  model.hidden = true;
  orbit.hidden = true;
  flatButton.setAttribute('aria-pressed', 'true');
  modelButton.setAttribute('aria-pressed', 'false');
  modelStatus.textContent = message;
}

async function liftLattice() {
  if (activeMode === '3d') return;
  const attempt = ++request;
  if (!/^https?:$/.test(location.protocol)) {
    showLayer('3D-решётка доступна по локальному HTTP. Здесь показан слой.');
    return;
  }
  modelStatus.textContent = 'Загружается 3D-решётка…';
  try {
    if (!latticeView) {
      const {createLattice} = await import('./lattice.js?v=2037');
      if (attempt !== request) return;
      latticeView = createLattice(model, () => {
        latticeView = undefined;
        showLayer('WebGL 2 отключился. Показан слой решётки.');
      });
    }
    const layerHadFocus = document.activeElement === layer;
    activeMode = '3d';
    layer.hidden = true;
    model.hidden = false;
    orbit.hidden = false;
    flatButton.setAttribute('aria-pressed', 'false');
    modelButton.setAttribute('aria-pressed', 'true');
    modelStatus.textContent = 'Слой поворачивается вместе с решёткой. Для поворота потяни модель или нажми стрелки.';
    latticeView.lift();
    if (layerHadFocus) latticeView.focus();
  } catch {
    if (attempt === request) showLayer('3D-решётка сейчас недоступна. Показан слой решётки.');
  }
}
modelButton.addEventListener('click', liftLattice);
layer.disabled = false;
layer.addEventListener('click', liftLattice);
flatButton.addEventListener('click', () => {
  request++;
  showLayer();
});

for (const [id, turn] of Object.entries({
  'turn-left': [-1, 0], 'turn-up': [0, -1], 'turn-down': [0, 1], 'turn-right': [1, 0],
})) byId(id).addEventListener('click', () => latticeView?.turn(...turn));
byId('reset-view').addEventListener('click', () => latticeView?.reset());
document.querySelector('.view-controls').hidden = false;
showLayer();

const article = byId('sodium-chloride');
const card = byId('card');
const closeSheet = byId('close-sheet');
const openSheet = byId('open-sheet');
function foldArticle() {
  request++;
  showLayer();
  depthInput.value = '0';
  showDepth();
  article.hidden = true;
  card.hidden = false;
}
function unfoldArticle() {
  card.hidden = true;
  article.hidden = false;
}
closeSheet.hidden = false;
closeSheet.addEventListener('click', () => {
  foldArticle();
  history.replaceState(null, '', '#card');
  openSheet.focus();
});
openSheet.addEventListener('click', () => {
  unfoldArticle();
  history.replaceState(null, '', '#sodium-chloride');
  article.focus();
});
function followSheetLink() {
  if (location.hash === '#card') { foldArticle(); return; }
  const target = byId(location.hash.slice(1));
  if (!target || !article.contains(target)) return;
  const needsScroll = article.hidden || target.hidden;
  unfoldArticle();
  const level = Number(target.dataset.level ?? 0);
  if (level > Number(depthInput.value)) {
    depthInput.value = String(level);
    showDepth();
  }
  if (needsScroll) target.scrollIntoView();
}
document.querySelector('.mast a[href="#sodium-chloride"]').addEventListener('click', unfoldArticle);
addEventListener('hashchange', followSheetLink);
followSheetLink();
