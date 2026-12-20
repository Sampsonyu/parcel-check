'use strict';
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname,name),'utf8');
const source = read('index.html');
const tag = '<script src="match.js"></script>';
if (!source.includes(tag)) throw Error('Missing solver script');
const html = source.replace(tag, () => '<script>\n'+read('match.js')+'</script>');
process.stdout.write(html);
