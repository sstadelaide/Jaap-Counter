(function (root) {
'use strict';
const REGISTER = '/rest/v1/jaap_register?id=eq.1&select=revision,snapshot,updated_at';
const LOGOS = '/storage/v1/object';
const MAX_IMAGE_SIZE = 20 * 1024 * 1024;
const contentTypes = ['image/png', 'image/jpeg', 'image/webp'];

function settings(config) {
  const origin = new URL(config.url);
  if (origin.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(origin.hostname) ||
      origin.href !== origin.origin + '/') throw Error('Configure the Supabase project URL in GitHub.');
  const key = config.publishableKey || '';
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
    throw Error('Configure a Supabase publishable key in GitHub.');
  }
  return { origin: origin.origin, key };
}
async function digest(blob) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

class Client {
  constructor(config) {
    Object.assign(this, settings(config));
    this.keyName = 'jaap-cloud-session:' + this.origin;
    this.revision = null;
    this.session = null;
    this.refreshInProgress = null;
    this.storedLogos = new Map();
  }
  setSession(session) {
    this.session = session;
    try {
      if (session) sessionStorage.setItem(this.keyName, JSON.stringify(session));
      else sessionStorage.removeItem(this.keyName);
    } catch { /* Sessions can run in memory when browser storage is unavailable. */ }
  }
  async request(path, options = {}, authenticated = true) {
    const {headers, ...request} = options;
    const token = authenticated ? await this.accessToken() : null;
    const response = await fetch(this.origin + path, {
      ...request,
      headers: {apikey: this.key, ...(token ? {Authorization: 'Bearer ' + token} : {}), ...headers},
      cache: 'no-store',
      credentials: 'omit'
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      const error = Error(data.msg || data.message || data.error_description || 'Supabase request failed.');
      error.status = response.status;
      error.code = data.code;
      throw error;
    }
    return response;
  }
  async token(grant, body) {
    const response = await this.request('/auth/v1/token?grant_type=' + grant, {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)
    }, false);
    const session = await response.json();
    return {...session, expires_at: session.expires_at || Date.now() / 1000 + session.expires_in};
  }
  async signInWithPassword(email,password) {
    this.setSession(await this.token('password', {email,password}));
  }
  async updatePassword(password,currentPassword) {
    const response=await this.request('/auth/v1/user',{
      method:'PUT',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        password,
        ...(currentPassword ? {current_password:currentPassword} : {})
      })
    });
    const user=await response.json();
    this.setSession({...this.session,user});
  }
  async emailSignIn(email) {
    const values = crypto.getRandomValues(new Uint8Array(32));
    const verifier = Array.from(values, value => value.toString(16).padStart(2, '0')).join('');
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const challenge = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    localStorage.setItem(this.keyName + ':pkce', verifier);
    const redirect = new URL('.', location.href);
    await this.request('/auth/v1/otp?redirect_to=' + encodeURIComponent(redirect.href), {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({email, create_user: false, code_challenge: challenge, code_challenge_method: 's256'})
    }, false);
  }
  async finishEmailSignIn() {
    const url = new URL(location.href);
    const code = url.searchParams.get('code');
    const failure = url.searchParams.get('error_description') || url.searchParams.get('error');
    if (!code && !failure) return false;
    for (const key of ['code', 'error', 'error_code', 'error_description']) url.searchParams.delete(key);
    history.replaceState(null, '', url);
    if (failure) throw Error('The sign-in link could not be verified. Request a fresh link.');
    const verifierKey = this.keyName + ':pkce';
    const verifier = localStorage.getItem(verifierKey);
    if (!verifier) throw Error('Open the link in the browser where you requested it or request a new link here.');
    this.setSession(await this.token('pkce', {auth_code: code, code_verifier: verifier}));
    if (localStorage.getItem(verifierKey) === verifier) localStorage.removeItem(verifierKey);
    return true;
  }
  async resume() {
    if (await this.finishEmailSignIn()) return true;
    try { this.session = JSON.parse(sessionStorage.getItem(this.keyName)); } catch { return false; }
    if (!this.session?.refresh_token) return false;
    await this.accessToken();
    return true;
  }
  async accessToken() {
    if (!this.session?.access_token) throw Error('Sign in to access the shared register.');
    if (this.session.expires_at > Date.now() / 1000 + 45) return this.session.access_token;
    this.refreshInProgress ??= this.token('refresh_token', {refresh_token: this.session.refresh_token})
      .then(session => { this.setSession(session); return session.access_token; })
      .catch(error => { if ([400, 401, 403].includes(error.status)) this.setSession(null); throw error; })
      .finally(() => { this.refreshInProgress = null; });
    return this.refreshInProgress;
  }
  async signOut() {
    try { if (this.session) await this.request('/auth/v1/logout?scope=local', {method: 'POST'}); }
    finally { this.setSession(null); this.revision = null; this.storedLogos.clear(); }
  }
  async readLogo(spec, id) {
    if (!spec || !/^[0-9a-f]{64}$/.test(spec.hash) || !contentTypes.includes(spec.type) ||
        typeof spec.name !== 'string') throw Error('The cloud register contains an invalid logo reference.');
    const response = await this.request(LOGOS + '/authenticated/jaap-logos/logos/' + spec.hash);
    const blob = await response.blob();
    if (blob.size > MAX_IMAGE_SIZE || await digest(blob) !== spec.hash) {
      throw Error('A shared logo did not pass its integrity check.');
    }
    return {id, name: spec.name, type: spec.type, blob: new Blob([blob], {type: spec.type})};
  }
  async load() {
    const response = await this.request(REGISTER);
    const [row] = await response.json();
    if (!row) throw Error('Your account has not been added as a Jaap-Counter organiser.');
    const records = row.snapshot?.records || root.Jaap.fresh();
    const logoIndex = row.snapshot?.logos || {};
    const verified = root.Jaap.validateBackup(records);
    const references = new Set([...verified.settings.branding.header, ...verified.settings.branding.footer]
      .map(item => item.asset).filter(id => id.startsWith('asset-')));
    const images = [];
    for (const id of references) images.push(await this.readLogo(logoIndex[id], id));
    this.storedLogos = new Map(Object.entries(logoIndex).filter(([id]) => references.has(id)));
    this.revision = row.revision;
    return {records: verified, images, updatedAt: row.updated_at};
  }
  async writeLogo(record) {
    if (!record?.blob) throw Error('An uploaded logo is missing on this device.');
    const {blob, name, type} = record;
    if (!contentTypes.includes(type) || blob.size > MAX_IMAGE_SIZE) {
      throw Error('An uploaded logo has an unsupported type or exceeds 20 MB.');
    }
    const hash = await digest(blob);
    const spec = {hash, name, type};
    try {
      await this.request(LOGOS + '/jaap-logos/logos/' + hash, {
        method: 'POST', headers: {'Content-Type': type, 'x-upsert': 'false'}, body: blob
      });
    } catch (error) {
      // Storage can report an existing object as 400 or 409. Verify the bytes before reusing it.
      if (![400, 409].includes(error.status)) throw error;
      try { await this.readLogo(spec, record.id); } catch { throw error; }
    }
    return spec;
  }
  async save(records, findLogo) {
    if (this.revision === null) throw Error('Load the cloud register before saving.');
    const logoIndex = Object.create(null);
    const branding = records.settings.branding;
    const references = new Set([...branding.header, ...branding.footer].map(item => item.asset)
      .filter(id => id.startsWith('asset-')));
    for (const id of references) {
      logoIndex[id] = this.storedLogos.get(id) || await this.writeLogo(await findLogo(id));
    }
    const response = await this.request(REGISTER + '&revision=eq.' + this.revision, {
      method: 'PATCH', headers: {'Content-Type': 'application/json', Prefer: 'return=representation'},
      body: JSON.stringify({snapshot: {records, logos: logoIndex}})
    });
    const [row] = await response.json();
    if (!row) {
      const error = Error('Someone else saved a newer version. Download a backup of your changes, then reload the cloud version.');
      error.conflict = true;
      throw error;
    }
    this.revision = row.revision;
    this.storedLogos = new Map(Object.entries(logoIndex));
    return row.updated_at;
  }
}
root.JaapCloud = { Client };
})(globalThis);
