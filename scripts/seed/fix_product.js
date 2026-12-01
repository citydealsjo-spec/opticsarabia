const fs = require('fs');
let content = fs.readFileSync('app/product/[id]/page.tsx', 'utf8');
content = content.replace(/\\`/g, '`');
content = content.replace(/\\\$/g, '$');
fs.writeFileSync('app/product/[id]/page.tsx', content);
