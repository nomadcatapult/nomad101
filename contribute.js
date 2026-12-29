'use strict';

function openReview() {
  if (location.hash !== '#review') return;
  const review = document.getElementById('review');
  if (!review) return;
  review.open = true;
  review.scrollIntoView({block: 'start'});
}
window.addEventListener('hashchange', openReview);
openReview();

async function copyPrompt(button) {
  const prompt = document.getElementById(button.dataset.copyPrompt);
  if (!prompt) return;
  const copyStatus = document.getElementById(`${prompt.id}-status`);
  const promptName = button.dataset.promptName;
  try {
    await navigator.clipboard.writeText(prompt.textContent);
    copyStatus.textContent = `Скопировано: ${promptName}.`;
  } catch {
    const range = document.createRange();
    range.selectNodeContents(prompt);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    copyStatus.textContent = 'Промпт выделен. Скопируйте его из меню браузера.';
  }
}

for (const button of document.querySelectorAll('[data-copy-prompt]')) {
  button.hidden = false;
  button.addEventListener('click', () => copyPrompt(button));
}
