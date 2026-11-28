const fs = require('fs');
const { minify } = require('minify');
const getAllFiles = require('./getAllFiles');

// Vendored *.min.* files are left as shipped: minifying them a second time corrupts them
const minifyDir = async (dir) => Promise.all(getAllFiles(dir)
  .filter((file) => /\.(css|js|html)$/.test(file) && !/\.min\.(css|js)$/.test(file))
  // The default putout JS minifier drops variable declarations from scripts.js
  .map(async (file) => fs.writeFileSync(file, await minify(file, { js: { type: 'terser' } }))));

module.exports = minifyDir;
