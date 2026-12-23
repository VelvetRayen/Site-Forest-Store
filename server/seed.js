// Resets the catalog in the database to server/catalog.json (overwrites dashboard price/stock edits).
require('dotenv').config();
const PRODUCTS = require('./catalog.json');

const PORT = process.env.PORT || 5000;
const ADMIN_API_KEY = process.env.ADMIN_API_KEY;
if (!ADMIN_API_KEY) {
  console.error('Missing ADMIN_API_KEY in your .env file. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

fetch(`http://localhost:${PORT}/api/products/seed`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-api-key': ADMIN_API_KEY },
  body: JSON.stringify(PRODUCTS)
})
  .then(async res => {
    const data = await res.json();
    console.log(data);
    if (!res.ok) process.exitCode = 1;
  })
  .catch(err => { console.error(err.message); process.exitCode = 1; });
