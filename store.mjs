import { projectUrl, publishableKey } from './config.mjs';
import * as local from './db.mjs';

export const shared = Boolean(projectUrl || publishableKey);
let token = '';
let revision;
async function request(path, body) {
  const response = await fetch(projectUrl + path, {
    method: 'POST', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', apikey: publishableKey,
      ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body)
  });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 && token) location.reload();
    throw Error(result.message || result.msg || 'Connexion refusée.');
  }
  return result;
}
export async function login(email, password) {
  if (!projectUrl || !publishableKey) throw Error('Configuration du magasin incomplète.');
  const session = await request('/auth/v1/token?grant_type=password', {email, password});
  token = session.access_token;
  try { return await listData(); }
  catch (error) { token = ''; throw error; }
}
export async function listData() {
  if (!shared) return local.listData();
  const data = await request('/rest/v1/rpc/shop_read', {});
  revision = data.revision;
  return data;
}
export async function commitChange(phone, event, remove = false) {
  if (!shared) return local.commitChange(phone, event, remove);
  await request('/rest/v1/rpc/shop_write', {expected:revision, items:[phone], movements:[event], action:remove?'delete':'save'});
}
export async function restoreData(phones, events) {
  if (!shared) return local.restoreData(phones, events);
  await request('/rest/v1/rpc/shop_write', {expected:revision, items:phones, movements:events, action:'restore'});
}
