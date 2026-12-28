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
