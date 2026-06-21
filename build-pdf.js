// Build a PDF-ready variant of CASE_STUDY.md by swapping ```mermaid``` code
// blocks for pre-rendered diagram images (md-to-pdf does not render mermaid).
const fs = require('fs');

const SRC = 'CASE_STUDY.md';
const OUT = 'CASE_STUDY.build.md';
const imgs = [
  { src: 'assets/diagrams/d1.png', alt: 'Lego-block assembly model' },
  { src: 'assets/diagrams/d2.png', alt: 'System architecture' },
  { src: 'assets/diagrams/d3.png', alt: 'AI content pipeline flow' },
];

let md = fs.readFileSync(SRC, 'utf8');
let i = 0;
md = md.replace(/```mermaid\n[\s\S]*?\n```/g, () => {
  const d = imgs[i] || imgs[imgs.length - 1];
  i++;
  return `![${d.alt}](${d.src})`;
});
fs.writeFileSync(OUT, md);
console.log(`Replaced ${i} mermaid block(s) -> ${OUT}`);
