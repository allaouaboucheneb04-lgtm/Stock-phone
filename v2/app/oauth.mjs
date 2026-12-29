// Supabase OAuth PKCE: verifier stays in the initiating browser tab; tokens stay in memory.
const STORAGE='stock-phone-v2-google-pkce';
const base64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export async function beginGoogle(base,location,storage,now=Date.now()){
 const verifier=base64url(crypto.getRandomValues(new Uint8Array(32)));
 const challenge=base64url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
 const redirect=new URL(location.href);redirect.search='';redirect.hash='';
 storage.setItem(STORAGE,JSON.stringify({verifier,created:now}));
 const url=new URL('/auth/v1/authorize',base);
 url.search=new URLSearchParams({provider:'google',redirect_to:redirect.href,code_challenge:challenge,code_challenge_method:'s256'}).toString();
 return url.href;
}
export function consumeGoogle(location,history,storage,now=Date.now()){
 const url=new URL(location.href),fragment=new URLSearchParams(url.hash.slice(1)),code=url.searchParams.get('code');
 if(!code&&!url.searchParams.has('error')&&!url.searchParams.has('error_code')&&!fragment.has('error')&&!fragment.has('access_token'))return null;
 const raw=storage.getItem(STORAGE);storage.removeItem(STORAGE);
 url.search='';url.hash='';history.replaceState(null,'',url.href);
 if(!raw||!code)throw Error('OAuth absent or cancelled');
 const {verifier,created}=JSON.parse(raw);
 if(!/^[A-Za-z0-9_-]{43}$/.test(verifier)||!Number.isFinite(created)||now<created||now-created>15*60*1000)throw Error('OAuth expired');
 return {auth_code:code,code_verifier:verifier};
}
