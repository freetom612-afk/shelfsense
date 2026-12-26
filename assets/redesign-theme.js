/* Redesigned copies only: same Tailwind token names, green food-magazine paper and lines. */
(function () {
  if (!window.tailwind || !tailwind.config) return;
  const c = tailwind.config.theme.extend.colors;
  Object.assign(c, {
    'background': '#EFF8F7', 'surface': '#EFF8F7', 'surface-bright': '#EFF8F7',
    'surface-container-low': '#F4FAF9', 'surface-container': '#E3F1EE', 'surface-container-high': '#D5EAE6',
    'surface-container-highest': '#C7E2DD', 'surface-variant': '#D5EAE6', 'surface-dim': '#CBE3DF',
    'outline-variant': '#CBE3DF', 'inverse-surface': '#134E4A'
  });
  tailwind.config = Object.assign({}, tailwind.config);
})();
