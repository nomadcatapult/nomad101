'use strict';

(() => {
  const key = 'nomad101.theme';
  const root = document.documentElement;
  let dark = false;
  try {
    dark = localStorage.getItem(key) === 'dark';
  } catch {}

  function apply() {
    root.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#21221e' : '#f4ead9');
    document.querySelector('#theme-toggle')?.setAttribute('aria-pressed', String(dark));
  }

  apply();
  document.addEventListener('DOMContentLoaded', () => {
    apply();
    document.querySelector('#theme-toggle')?.addEventListener('click', () => {
      dark = !dark;
      try {
        localStorage.setItem(key, dark ? 'dark' : 'light');
      } catch {}
      apply();
    });
  });
})();
