// Writes backend/db/catalog.json from the frontend's data.js. Run after changing products or dishes:
//   node scripts/export-catalog.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'frontend/public/assets/data.js'), 'utf8'), sandbox);
const { PRODUCTS, DISHES } = sandbox.window.ShelfSenseData;
fs.writeFileSync(path.join(root, 'backend/db/catalog.json'), JSON.stringify({ products: PRODUCTS, dishes: DISHES }, null, 1) + '\n');
console.log(Object.keys(PRODUCTS).length + ' products, ' + Object.keys(DISHES).length + ' dishes');
