import { t } from './language.mjs';
import qrcode from './vendor/qrcode.mjs';
import { isValidImei, normalizeImei } from './core.mjs';

const el = id => document.getElementById(id);
let pdfUrl;

// A monochrome image keeps barcode edges sharp at the exact PDF page size.
function labelPdf(canvas) {
  const {width, height} = canvas;
  const pixels = canvas.getContext('2d').getImageData(0,0,width,height).data;
  let hex = '';
  for (let pixel=0; pixel<width*height; pixel+=8) {
    let byte=0;
    for (let bit=0; bit<8; bit++) byte = byte*2 + Number(pixels[(pixel+bit)*4] >= 128);
    hex += byte.toString(16).padStart(2,'0');
  }
  const w=(50*72/25.4).toFixed(5), h=(25*72/25.4).toFixed(5);
  const draw='q '+w+' 0 0 '+h+' 0 0 cm /Label Do Q';
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << /Label 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /ASCIIHexDecode /Length '+(hex.length+1)+' >>\nstream\n'+hex+'>\nendstream',
    '<< /Length '+draw.length+' >>\nstream\n'+draw+'\nendstream'
  ];
  let pdf='%PDF-1.4\n';
  const offsets=[];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf+=offsets.length+' 0 obj\n'+obj+'\nendobj\n';
  }
  const xref=pdf.length;
  pdf+='xref\n0 6\n0000000000 65535 f \n';
  for(const offset of offsets) pdf+=String(offset).padStart(10,'0')+' 00000 n \n';
  pdf+='trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
  return new Blob([pdf],{type:'application/pdf'});
}

export function openLabel(imei='', model='') {
  const dialog=el('label-dialog'), input=el('label-imei'), format=el('label-format');
  const canvas=el('label-preview'), actions=el('label-actions'), status=el('label-status');
  let file;
  function refresh() {
    if(pdfUrl) URL.revokeObjectURL(pdfUrl);
    pdfUrl=null;
    file=null;
    const code=normalizeImei(input.value);
    const valid=isValidImei(code);
    actions.hidden=canvas.hidden=!valid;
    status.textContent=code && !valid ? t('Vérifie les 15 chiffres de l’IMEI.') : '';
    if (!valid) return;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,800,400);
    ctx.fillStyle='black';
    if(format.value==='barcode') {
      const target={};
      globalThis.JsBarcode(target,code,{format:'CODE128',displayValue:false});
      const bars=target.encodings.map(part=>part.data).join('');
      const unit=Math.floor(800/(bars.length+20));
      const left=Math.floor((800-bars.length*unit)/2);
      for(let i=0;i<bars.length;i++) if(bars[i]==='1') ctx.fillRect(left+i*unit,74,unit,208);
    } else {
      const qr=qrcode(0,'M');qr.addData(code,'Numeric');qr.make();
      const n=qr.getModuleCount(), unit=10, left=(800-n*unit)/2;
      for(let y=0;y<n;y++) for(let x=0;x<n;x++) if(qr.isDark(y,x)) ctx.fillRect(left+x*unit,62+y*unit,unit,unit);
    }
    ctx.textAlign='center';ctx.font='32px monospace';
    ctx.fillText('IMEI '+code,400,337);
    ctx.font='bold 28px sans-serif';
    if(code===imei) ctx.fillText(model,400,378,730);
    const name='IMEI-'+code;
    file=new File([labelPdf(canvas)],name+'.pdf',{type:'application/pdf'});
    pdfUrl=URL.createObjectURL(file);
    el('label-pdf').href=pdfUrl;el('label-pdf').download=file.name;
    el('label-download').href=canvas.toDataURL();el('label-download').download=name+'.png';
  }
  input.value=imei;format.value='barcode';
  input.oninput=format.onchange=refresh;
  el('label-close').onclick=()=>dialog.close();
  el('label-share').onclick=async()=>{
    if(!file)return;
    try {
      if(!navigator.canShare?.({files:[file]})) {
        el('label-pdf').click();
        status.textContent=t('Joins le PDF téléchargé à ton courriel.');
        return;
      }
      await navigator.share({files:[file],title:t('Étiquette IMEI')});
    } catch(e) {if(e.name!=='AbortError')status.textContent=t('Télécharge le PDF pour le joindre au courriel.');}
  };
  el('label-print').onclick=()=>{
    const win=window.open('','_blank');
    if(!win){status.textContent=t('Télécharge le PDF et imprime-le à taille réelle.');return;}
    win.document.write(`<!doctype html><title>${t("Étiquette IMEI")}</title><style>@page{size:50mm 25mm;margin:0}*{margin:0}img{display:block;width:50mm;height:25mm}</style><body></body>`);
    win.document.close();
    const img=win.document.createElement('img');
    img.onload=()=>{win.focus();win.print();};
    win.document.body.append(img);img.src=canvas.toDataURL();
  };
  dialog.onclose=()=>{if(pdfUrl) URL.revokeObjectURL(pdfUrl);pdfUrl=null;};
  refresh();dialog.showModal();
}
