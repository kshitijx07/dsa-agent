// Runs before the page paints so dark mode does not flash. A file (not inline) so the CSP can forbid inline scripts.
try {
  var t = localStorage.getItem('dsa_theme');
  if (t ? t === 'dark' : true) document.documentElement.classList.add('dark');
} catch (e) {}
