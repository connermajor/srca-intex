// Runs before the page paints: tells the CSS that JavaScript is available, so the mobile menu can collapse.
// (Without JavaScript the menu simply stays open, so nothing is ever unreachable.)
document.documentElement.classList.add('js');
