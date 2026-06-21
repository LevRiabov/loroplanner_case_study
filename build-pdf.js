// Build a PDF-ready variant of README.md by swapping ```mermaid``` code blocks
// for pre-rendered diagram images (md-to-pdf does not render mermaid), and
// stripping the GitHub-only "Download the PDF" link.
//
// Usage:
//   node build-pdf.js
//   npx md-to-pdf README.build.md && mv README.build.pdf CASE_STUDY.pdf
const fs = require('fs');

const SRC = 'README.md';
const OUT = 'README.build.md';
const imgs = [
  { src: 'assets/diagrams/d1.png', alt: 'Lego-block assembly model' },
  { src: 'assets/diagrams/d2.png', alt: 'System architecture' },
  { src: 'assets/diagrams/d3.png', alt: 'AI content pipeline flow' },
];

let md = fs.readFileSync(SRC, 'utf8');

// Drop the GitHub-only PDF download line (don't show it inside the PDF itself).
md = md.replace(/^> .*Download the case study.*$\n/m, '');

// Swap mermaid code blocks for pre-rendered images, in document order.
let i = 0;
md = md.replace(/```mermaid\n[\s\S]*?\n```/g, () => {
  const d = imgs[i] || imgs[imgs.length - 1];
  i++;
  return `![${d.alt}](${d.src})`;
});

fs.writeFileSync(OUT, md);
console.log(`Replaced ${i} mermaid block(s) -> ${OUT}`);
