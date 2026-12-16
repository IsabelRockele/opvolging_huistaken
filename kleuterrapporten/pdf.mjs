import {regels} from './rapport.mjs';

export async function maakPdf(model,jaar,kinderen,extra,alleenKaft) {
  const {PDFDocument,StandardFonts,rgb} = window.PDFLib;
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const wit = rgb(1,1,1);
  const k = Number(model.groep[1]);
  const hoogte = 2122;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  ctx.font = '36px Arial';
  async function bron(pad) {
    const res = await fetch(new URL(pad, import.meta.url));
    if (!res.ok) throw Error('Sjabloon ontbreekt. Probeer opnieuw.');
    return res.arrayBuffer();
  }
  async function origineel(pad,index=0) {
    const [pagina] = await pdf.embedPdf(await bron(pad),[index]);
    return pagina;
  }
  const afbeelding = naam => bron('sjablonen/'+naam+'.png').then(bytes=>pdf.embedPng(bytes));
  const [kaft,woord,tabel,kop,rand,onder] = await Promise.all([
    (extra || alleenKaft) && origineel('6_voorblad kleuterrapport.pdf',k-1),
    extra && !alleenKaft && origineel('2_voorwoord kleuterrapport.pdf'),
    !alleenKaft && afbeelding(model.nummer),
    !alleenKaft && afbeelding(model.groep),
    !alleenKaft && afbeelding('rand'),
    !alleenKaft && afbeelding('onder')
  ]);
  let blad;
  function nieuw(basis) {
    if (blad) blad.scaleContent(595.28/1500,841.89/hoogte);
    blad=pdf.addPage([595.28,841.89]);
    if (basis) blad.drawPage(basis,{x:0,y:0,width:1500,height:hoogte});
  }
  function strook(img,top,h) {
    blad.drawImage(img,{x:0,y:hoogte-top-h,width:1500,height:h});
  }
  async function schrijf(tekst,x,top,max,grootte,centreer=false) {
    if (!tekst) return;
    let breed;
    try { breed=font.widthOfTextAtSize(tekst,grootte); }
    catch {
      // Ook namen en berichten buiten het standaard PDF-alfabet behouden.
      ctx.font=grootte+'px Arial';
      breed=ctx.measureText(tekst).width;
      const w=Math.min(max,breed), h=grootte*1.35*w/breed;
      canvas.width=Math.ceil(w*2);
      canvas.height=Math.ceil(h*2);
      ctx.font=(h*2/1.35)+'px Arial';
      ctx.fillText(tekst,0,h*1.6,w*2);
      const img=await pdf.embedPng(canvas.toDataURL());
      blad.drawImage(img,{x:x+(centreer?(max-w)/2:0),y:hoogte-top-h*.2,width:w,height:h});
      ctx.font='36px Arial';
      return;
    }
    const factor=Math.min(1,max/breed);
    blad.drawText(tekst,{x:x+(centreer?(max-breed*factor)/2:0),y:hoogte-top,size:grootte*factor,font});
  }
  for (const kind of kinderen) {
    if (kaft) {
      nieuw(kaft);
      const top=[0,445,1517,569][k];
      const links=k===3?330:342;
      blad.drawRectangle({x:links,y:hoogte-top-80,width:820,height:85,color:wit});
      await schrijf(kind.naam,links,top+60,820,58,true);
      if (jaar!=='2026-2027') {
        const x=k===1?485:512, y=k===1?1890:1902;
        blad.drawRectangle({x,y:hoogte-y-85,width:320,height:85,color:wit});
        await schrijf(jaar,x,y+64,310,55);
      }
    }
    if (alleenKaft) continue;
    if (woord) nieuw(woord);
    nieuw();
    strook(tabel,0,hoogte);
    blad.drawRectangle({x:868,y:hoogte-202,width:330,height:78,color:wit});
    await schrijf(kind.voor,868,189,330,49,true);
    for (const v of model.vakken) {
      if (kind.kruisjes[v.rij]!==v.kleur) continue;
      const x=v.links+v.breedte/2,y=hoogte-v.boven-v.hoogte/2;
      for (const d of [-19,19]) blad.drawLine({start:{x:x-19,y:y-d},end:{x:x+19,y:y+d},thickness:6});
    }
    const lijnen=regels(kind.tekst,t=>ctx.measureText(t).width);
    for (let i=0;i<lijnen.length;i+=28) {
      nieuw();
      const deel=lijnen.slice(i,i+28);
      const h=Math.max(630,deel.length*51+25);
      strook(kop,0,330);
      strook(rand,329,h+2);
      strook(onder,330+h,110);
      for (const [j,regel] of deel.entries()) await schrijf(regel,120,368+j*51,1260,36);
    }
  }
  blad.scaleContent(595.28/1500,841.89/hoogte);
  return new Blob([await pdf.save()],{type:'application/pdf'});
}
