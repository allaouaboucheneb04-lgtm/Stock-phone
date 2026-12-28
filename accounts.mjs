// Stable invitation helpers. The URL is only a pointer, not an authorization.
export const isDocumentId=value=>typeof value==='string'&&/^[A-Za-z0-9]{20}$/.test(value);
export const validCountry=country=>['CA','DZ'].includes(country);
export const normalizeEmail=value=>{
  const email=String(value??'').trim().toLowerCase();
  if(email.length>254||!(/^[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}$/).test(email))throw Error('email-invalid');
  return email;
};
export function memberInvitationUrl(id,base){
  if(!isDocumentId(id))throw Error('invitation-invalid');
  const url=new URL(base);url.search='';url.hash='invitation='+id;return url.href;
}
export function partnerInvitationUrl(shop,partner,base){
  if(!isDocumentId(shop)||!isDocumentId(partner))throw Error('partner-invalid');
  const url=new URL(base);url.hash='';url.search='';url.searchParams.set('partenaire',shop+'_'+partner);return url.href;
}
export function partnerTarget(search){
  const value=new URLSearchParams(search).get('partenaire');
  if(value===null)return '';
  return /^[A-Za-z0-9]{20}_[A-Za-z0-9]{20}$/.test(value)?value:'invalid';
}
export const invitationState=(i,now=Date.now())=>i.status==='pending'&&(!Number.isFinite(i.expires)||i.expires<=now)?'expired':i.status;
export function invitationMatchesApplication(i,a,uid){
  return !!i&&!!a&&i.uid===uid&&a.uid===uid&&i.shop===a.shop&&i.role===a.role&&(i.scope||'new')===(a.scope||'new')&&i.email===String(a.email||'').toLowerCase();
}
export function invitationRecipient(i,email,uid,now=Date.now()){
  if(!i||i.email!==String(email||'').toLowerCase())return 'wrong-account';
  if(i.uid===uid&&['submitted','accepted'].includes(i.status))return i.status;
  return invitationState(i,now)==='pending'?'pending':'unavailable';
}

// A 12-character random code contains 60 bits of entropy. The code is never listed
// to the recipient before they enter it, and is usable only with their verified email.
const codeAlphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const validPartnerCode=code=>typeof code==='string'&&/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/.test(code);
export const normalizePartnerCode=value=>String(value??'').trim().toUpperCase().replace(/[\s-]+/g,'');
export const displayPartnerCode=code=>validPartnerCode(code)?code.match(/.{4}/g).join('-'):'';
export function createPartnerCode(random=globalThis.crypto){
  const bytes=random.getRandomValues(new Uint8Array(12));
  return Array.from(bytes,b=>codeAlphabet[b&31]).join('');
}
export function partnerInvitationStatus(partner,now=Date.now()){
  if(partner.partnerEmail)return 'active';
  if(partner.partnerInviteStatus==='pending')return Number(partner.partnerInviteExpires)>now?'pending':'expired';
  return partner.partnerInviteStatus==='cancelled'?'cancelled':'none';
}
