const fs = require('fs');
let content = fs.readFileSync('components/marketplace-section.tsx', 'utf8');
content = content.replace(/href=\{\\\`\\\/product\\\/\\\$\{p\.id\}\\\`\}/g, 'href={`/product/${p.id}`}');
fs.writeFileSync('components/marketplace-section.tsx', content);
