// Initialises Pagefind's UI. The index exists only after `npm run build`
// (pagefind runs on dist/), so in `astro dev` we show a hint instead.
(function () {
  var el = document.getElementById('search');
  if (!el) return;
  if (!window.PagefindUI) {
    el.textContent = 'The search index exists only in the built site (npm run build).';
    return;
  }
  new window.PagefindUI({
    element: '#search',
    showSubResults: true,
    showImages: false,
    resetStyles: false,
    translations: {
      placeholder: 'Search posts…',
      zero_results: 'No results for [SEARCH_TERM]',
      clear_search: 'Clear',
    },
  });
  var input = el.querySelector('input');
  if (input) input.focus();
})();
