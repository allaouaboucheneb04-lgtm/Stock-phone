// One presentation preference adapter. No user identity or financial data stored.
const defaults=Object.freeze({language:'fr',theme:'auto',density:'normal',reduced_motion:false,space_preference:'last'});
const allowed={language:['fr','ar'],theme:['light','dark','auto'],density:['compact','normal','comfort'],space_preference:['last','choose']};
export function normalizePreferences(input={}) {
 const out={...defaults};
 for(const [k,v] of Object.entries(allowed))if(v.includes(input?.[k]))out[k]=input[k];
 out.reduced_motion=input?.reduced_motion===true;
 return out;
}
export function applyPreferences(input={},root=document.documentElement,media=globalThis.matchMedia?.('(prefers-color-scheme: dark)')){
 const p=normalizePreferences(input);
 root.lang=p.language;root.dir=p.language==='ar'?'rtl':'ltr';
 root.dataset.theme=p.theme==='auto'?(media?.matches?'dark':'light'):p.theme;
 root.dataset.density=p.density;root.dataset.reducedMotion=String(p.reduced_motion);
 return p;
}
