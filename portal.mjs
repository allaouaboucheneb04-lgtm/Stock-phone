import { openLabel } from './labels.mjs';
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
function shareLink(panel,title,url){
  const output=field(panel,title);
  output.readOnly=true;output.value=url;
  if(navigator.share)button(panel,'Partager',async()=>{await navigator.share({title:'Stock Phone',url});});
  button(panel,'Copier le lien',async()=>{
    await navigator.clipboard.writeText(url);message(panel,'Lien copié.');
  });
}
async function applicationForm(panel){
  const status=element('section','',panel);
  const editor=element('section','',panel);
  async function refresh(){
    const {application}=await callShop('myApplication',{});
    status.replaceChildren();editor.replaceChildren();
    if(application?.status==='pending'){
      element('h2','Activation en attente',status);
      element('p',application.name+' · '+(application.role==='admin'?'Le super admin doit approuver ton magasin.':'Le responsable du magasin doit approuver ton accès employé.'),status);
      button(status,'Actualiser',refresh);
      return;
    }
    if(application?.status==='rejected')element('p','Ta demande pour '+application.name+' a été refusée. Tu peux soumettre une nouvelle demande.',status);
    if(application?.status==='approved')element('p','Vérifie ton accès ou dépose une nouvelle demande si ton rattachement a été retiré.',status);
    const chosen=new URLSearchParams(location.search).get('magasin');
    element('h2','Demander un accès',editor);
    const picker=element('label','Type de compte',editor);picker.className='form-field';
    const select=element('select','',picker);
    for(const [value,label] of [['admin','Responsable d’un nouveau magasin'],['employee','Employé d’un magasin']]){
      element('option',label,select).value=value;
    }
    if(chosen) select.value='employee';
    const details=element('div','',editor);
    function draw(){
      details.replaceChildren();
      const employee=select.value==='employee';
      form(details,'Envoyer ma demande',f=>{
        const input=field(f,employee?'Code fourni par le magasin':'Nom du magasin');
        input.maxLength=employee?20:120;
        if(employee && chosen)input.value=chosen;
        return async()=>{
          const value=input.value.trim();
          await callShop('requestAccess',employee?{role:'employee',shop:value}:{role:'admin',name:value});
          await refresh();
        };
      });
    }
    select.onchange=draw;draw();
  }
  await refresh();
}
async function approvals(panel){
  const box=element('section','',panel);
  const list=element('div','',box);
  async function refresh(){
    const data=await callShop('reviewApplications',{});
    list.replaceChildren();
    element('h2','Inscriptions à valider',list);
    if(!data.applications.length)element('p','Aucune demande en attente.',list);
    for(const a of data.applications){
      const row=element('article','',list);
      element('strong',a.name,row);
      element('p',a.email+' · '+(a.role==='admin'?'Responsable du magasin':'Employé'),row);
      for(const [approve,label] of [[true,'Activer'],[false,'Refuser']]){
        button(row,label,async()=>{
          if(!confirm(label+' le compte de '+a.email+' pour '+a.name+' ?'))return;
          await callShop('decideAccess',{uid:a.uid,approve});await refresh();
        });
      }
    }
  }
  button(box,'Actualiser les demandes',refresh);
  try{await refresh();}catch(e){message(box,e.message);}
}
async function team(panel){
  if(access.superAdmin && !access.role){
    element('h2','Créer mon magasin',panel);
    form(panel,'Créer et ouvrir mon magasin',f=>{
      const name=field(f,'Nom de mon magasin');
      name.maxLength=120;
      return async()=>{
        await callShop('createOwnStore',{name:name.value.trim()});
        location.reload();
      };
    });
  }
  const reviews=element('section','',panel);
  if(access.role==='admin'){
    element('h2','Inscription des employés',panel);
    element('p','Code magasin · '+access.shop,panel);
    const url=new URL(location.pathname,location.origin);
    url.searchParams.set('magasin',access.shop);
    shareLink(panel,'Lien d’inscription employé',url.href);
  }
  const listing=element('section','',panel);
  async function refresh(){
    const invites=await invitations();
    const members=access.role==='admin'?await roster():[];
    listing.replaceChildren();
    element('h3','Invitations',listing);
    if(!invites.length)element('p','Aucune invitation.',listing);
    for(const i of invites){
      const status=i.status==='accepted'?'Acceptée':i.status==='submitted'?'Inscription à valider':i.status==='rejected'?'Refusée':i.status==='cancelled'?'Annulée':i.expires<Date.now()?'Expirée':'En attente';
      const row=element('p',(i.name?i.name+' · ':'')+i.email+' · '+status,listing);
      if(status==='En attente'){
        button(row,'Copier l’invitation',async()=>{
          const link=new URL(location.pathname,location.origin);
          link.hash='invitation='+i.id;
          await navigator.clipboard.writeText(link.href);
          message(listing,'Lien copié.');
        });
      }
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
    form(panel,'Créer le lien d’invitation',f=>{
      const name=role==='admin'?field(f,'Nom du magasin'):null;
      const email=field(f,'Courriel','email');
      return async()=>{
        const result=await callShop('inviteMember',{email:email.value,name:name?.value || '',role});
        f.reset();message(panel,'Lien prêt à partager.');
        if(result.url)shareLink(panel,'Lien de l’invitation',result.url);await refresh();
      };
    });
  }
  if(access.superAdmin) invite('admin','Inviter un magasin');
  if(access.role==='admin') invite('employee','Inviter un employé');
  panel.append(listing);await Promise.all([approvals(reviews),refresh()]);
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
    element('h1',access.name || (access.superAdmin?'Administration des magasins':'Inscription au magasin'),panel);
    element('p',access.email,panel);
    if(access.superAdmin || access.role==='employee') button(panel,'Créer un code-barres',()=>openLabel());
    button(panel,'Se déconnecter',async()=>{await logout();location.reload();});
  }
  try{
    if(admin || access.superAdmin)team(panel).catch(error=>message(panel,error.message));
    if(access.role==='employee')await employee(panel);
    if(!access.role && !access.superAdmin)await applicationForm(panel);
  }catch(e){message(panel,e.message);}
  return admin;
}
