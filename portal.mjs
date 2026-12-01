import {access,callShop,roster,removeEmployee,invitations,cancelInvitation,logout} from './store.mjs';
import {money} from './core.mjs';

function element(tag,text,parent) {
  const node=document.createElement(tag);
  node.textContent=text;
  if(parent) parent.append(node);
  return node;
}
function field(parent,label,type='text'){
  const wrap=element('label',label,parent);
  wrap.className='form-field';
  const input=element('input','',wrap);
  input.type=type;input.required=true;
  return input;
}
function button(parent,label,action){
  const b=element('button',label,parent);
  b.type='button';b.className='btn btn-outline';
  b.onclick=async()=>{b.disabled=true;try{await action();}catch(e){message(parent,e.message);}finally{b.disabled=false;}};
  return b;
}
function message(parent,text){
  let out=parent.querySelector('[role=status]');
  if(!out){out=element('p','',parent);out.setAttribute('role','status');}
  out.textContent=text;
}
function form(parent,submit,build){
  const f=element('form','',parent);
  const action=build(f);
  const b=element('button',submit,f);b.className='btn btn-dark';b.type='submit';
  f.onsubmit=async e=>{e.preventDefault();b.disabled=true;try{await action();}catch(err){message(parent,err.message);}finally{b.disabled=false;}};
}
async function team(panel){
  const listing=element('section','',panel);
  async function refresh(){
    const invites=await invitations();
    const members=access.role==='admin'?await roster():[];
    listing.replaceChildren();
    element('h3','Invitations',listing);
    if(!invites.length)element('p','Aucune invitation.',listing);
    for(const i of invites){
      const status=i.status==='accepted'?'Acceptée':i.status==='cancelled'?'Annulée':i.expires<Date.now()?'Expirée':'En attente';
      const row=element('p',(i.name?i.name+' · ':'')+i.email+' · '+status,listing);
      if(status==='En attente')button(row,'Annuler',async()=>{await cancelInvitation(i.id);await refresh();});
    }
    if(access.role==='admin'){
      element('h3','Équipe',listing);
      for(const m of members){
        const row=element('p',m.email+' · '+(m.role==='admin'?'Administrateur':'Employé'),listing);
        if(m.role==='employee')button(row,'Retirer',async()=>{
          if(confirm('Retirer l’accès de '+m.email+' ?')){await removeEmployee(m.uid);await refresh();}
        });
      }
    }
  }
  function invite(role,title){
    element('h2',title,panel);
    form(panel,'Envoyer l’invitation',f=>{
      const name=role==='admin'?field(f,'Nom du magasin'):null;
      const email=field(f,'Courriel','email');
      return async()=>{
        await callShop('inviteMember',{email:email.value,name:name?.value || '',role});
        f.reset();message(panel,'Invitation mise en file d’envoi.');await refresh();
      };
    });
  }
  if(access.superAdmin) invite('admin','Inviter un magasin');
  if(access.role==='admin') invite('employee','Inviter un employé');
  panel.append(listing);await refresh();
}
async function employee(panel){
  element('h2','Enregistrer une vente',panel);
  const sale=element('section','',panel);
  const confirmSale=element('section','',panel);
  const report=element('section','',panel);
  async function receipts(){
    const {receipts:rows}=await callShop('staffDesk',{action:'receipts'});
    report.replaceChildren();element('h2','Ma recette',report);
    const totals={};
    rows.sort((a,b)=>b.at.localeCompare(a.at));
    for(const r of rows)totals[r.currency]=(totals[r.currency] || 0)+Math.round(r.amount*100);
    element('strong',Object.entries(totals).map(([c,v])=>money(v/100,c)).join(' · ') || 'Aucune vente.',report);
    for(const r of rows)element('p',new Date(r.at).toLocaleDateString('fr-CA')+' · '+r.model+' · '+money(r.amount,r.currency),report);
  }
  form(sale,'Rechercher le téléphone',f=>{
    const imei=field(f,'IMEI du téléphone');imei.inputMode='numeric';imei.pattern='[0-9]{15}';
    imei.oninput=()=>confirmSale.replaceChildren();
    return async()=>{
      const code=imei.value;
      confirmSale.replaceChildren();
      const phone=await callShop('staffDesk',{action:'lookup',imei:code});
      if(imei.value!==code)return;
      element('h3',phone.model,confirmSale);
      form(confirmSale,'Confirmer la vente',g=>{
        const amount=field(g,'Montant encaissé ('+phone.currency+')','number');amount.min='0.01';amount.step='0.01';
        return async()=>{
          await callShop('staffDesk',{action:'sell',imei:code,amount:Number(amount.value),currency:phone.currency});
          confirmSale.replaceChildren();f.reset();message(sale,'Vente enregistrée.');await receipts();
        };
      });
    };
  });
  await receipts();
}
export async function openPortal(){
  const admin=access.role==='admin';
  const parent=admin?document.querySelector('#view-settings'):document.body;
  const panel=element('section','',parent);panel.className='panel settings-panel';
  if(!admin){
    panel.style.cssText='max-width:46rem;margin:2rem auto;padding:1.5rem';
    element('h1',access.name || 'Administration des magasins',panel);
    button(panel,'Se déconnecter',async()=>{await logout();location.reload();});
  }
  try{
    if(admin || access.superAdmin)await team(panel);
    if(access.role==='employee')await employee(panel);
  }catch(e){message(panel,e.message);}
  return admin;
}
