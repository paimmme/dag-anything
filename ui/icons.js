const strokes={
  chart:'M3 5v15h18M7 15l4-5 4 2 5-7M16 5h4v4',
  chat:'M4 4H20V16H11L6 20V16H4Z M8 8H16 M8 12H13',
  pointer:'M4 4L20 10L13 12L10 20Z M14 15L19 20',
  down:'M6 9L12 15L18 9',right:'M10 6L16 12L10 18',left:'M14 6L8 12L14 18',
  plus:'M4.5 12H19.5M12 4.5V19.5',back:'M20 6V12Q20 15 17 15H4M9 10L4 15L9 20',
  arrow:'M3 12H20L14 6M20 12L14 18',close:'M5 5L19 19M19 5L5 19',check:'M3 12L9 18L21 5',
  deny:'M12 3A9 9 0 1 0 12.01 3ZM5.8 5.8L18.2 18.2',
  folder:'M3 6Q3 4 5 4H10L13 7H21V19H3ZM4 10H20',
  file:'M6 2.5V21.5H18V7L13.5 2.5ZM13 3V8H18M9 12H15M9 16H14',
  download:'M12 2V14L7 9M12 14L17 9M4 14V20H20V14',
  reset:'M5 7L3 12L9 11M4 11C6 0 21 2 21 12C21 21 10 24 5 17',
  search:'M10 3A7 7 0 1 0 10.01 3ZM15 15L21 21',
  copy:'M7 7H19V21H7ZM4 16H3V3H15V4',
  link:'M6 16L4 18L6 20H10L14 16M18 8L20 6L18 4H14L10 8M8 16L16 8',
  code:'M7 6L2 12L7 18M17 6L22 12L17 18M14 4L10 20',
  terminal:'M3 4H21V20H3ZM7 9L10 12L7 15M13 15H17',
  tree:'M3 9H9V15H3ZM15 3H21V9H15ZM15 15H21V21H15ZM9 12H12V6H15M12 12V18H15',
  lock:'M5 10H19V21H5ZM8 10V7C8 1 16 1 16 7V10M12 14V17',
  help:'M12 3A9 9 0 1 0 12.01 3ZM9 9C9 5 16 6 15 10C15 12 12 12 12 14M12 17V17.3',
  text:'M4 5H19M4 10H16M4 15H20M4 20H12',
  edit:'M4 20L5 15L17 3L21 7L9 19ZM14 6L18 10M13 20H21',
  layers:'M3 8L12 3L21 8L12 13ZM3 12L12 17L21 12M3 16L12 21L21 16',
  info:'M12 3A9 9 0 1 0 12.01 3ZM12 7V7.5M10 11H12V16H14',
  opposed:'M3 7H19L15 3M21 17H5L9 21M5 17L9 13M19 7L15 11',
  arrowup:'M5 19L18 6M8 6H18V16',globe:'M12 3A9 9 0 1 0 12.01 3ZM3 12H21M12 3C7 7 7 17 12 21C17 17 17 7 12 3',
  books:'M3 4H8V20H3ZM9 6H13V20H9ZM15 5L19 4L22 19L18 20Z'
};
function ic(id,w=17){
  return `<svg class="icon" aria-hidden="true" width="${w}" height="${w}" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${strokes[id]||strokes.file}"/></svg>`;
}
const logo='<svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32"><path d="M6 6V26L26 16Z" fill="none" stroke="currentColor" stroke-width="2.7"/><g fill="currentColor"><circle cx="6" cy="6" r="4.1"/><circle cx="6" cy="26" r="4.1"/><circle cx="26" cy="16" r="4.1"/></g></svg>';
