import {stukken} from './babbelbox.mjs';

function verdeel(tekst,meet) {
  const lijnen=[];
  let lijn=[],breed=0,woord=[],lengte=0;
  function einde(){
    const maat=lijn.length?Math.max(...lijn.map(s=>s.maat)):35;
    lijnen.push({lijn,maat,h:Math.ceil(maat*1.4)});
    lijn=[];breed=0;
  }
  function voeg(s){
    if(breed+s.w>1260 && lijn.length) einde();
    lijn.push(s);breed+=s.w;
  }
  function plaats(){
    if(breed+lengte>1260 && lijn.length) einde();
    for(const s of woord) {
      if(s.w<=1260) voeg(s);
      else for(const t of s.t) voeg({...s,t,w:meet(t,s.stijl,s.maat)});
    }
    woord=[];lengte=0;
  }
  for(const [inhoud,stijl,pt] of stukken(tekst)) {
    const maat=pt*1500/595.28;
    for(const t of inhoud.replaceAll('\r','').replaceAll('\t','    ').match(/\n| |[^ \n]+/gu)||[]) {
      if(t==='\n'){plaats();einde();continue;}
      const w=meet(t,stijl,maat);
      if(t===' '){plaats();if(breed+w<=1260) voeg({t,stijl,maat,w});continue;}
      woord.push({t,stijl,maat,w});lengte+=w;
    }
  }
  plaats();einde();
  const paginas=[{hoogte:0,regels:[]}];
  for(const regel of lijnen) {
    if(paginas.at(-1).hoogte+regel.h>1500) paginas.push({hoogte:0,regels:[]});
    paginas.at(-1).regels.push(regel);
    paginas.at(-1).hoogte+=regel.h;
  }
  return paginas;
}

export async function maakPdf(model,jaar,kinderen,extra,alleenKaft,oefenen=false) {
  const {PDFDocument,StandardFonts,rgb} = window.PDFLib;
  const pdf = await PDFDocument.create();
  const fonts=await Promise.all(['Helvetica','HelveticaBold','HelveticaOblique','HelveticaBoldOblique'].map(f=>pdf.embedFont(StandardFonts[f])));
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
  const lettertype=(stijl,maat)=>(stijl&2?'italic ':'')+(stijl&1?'bold ':'')+maat+'px Arial';
  function meet(t,stijl,maat) {
    try {return fonts[stijl&3].widthOfTextAtSize(t,maat);}
    catch {ctx.font=lettertype(stijl,maat);return ctx.measureText(t).width;}
  }
  async function schrijf(tekst,x,top,max,grootte,centreer=false,stijl=0) {
    if (!tekst) return;
    const font=fonts[stijl&3];
    let breed;
    try { breed=font.widthOfTextAtSize(tekst,grootte); }
    catch {
      // Ook namen en berichten buiten het standaard PDF-alfabet behouden.
      ctx.font=lettertype(stijl,grootte);
      breed=ctx.measureText(tekst).width;
      const w=Math.min(max,breed), h=grootte*1.35*w/breed;
      canvas.width=Math.ceil(w*2);
      canvas.height=Math.ceil(h*2);
      ctx.font=lettertype(stijl,h*2/1.35);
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
    const paginas=verdeel(kind.tekst,meet);
    for (const [i,deel] of paginas.entries()) {
      nieuw();
      const h=Math.max(630,deel.hoogte+30);
      strook(kop,0,330);
      strook(rand,329,h+2);
      strook(onder,330+h,110);
      if(i<paginas.length-1) blad.drawRectangle({x:0,y:0,width:1500,height:hoogte-360-h,color:wit});
      let y=330;
      for(const {lijn,maat,h:stap} of deel.regels) {
        let x=120;
        for(const s of lijn) {
          if(s.t!==' ') await schrijf(s.t,x,y+maat,s.w,s.maat,false,s.stijl);
          if(s.stijl&4) {
            const onderlijn=hoogte-y-maat-s.maat*.11;
            blad.drawLine({start:{x,y:onderlijn},end:{x:x+s.w,y:onderlijn},thickness:s.maat*.05});
          }
          x+=s.w;
        }
        y+=stap;
      }
    }
  }
  blad.scaleContent(595.28/1500,841.89/hoogte);
  if(oefenen) for(const pagina of pdf.getPages()) {
    pagina.drawText('TESTKLAS',{x:18,y:12,size:10,font:fonts[1],color:rgb(.36,.18,.52)});
  }
  return new Blob([await pdf.save()],{type:'application/pdf'});
}
