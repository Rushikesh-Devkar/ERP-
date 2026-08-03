const fs = require('fs');
const path = require('path');
let found = false;
function walk(d) {
  try {
    fs.readdirSync(d).forEach((f) => {
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory() && f !== 'node_modules') walk(p);
      else if (p.endsWith('.js')) {
        const c = fs.readFileSync(p, 'utf8');
        if (/startSession|withTransaction|commitTransaction|abortTransaction/.test(c)) {
          console.log('FOUND:', p);
          found = true;
        }
      }
    });
  } catch (e) {}
}
walk('c:/Users/ANIL/Desktop/school-erp/backend');
if (!found) console.log('No transactions found in backend');
