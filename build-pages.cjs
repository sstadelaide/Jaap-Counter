const fs = require('node:fs');
const {join} = require('node:path');

const url = new URL(process.env.JAAP_SUPABASE_URL || 'https://unconfigured.supabase.co');
const publishableKey = process.env.JAAP_SUPABASE_PUBLISHABLE_KEY || '';
if (url.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(url.hostname) || url.href !== url.origin + '/') {
  throw Error('SUPABASE_URL must be the HTTPS project URL.');
}
if (process.env.JAAP_REQUIRE_CLOUD_CONFIG && (!process.env.JAAP_SUPABASE_URL || !publishableKey)) {
  throw Error('Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in GitHub Actions Variables before deployment.');
}
if (publishableKey && !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)) {
  throw Error('SUPABASE_PUBLISHABLE_KEY must be a Supabase publishable key.');
}
const output = join(__dirname, 'dist');
fs.mkdirSync(output, {recursive: true});
for (const file of ['styles.css', 'core.js', 'map.js', 'world-map.js', 'logo.js', 'branding.js', 'cloud.js', 'app.js']) {
  fs.copyFileSync(join(__dirname, file), join(output, file));
}
const html = fs.readFileSync(join(__dirname, 'index.html'), 'utf8');
if (fs.readdirSync(output).some(name => !['styles.css', 'core.js', 'map.js', 'world-map.js', 'logo.js', 'branding.js', 'cloud.js', 'app.js', 'index.html', 'cloud-config.js', '.nojekyll'].includes(name))) {
  throw Error('The output directory contains files that should not be published. Use a clean dist directory.');
}
const csp = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src " + url.origin + "; base-uri 'none'; form-action 'none'; object-src 'none'\">";
fs.writeFileSync(join(output, 'index.html'), html.replace('<html lang="en">', '<html lang="en" class="hosted">').replace('<meta charset="utf-8">', '<meta charset="utf-8">' + csp));
fs.writeFileSync(join(output, 'cloud-config.js'), 'window.JaapCloudConfig = ' + JSON.stringify({hosted: true, url: url.origin, publishableKey}) + ';\n');
fs.writeFileSync(join(output, '.nojekyll'), '');
console.log('GitHub Pages files are ready in dist.');

